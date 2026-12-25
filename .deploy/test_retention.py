"""Synthetic retention tests. No network and no operations on the application."""
import os
from pathlib import Path
import tempfile
import time
import unittest
from unittest.mock import patch
import zipfile

try:
    import fcntl
    import retention as job
except ImportError:
    if os.name != 'nt':
        raise


@unittest.skipIf(os.name == 'nt', 'Uses production Unix file semantics')
class RetentionTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.home = Path(temp.name).resolve()
        self.app = self.home / 'web' / 'cramschool'
        self.live = self.home / 'web' / '2026summer'
        self.snap = self.live / 'data' / '_backup'
        self.private = self.home / '.timetable-deploy'
        self.sessions = self.app / 'session'
        for folder in (self.snap, self.private, self.sessions):
            folder.mkdir(parents=True)
        self.private.chmod(0o700)
        (self.private / '.deploy.lock').touch()
        for env in ('config','config/production'):
            p = self.app / 'application' / env / 'config.php'
            p.parent.mkdir(parents=True)
            p.write_text("$config['sess_driver'] = 'files';\n$config['sess_expiration'] = 7200;\n"
                         "$config['sess_match_ip'] = FALSE;\n$config['sess_cookie_name'] = 'ci_session';\n"
                         "$config['sess_save_path'] = \"" + str(self.sessions) + "/\";\n")
        self.old = self.sessions / ('ci_session' + 'z'*26)
        self.old.write_bytes(b'fixture')
        self.history = self.snap / 'class_state.json.20261001_120000.abcdef012345.bak'
        self.history.write_bytes(b'{"test":123}')
        self.protected = self.snap / 'staff_accounts.php.20261001_120000.abcdef012345.bak.php'
        self.protected.write_bytes(b'private')
        self.current = self.live / 'data' / 'class_state.json'
        self.current.write_bytes(b'{}')
        self.at = time.time() + 31 * job.DAY
        self.clock = patch.object(job.time, 'time', return_value=self.at)
        self.clock_mock = self.clock.start()
        self.addCleanup(self.clock.stop)
        self.addCleanup(os.umask, os.umask(0o077))

    def test_preview(self):
        r = job.maintain(self.live)
        self.assertEqual((r['sessions'],r['snapshots']), (1,1))
        self.assertTrue(self.old.exists() and self.history.exists())
        self.assertFalse(list(self.private.glob('*.zip')))

    def test_archive_and_repeat(self):
        job.maintain(self.live, True)
        self.assertFalse(self.old.exists() or self.history.exists())
        self.assertEqual(self.current.read_bytes(), b'{}')
        self.assertEqual(self.protected.read_bytes(), b'private')
        with zipfile.ZipFile(next(self.private.glob('*.zip'))) as z:
            self.assertEqual(z.namelist(), [self.history.name])
            self.assertEqual(z.read(self.history.name), b'{"test":123}')
        self.assertEqual(job.maintain(self.live, True)['snapshots'], 0)

    def test_busy_links_and_unrelated_files(self):
        (self.sessions / 'other').touch()
        (self.sessions / ('ci_session' + 'e'*26)).symlink_to(self.old)
        with self.old.open('rb') as stream:
            fcntl.flock(stream, fcntl.LOCK_EX)
            self.assertEqual(job.maintain(self.live, True)['sessions'], 0)
        self.assertEqual(len(list(self.sessions.iterdir())), 3)

    def test_recent(self):
        self.clock_mock.return_value = time.time() - 2*job.DAY
        job.maintain(self.live, True)
        self.assertTrue(self.old.exists() and self.history.exists())

    def test_bad_verification_keeps_original(self):
        with patch.object(job, 'verify', side_effect=RuntimeError('simulated verification failure')):
            with self.assertRaises(RuntimeError):
                job.maintain(self.live, True)
        self.assertEqual(self.history.read_bytes(), b'{"test":123}')

    def test_config_change_stops(self):
        (self.app / 'application/config/production/config.php').write_text('')
        with self.assertRaises(RuntimeError):
            job.maintain(self.live, True)
        self.assertTrue(self.old.exists() and self.history.exists())

    def test_active_snapshots_and_wrong_names_are_ignored(self):
        wrong = self.snap / 'class_state.json.20261001_120000.abcdef012345.bak.php'
        wrong.touch()
        link = self.snap / 'lesson_records.json.20261001_120000.abcdef012345.bak'
        link.symlink_to(self.current)
        self.assertEqual(job.maintain(self.live, True)['snapshots'], 1)
        self.assertTrue(wrong.exists() and link.is_symlink())
        self.assertEqual(self.current.read_bytes(), b'{}')

    def test_disk_space_failure_preserves_source(self):
        with patch.object(job.os, 'statvfs', return_value=type('Space', (), dict(f_bavail=1, f_frsize=1024))()):
            with self.assertRaises(RuntimeError):
                job.maintain(self.live, True)
        self.assertTrue(self.history.exists())

    def test_private_permissions(self):
        self.private.chmod(0o755)
        with self.assertRaises(RuntimeError):
            job.maintain(self.live, True)
        self.assertTrue(self.old.exists() and self.history.exists())
