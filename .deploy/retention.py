"""Run via pinned SSH stdin. Only counts leave the server."""
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import stat
import time
import zipfile

DAY = 86400
SESSION = re.compile(r'ci_session[a-z0-9]{26}')
SNAPSHOT = re.compile(r'([a-z_]+\.(?:json|php))\.\d{8}_\d{6}\.[a-f0-9]{12}\.bak(\.php)?')
SOURCES = set("""
added_lessons.json edited_lessons.json class_state.json lesson_records.json lesson_groups.json
lesson_fixed.json lesson_key_aliases.json room_overrides.json lesson_move_archive.json
schedule_data.json schedule_confirmed.json daily_board.php blue_board.php shared_notes.php
codex_memos.php codex_queue.php student_attachments.json staff_requests.json teacher_ng.json
test_results.php board_guides.php shared_todo_notifications.php
""".split())


def directory(path):
    if path.resolve() != path or not path.is_dir() or path.stat().st_uid != os.getuid():
        raise RuntimeError('Unsafe directory')


def regular(st, cutoff):
    return (stat.S_ISREG(st.st_mode) and st.st_uid == os.getuid() and st.st_nlink == 1
            and max(st.st_ctime, st.st_mtime) < cutoff)


def purge_sessions(app, cutoff, apply):
    folder = app / 'session'
    directory(folder)
    for name in ('application/config/config.php', 'application/config/production/config.php'):
        config = (app / name).read_text()
        for key, value in [('driver', "'files'"), ('expiration', '7200'),
                           ('match_ip', 'FALSE'), ('cookie_name', "'ci_session'")]:
            if re.findall(r"(?m)^\s*\$config\['sess_" + key + r"'\]\s*=\s*([^;]+);", config) != [value]:
                raise RuntimeError('Session configuration changed')
        paths = re.findall(r'(?m)^\s*\$config\[.sess_save_path.\]\s*=\s*"([^"]+)";', config)
        if len(paths) != 1 or Path(paths[0]) != folder:
            raise RuntimeError('Session location changed')
    count = 0
    with os.scandir(str(folder)) as entries:
        for entry in entries:
            if not SESSION.fullmatch(entry.name):
                continue
            try:
                if not regular(entry.stat(follow_symlinks=False), cutoff):
                    continue
                if count == 10000:
                    raise RuntimeError('Session cleanup limit reached')
                with os.fdopen(os.open(entry.path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK), 'rb') as f:
                    fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
                    st = os.fstat(f.fileno())
                    if regular(st, cutoff) and os.path.samestat(st, os.lstat(entry.path)):
                        if apply:
                            os.unlink(entry.path)
                        count += 1
            except (FileNotFoundError, BlockingIOError):
                continue
    return count


def signature(st):
    return st.st_dev, st.st_ino, st.st_size, st.st_mtime_ns, st.st_ctime_ns


def digest(stream):
    h = hashlib.sha256()
    for part in iter(lambda: stream.read(262144), b''):
        h.update(part)
    return h.digest()


def verify(bundle, batch):
    with zipfile.ZipFile(str(bundle)) as z:
        if sorted(z.namelist()) != sorted(p.name for p, _ in batch):
            raise RuntimeError('Unexpected archive inventory')
        for path, original in batch:
            if signature(path.lstat()) != signature(original):
                raise RuntimeError('Source changed')
            with z.open(path.name) as saved, path.open('rb') as source:
                if digest(saved) != digest(source):
                    raise RuntimeError('Archive mismatch')


def compact(folder, private, cutoff, apply):
    directory(folder)
    if folder.parent.resolve() != folder.parent:
        raise RuntimeError('Unexpected archive parent')
    eligible = []
    for path in folder.iterdir():
        match = SNAPSHOT.fullmatch(path.name)
        if not match or match[1] not in SOURCES or match[1].endswith('.php') != bool(match[2]):
            continue
        st = path.lstat()
        if regular(st, cutoff) and 0 < st.st_size <= 64 * 1024**2:
            eligible.append((path, st))
    batch, size = [], 0
    for path, st in sorted(eligible, key=lambda item: item[1].st_mtime):
        if len(batch) >= 1500 or size + st.st_size > 512 * 1024**2:
            break
        batch.append((path, st))
        size += st.st_size
    if apply and batch:
        space = os.statvfs(str(private))
        if space.f_bavail * space.f_frsize < size + 512 * 1024**2:
            raise RuntimeError('Insufficient space to archive safely')
        bundle = private / ('timetable-history-' + time.strftime('%Y%m%d') + '-' + os.urandom(12).hex() + '.zip')
        with zipfile.ZipFile(str(bundle), 'x', compression=zipfile.ZIP_DEFLATED, compresslevel=2) as z:
            for path, st in batch:
                if signature(path.lstat()) != signature(st):
                    raise RuntimeError('Snapshot changed')
                z.write(str(path), path.name)
        with bundle.open('rb') as stream:
            os.fsync(stream.fileno())
        fd = os.open(str(private), os.O_RDONLY | os.O_DIRECTORY)
        try:
            os.fsync(fd)
        finally:
            os.close(fd)
        verify(bundle, batch)
        for path, original in batch:
            if signature(path.lstat()) != signature(original):
                raise RuntimeError('Original changed, keeping both copies')
            path.unlink()
    return len(batch), len(eligible)-len(batch)


def maintain(live, apply=False):
    home = live.parent.parent
    private = home / '.timetable-deploy'
    directory(live)
    directory(private)
    if stat.S_IMODE(private.stat().st_mode) != 0o700:
        raise RuntimeError('Unsafe private storage')
    os.umask(0o077)
    lock_path = private / '.deploy.lock'
    if not lock_path.exists() or lock_path.is_symlink():
        raise RuntimeError('Missing or unexpected lock')
    with lock_path.open('rb') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        cutoff = time.time() - 30 * DAY
        sessions = purge_sessions(live.parent / 'cramschool', cutoff, apply)
        snapshots, pending = compact(live / 'data' / '_backup', private, cutoff, apply)
        def fail(error):
            raise error
        total = 1 + sum(len(dirs) + len(files) for _, dirs, files in os.walk(str(home), onerror=fail))
        blocks = os.statvfs(str(home))
        result = dict(applied=apply, sessions=sessions, snapshots=snapshots, pending=pending,
                      entries=total, free_slots=500000-total,
                      warning=total >= 400000 or blocks.f_bavail*blocks.f_frsize < 2*1024**3 or pending>3000)
        return result
