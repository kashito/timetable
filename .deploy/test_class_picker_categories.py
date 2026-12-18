"""The timetable class picker stores presentation overrides, never lesson data."""
import shutil
import unittest
import test_lesson_creation as fixture


class ClassPickerCategoriesTests(unittest.TestCase):
    setUpClass = classmethod(fixture.LessonCreationTests.setUpClass.__func__)
    tearDownClass = classmethod(fixture.LessonCreationTests.tearDownClass.__func__)
    write = classmethod(fixture.LessonCreationTests.write.__func__)
    client = classmethod(fixture.LessonCreationTests.client.__func__)
    request = classmethod(fixture.LessonCreationTests.request.__func__)
    login = classmethod(fixture.LessonCreationTests.login.__func__)
    snapshot = fixture.LessonCreationTests.snapshot
    tearDown = fixture.LessonCreationTests.tearDown
    php_options = ['-d', 'disable_functions=str_contains,str_starts_with,array_is_list']

    def setUp(self):
        fixture.LessonCreationTests.setUp(self)
        shutil.copyfile(fixture.ROOT / 'class_tree_api.php', self.root / 'class_tree_api.php')
        self.name = '小6算数'
        self.api = 'class_tree_api.php'
        row = {**fixture.row(), 'クラス': self.name}
        self.write('added_lessons.json', [{**row, '_追加ID': 'fake'}])
        self.write('student_master.json', [{'クラス': self.name, '生徒名': '架空生徒'}])
        self.write('class_state.json', {fixture.key(row): {'attendance': {'架空生徒': '出席'}}})

    def test_move_and_reset_leave_underlying_class_untouched(self):
        old = self.snapshot()
        path = ['中学生', '1年生']
        result = self.request(self.api, {'name': self.name, 'path': path}, self.admin, self.csrf)
        self.assertEqual(result, (200, {'ok': True, 'paths': {self.name: path}}))
        self.assertEqual(self.request(self.api, client=self.teacher)[1]['paths'], {self.name: path})
        self.assertEqual({n for n, v in self.snapshot().items() if old.get(n) != v}, {'lesson_records_class_picker_categories.php'})
        raw = (self.root / 'data' / 'lesson_records_class_picker_categories.php').read_text()
        self.assertTrue(raw.startswith('<?php exit; ?>'))
        self.assertEqual(self.request(self.api, {'name': self.name, 'path': None}, self.admin, self.csrf)[1]['paths'], {})

    def test_requires_admin_session_and_csrf_to_write(self):
        payload = {'name': self.name, 'path': ['新しい分類']}
        old = self.snapshot()
        self.assertEqual(self.request(self.api, client=self.client())[0], 401)
        self.assertEqual(self.request(self.api, payload, self.teacher, self.teacher_csrf)[0], 403)
        self.assertEqual(self.request(self.api, payload, self.admin)[0], 403)
        self.assertEqual(self.request(self.api, {**payload, 'name': '不明クラス'}, self.admin, self.csrf)[0], 409)
        self.assertEqual(self.request(self.api, {**payload, 'path': ['改\n行']}, self.admin, self.csrf)[0], 400)
        self.assertEqual(self.request(self.api, {**payload, 'path': ['深さ', '二', '三']}, self.admin, self.csrf)[0], 400)
        self.assertEqual(self.snapshot(), old)
