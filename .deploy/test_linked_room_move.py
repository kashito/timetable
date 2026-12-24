"""Linked room moves and failed commits against isolated synthetic data only.

Faults are installed into temporary copies of the PHP functions. Production
code has no request parameter, environment switch, or global test hook.
"""
import hashlib
import json
import secrets
import shutil
import unittest
import urllib.parse

import test_lesson_creation as fixture


FAULT_HELPERS = r'''<?php
function roomMoveTestFault($stage,$file){
  file_put_contents(__DIR__.'/fault_calls.jsonl',json_encode([$stage,basename($file)])."\n",FILE_APPEND);
  $faults=json_decode(file_get_contents(__DIR__.'/faults.json'),true);
  return in_array(basename($file),$faults[$stage]??[],true);
}
function roomMoveTestBackup($file){
  return roomMoveTestFault('backup',$file)?false:safeDataBackup($file);
}
function roomMoveTestWrite($file,$data,$flags=0){
  foreach(['.tmp.'=>'prepare','.restore.'=>'restore_write'] as $marker=>$stage){
    $pos=strrpos($file,$marker);
    if($pos!==false&&roomMoveTestFault($stage,substr($file,0,$pos)))
      return file_put_contents($file,substr($data,0,max(0,strlen($data)-1)),$flags);
  }
  return file_put_contents($file,$data,$flags);
}
function roomMoveTestRename($from,$to){
  $stage=strpos($from,'.restore.')!==false?'restore_rename':'commit';
  return roomMoveTestFault($stage,$to)?false:rename($from,$to);
}
'''


class LinkedRoomMoveTests(unittest.TestCase):
    setUpClass = classmethod(fixture.LessonCreationTests.setUpClass.__func__)
    tearDownClass = classmethod(fixture.LessonCreationTests.tearDownClass.__func__)
    write = classmethod(fixture.LessonCreationTests.write.__func__)
    client = classmethod(fixture.LessonCreationTests.client.__func__)
    request = classmethod(fixture.LessonCreationTests.request.__func__)
    login = classmethod(fixture.LessonCreationTests.login.__func__)
    post = fixture.LessonCreationTests.post
    snapshot = fixture.LessonCreationTests.snapshot
    read = fixture.LessonCreationTests.read
    tearDown = fixture.LessonCreationTests.tearDown
    php_options = ['-d', 'opcache.enable=0']

    def setUp(self):
        fixture.LessonCreationTests.setUp(self)
        for name in ['lesson_group_move_api.php', 'lesson_links.php']:
            shutil.copyfile(fixture.ROOT / name, self.root / name)
        source = self.root / 'lesson_links.php'
        text = source.read_text(encoding='utf-8')
        begin = text.index('function safeDataTransaction(')
        end = text.index('// Release a vacant occurrence', begin)
        transaction = text[begin:end]
        self.assertIn('safeDataBackup($file)', transaction)
        transaction = transaction.replace('safeDataBackup($file)', 'roomMoveTestBackup($file)')
        transaction = transaction.replace('@file_put_contents(', '@roomMoveTestWrite(')
        transaction = transaction.replace('@rename(', '@roomMoveTestRename(')
        text = text[:begin] + transaction + text[end:]
        source.write_text(text.replace('<?php', "<?php\nrequire_once __DIR__.'/fault_helpers.php';", 1), encoding='utf-8')
        (self.root / 'fault_helpers.php').write_text(FAULT_HELPERS, encoding='utf-8')
        self.faults()
        backup = self.root / 'data' / '_backup'
        backup.mkdir(exist_ok=True)
        (backup / 'preexisting-preserved.bak').write_bytes(b'preexisting backup must stay unchanged\n')

    def faults(self, **faults):
        (self.root / 'faults.json').write_text(json.dumps(faults), encoding='utf-8')
        (self.root / 'fault_calls.jsonl').write_text('', encoding='utf-8')

    def calls(self):
        return [json.loads(line) for line in (self.root / 'fault_calls.jsonl').read_text().splitlines()]

    def diagnostic(self):
        marker = 'timetable transaction failure: '
        lines = (self.root / 'server.log').read_text(encoding='utf-8').splitlines()
        return json.loads([line.split(marker, 1)[1] for line in lines if marker in line][-1])

    def backups(self):
        return {p.name: hashlib.sha256(p.read_bytes()).hexdigest()
                for p in (self.root / 'data' / '_backup').iterdir() if p.is_file()}

    def assert_backups_preserved(self, before):
        after = self.backups()
        self.assertEqual({name: after.get(name) for name in before}, before)

    def assert_no_temporary_files(self):
        self.assertEqual(list((self.root / 'data').glob('*.tmp.*')), [])
        self.assertEqual(list((self.root / 'data').glob('*.restore.*')), [])

    def december_group(self, room='未設定'):
        rows = []
        for index in [2, 3]:
            r = fixture.row(index)
            r.update({'日付': '2026-12-25', 'クラス': '入試過去問実践', '教室': room,
                      '_追加ID': 'december-room-' + str(index),
                      '_sourceKey': 'ADD:december-room-' + str(index)})
            rows.append(r)
        gid = 'b' * 24
        group = dict(id=gid, key='GROUP:' + gid, sources=[r['_sourceKey'] for r in rows],
                     snapshot=rows, active=True, mealBreak=False)
        keys = [fixture.key(r) for r in rows]
        self.write('added_lessons.json', rows)
        self.write('edited_lessons.json', {})
        self.write('lesson_groups.json', {gid: group})
        self.write('lesson_records.json', {
            group['key']: {'memo': '保持する共通カルテ', 'homework': '保持する宿題',
                           'author': '記録作成者', 'replies': [{'text': '保持する返信'}]},
            keys[0]: {'memo': '保持する元カルテ', 'author': '元の記録作成者'},
            'UNRELATED': {'memo': '別の記録'}})
        # Interleave unrelated keys and include distinct scalar types. A room
        # move must preserve both their values and the original file bytes.
        self.write('class_state.json', {
            keys[0]: {'attendance': {'検証生徒A': '出席'}, 'ready': True, 'number': 0},
            'UNRELATED': {'ready': False, 'number': '0'},
            keys[1]: {'publicNote': '保持する連絡', 'count': 1}})
        self.write('lesson_fixed.json', {
            keys[0]: {'fixed': False}, 'UNRELATED': {'fixed': True},
            keys[1]: {'fixed': False, 'sequence': 0}})
        self.write('room_overrides.json', {
            keys[0]: {'room': room}, 'UNRELATED': {'room': '青'}, keys[1]: {'room': room}})
        self.write('lesson_key_aliases.json', {'EARLIER': 'FORMER', 'FORMER': keys[0]})
        self.write('student_attachments.json', [
            {'id': 'attachment-a', 'key': 'EARLIER', 'name': '保持する資料.pdf'},
            {'id': 'attachment-b', 'key': keys[1]}])
        return group, rows

    def plan(self, rows, **values):
        payload = dict(sourceKey=rows[0]['_sourceKey'], date='2026-12-25', slot='③', room='白')
        payload.update(values)
        status, result = self.request('lesson_group_move_api.php?' + urllib.parse.urlencode(payload))
        self.assertEqual(status, 200, result)
        return dict(payload, version=result['version'], requestId=secrets.token_hex(16))

    def assert_error_is_private(self, reply):
        error = reply['error']
        for private in [str(self.root), '入試過去問実践', '検証講師', '検証生徒A', '保持する']:
            self.assertNotIn(private, error)

    def test_room_only_skips_unchanged_backups_preserves_bytes_and_replays(self):
        unchanged = ['class_state.json', 'lesson_fixed.json', 'student_attachments.json',
                     'lesson_key_aliases.json']
        for original_room in ['未設定', '']:
            with self.subTest(original_room=original_room):
                group, rows = self.december_group(original_room)
                payload = self.plan(rows)
                self.faults(backup=unchanged)
                before, backups = self.snapshot(), self.backups()
                status, result = self.post('lesson_group_move_api.php', payload)
                self.assertEqual(status, 200, result)
                self.assertEqual((result['group']['date'], result['group']['slots'],
                                  result['group']['room']), ('2026-12-25', '③④', '白'))
                after = self.snapshot()
                for name in unchanged + ['added_lessons.json']:
                    self.assertEqual(after[name], before[name], name)
                self.assertEqual({name for stage, name in self.calls() if stage == 'backup'},
                                 {'edited_lessons.json', 'lesson_records.json',
                                  'room_overrides.json', 'lesson_groups.json'})
                for old in rows:
                    moved = self.read('edited_lessons.json')[old['_sourceKey']]
                    self.assertEqual(moved, {**old, '教室': '白'})
                    self.assertEqual(self.read('room_overrides.json')[fixture.key(old)]['room'], '白')
                records = self.read('lesson_records.json')
                self.assertEqual(records[group['key']]['memo'], '保持する共通カルテ')
                self.assertEqual(records[group['key']]['homework'], '保持する宿題')
                self.assertEqual(records[group['key']]['author'], '記録作成者')
                self.assertEqual(records[fixture.key(rows[0])]['memo'], '保持する元カルテ')
                self.assertEqual(len(self.read('lesson_groups.json')[group['id']]['moveHistory']), 1)
                self.assert_backups_preserved(backups)
                self.assert_no_temporary_files()
                saved_backups = self.backups()
                status, result = self.post('lesson_group_move_api.php', payload)
                self.assertEqual(status, 200, result)
                self.assertTrue(result['replayed'])
                self.assertEqual(after, self.snapshot())
                self.assertEqual(saved_backups, self.backups())

    def test_required_backup_failure_preserves_originals_and_can_retry(self):
        group, rows = self.december_group()
        payload = self.plan(rows)
        self.faults(backup=['lesson_groups.json'])
        before, backups = self.snapshot(), self.backups()
        status, result = self.post('lesson_group_move_api.php', payload)
        self.assertEqual(status, 500, result)
        self.assertIn('バックアップ作成', result['error'])
        self.assertIn('lesson_groups.json', result['error'])
        self.assertIn('記録を変更せず', result['error'])
        self.assertEqual(self.diagnostic(), dict(stage='backup', file='lesson_groups.json',
                                                recovery='not_started', recoveryFiles=[]))
        self.assert_error_is_private(result)
        self.assertEqual(before, self.snapshot())
        self.assertEqual([r['教室'] for r in self.read('added_lessons.json')], ['未設定', '未設定'])
        self.assert_backups_preserved(backups)
        self.assert_no_temporary_files()
        self.faults()
        status, result = self.post('lesson_group_move_api.php', payload)
        self.assertEqual(status, 200, result)
        self.assertEqual(len(self.read('lesson_groups.json')[group['id']]['moveHistory']), 1)

    def test_required_short_temporary_write_preserves_originals(self):
        _, rows = self.december_group()
        payload = self.plan(rows)
        self.faults(prepare=['lesson_groups.json'])
        before, backups = self.snapshot(), self.backups()
        status, result = self.post('lesson_group_move_api.php', payload)
        self.assertEqual(status, 500, result)
        self.assertIn('一時ファイルの作成', result['error'])
        self.assertIn('lesson_groups.json', result['error'])
        self.assertEqual(before, self.snapshot())
        self.assert_error_is_private(result)
        self.assert_backups_preserved(backups)
        self.assert_no_temporary_files()

    def test_failed_commit_verifies_byte_identical_rollback(self):
        _, rows = self.december_group()
        payload = self.plan(rows)
        self.faults(commit=['lesson_groups.json'])
        before, backups = self.snapshot(), self.backups()
        status, result = self.post('lesson_group_move_api.php', payload)
        self.assertEqual(status, 500, result)
        self.assertIn('ファイルの差し替え', result['error'])
        self.assertIn('lesson_groups.json', result['error'])
        self.assertIn('戻ったことを確認', result['error'])
        self.assertEqual(self.diagnostic(), dict(stage='commit', file='lesson_groups.json',
                                                recovery='verified', recoveryFiles=[]))
        self.assertEqual(before, self.snapshot())
        self.assertTrue(any(stage == 'restore_rename' for stage, _ in self.calls()))
        self.assert_error_is_private(result)
        self.assert_backups_preserved(backups)
        self.assert_no_temporary_files()

    def test_failed_commit_removes_only_file_created_by_transaction(self):
        _, rows = self.december_group()
        (self.root / 'data' / 'edited_lessons.json').unlink()
        payload = self.plan(rows)
        self.faults(commit=['lesson_groups.json'])
        before, backups = self.snapshot(), self.backups()
        status, result = self.post('lesson_group_move_api.php', payload)
        self.assertEqual(status, 500, result)
        self.assertIn('戻ったことを確認', result['error'])
        self.assertEqual(before, self.snapshot())
        self.assertFalse((self.root / 'data' / 'edited_lessons.json').exists())
        self.assert_backups_preserved(backups)
        self.assert_no_temporary_files()

    def test_unverified_rollback_never_claims_records_are_protected(self):
        for stage in ['restore_write', 'restore_rename']:
            with self.subTest(stage=stage):
                _, rows = self.december_group()
                payload = self.plan(rows)
                self.faults(commit=['lesson_groups.json'], **{stage: ['edited_lessons.json']})
                before, backups = self.snapshot(), self.backups()
                original = (self.root / 'data' / 'edited_lessons.json').read_bytes()
                status, result = self.post('lesson_group_move_api.php', payload)
                self.assertEqual(status, 500, result)
                self.assertIn('戻せたか確認できません', result['error'])
                self.assertIn('再試行せず', result['error'])
                self.assertIn('復旧確認: edited_lessons.json', result['error'])
                self.assertNotIn('記録を保護', result['error'])
                self.assertNotIn('戻ったことを確認', result['error'])
                self.assertEqual(self.diagnostic(), dict(stage='commit', file='lesson_groups.json',
                                                        recovery='unverified', recoveryFiles=['edited_lessons.json']))
                after = self.snapshot()
                copies = list((self.root / 'data').glob('*.restore.*'))
                for copy in copies:
                    self.addCleanup(copy.unlink, missing_ok=True)
                self.assertEqual(set(after) - set(before), {copy.name for copy in copies})
                self.assertEqual({name for name in before if after.get(name) != before[name]},
                                 {'edited_lessons.json'})
                self.assertTrue(any(p.read_bytes() == original for p in
                                    (self.root / 'data' / '_backup').glob('edited_lessons.json.*.bak')))
                self.assert_error_is_private(result)
                self.assert_backups_preserved(backups)
                if stage == 'restore_rename':
                    self.assertEqual(len(copies), 1)
                    self.assertEqual(copies[0].read_bytes(), original)
                    self.assertEqual(list((self.root / 'data').glob('*.tmp.*')), [])
                else:
                    self.assert_no_temporary_files()
                # Only the isolated fixture removes these deliberately retained
                # copies, after proving they remain available for recovery.
                for copy in copies:
                    copy.unlink()

    def test_key_change_still_requires_attachment_backup(self):
        _, rows = self.december_group()
        payload = self.plan(rows, date='2026-12-26', slot='⑤')
        self.faults(backup=['student_attachments.json'])
        before = self.snapshot()
        status, result = self.post('lesson_group_move_api.php', payload)
        self.assertEqual(status, 500, result)
        self.assertIn('バックアップ作成', result['error'])
        self.assertIn('student_attachments.json', result['error'])
        self.assertEqual(before, self.snapshot())
        self.assert_no_temporary_files()

    def test_corrupt_original_is_not_rewritten_or_skipped(self):
        _, rows = self.december_group()
        payload = self.plan(rows)
        (self.root / 'data' / 'student_attachments.json').write_bytes(b'{broken')
        before, backups = self.snapshot(), self.backups()
        status, result = self.post('lesson_group_move_api.php', payload)
        self.assertEqual(status, 500, result)
        self.assertIn('既存JSONに問題', result['error'])
        self.assertEqual(before, self.snapshot())
        self.assertEqual(backups, self.backups())
        self.assertEqual(self.calls(), [])
        self.assert_no_temporary_files()


if __name__ == '__main__':
    unittest.main()
