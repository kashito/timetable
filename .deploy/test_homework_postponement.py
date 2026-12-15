"""Teacher-only deferral against isolated PHP with synthetic homework."""
import urllib.error
import urllib.parse
import test_homework_materials as materials
import test_shared_completion as shared
import test_lesson_creation as fixture

class HomeworkPostponementTests(materials.HomeworkMaterialsTests):
    def setUp(self):
        super().setUp()
        self.write('homework_postponement_config.php', {'verifiedPrivateRoutes': True})

    def move(self, item, action, client=None, csrf=None):
        return self.request('homework_explanation_api.php',
                            dict(taskId=item['id'], action=action, expectedRevision=item['revision']),
                            client or self.teacher, self.teacher_csrf if csrf is None else csrf)

    def public_records(self):
        code, data = self.request('lesson_record_api.php?action=homework', client=self.a)
        self.assertEqual(code, 200, data)
        return data['records']

    def test_postpone_preserves_task_date_attachment_and_personal_completion(self):
        self.assertEqual(self.save_date('2026-10-23')[0], 200)
        item = self.task()
        private = next(i for i in self.catalog() if i['text'] == item['text'])
        self.assertEqual(self.check(private, True)[0], 200)
        self.assertEqual(self.upload(item['id'])[0], 200)
        item = self.task()
        file = item['attachments'][0]
        self.assertEqual(self.move(item, 'postpone', self.a, self.a_csrf)[0], 401)
        self.assertEqual(self.move(item, 'postpone', self.teacher, '')[0], 403)
        code, data = self.move(item, 'postpone')
        self.assertEqual(code, 200, data)
        postponed = data['item']
        self.assertTrue(postponed['postponed'])
        self.assertFalse(postponed['checked'])
        self.assertEqual(self.move(item, 'restore')[0], 409)
        for name in ['検証生徒A', '検証生徒B']:
            self.assertNotIn(item['text'], [i['text'] for i in self.shared_catalog(name)])
        self.assertNotIn(item['text'], [i['text'] for i in self.catalog()])
        self.assertNotIn(item['text'], self.public_records()[fixture.key(self.rows[2])]['homework'])
        self.assertNotIn(item['text'], self.context()['homework'])
        self.assertIn(shared.TEXT[1], self.context()['homework'])
        self.assertTrue(next(i for i in self.context(4)['items'] if i['id'] == item['id'])['postponed'])
        self.assertNotIn(item['text'], [i['text'] for i in self.request('lesson_record_api.php?action=generator_due_homework')[1]['days'].get('2026-10-23', [])])
        fid = urllib.parse.quote(file['id'])
        for path in ['student_file_download.php?id=' + fid, 'student_attachment_api.php?action=download&id=' + fid]:
            with self.assertRaises(urllib.error.HTTPError) as err:
                self.a.open(self.url+'/'+path)
            self.assertEqual(err.exception.code, 404)
        self.assertEqual(self.request('homework_material_api.php?taskId='+item['id'], client=self.a)[0], 404)
        self.assertEqual(self.request('student_attachment_api.php?action=all', client=self.a)[1]['attachments'], [])
        with self.teacher.open(self.url+'/student_file_download.php?id='+fid) as response:
            self.assertEqual(response.read(), materials.PDF)
        self.assertEqual(self.move(postponed, 'restore')[0], 200)
        restored = self.task()
        self.assertEqual(restored['id'], item['id'])
        self.assertEqual(restored['dueAt'], item['dueAt'])
        self.assertEqual(restored['attachments'], item['attachments'])
        self.assertFalse(restored['checked'])
        self.assertFalse(restored['postponed'])
        self.assertTrue(next(i for i in self.catalog() if i['text'] == item['text'])['checked'])
        with self.a.open(self.url+'/student_file_download.php?id='+fid) as response:
            self.assertEqual(response.read(), materials.PDF)

    def test_postpone_merged_due_alias_without_hiding_same_text_on_other_date(self):
        code, data = self.post('lesson_record_api.php',dict(eventKey=fixture.key(self.rows[3]), homework=shared.TEXT[0], dueHomework=shared.TEXT[0]))
        self.assertEqual(code, 200, data)
        item = next(i for i in self.context(3)['items'] if i['text']==shared.TEXT[0])
        self.assertGreaterEqual(len(item['aliases']),2)
        self.assertEqual(self.move(item, 'postpone')[0],200)
        records=self.public_records()
        self.assertNotIn(shared.TEXT[0],records[fixture.key(self.rows[2])]['homework'])
        self.assertNotIn(shared.TEXT[0],records[fixture.key(self.rows[3])]['dueHomework'])
        self.assertIn(shared.TEXT[0],records[fixture.key(self.rows[3])]['homework'])

    def test_postpone_fails_closed_when_host_rules_not_verified(self):
        (self.root/'data/homework_postponement_config.php').unlink()
        item=self.task()
        self.assertFalse(self.context()['canPostpone'])
        self.assertEqual(self.move(item, 'postpone')[0],503)
        self.assertTrue(self.common_check(item)['checked'])

    def test_completed_cannot_be_postponed_without_unchecking(self):
        item=self.common_check(self.task())
        self.assertEqual(self.move(item, 'postpone')[0],409)
        self.assertTrue(self.task()['checked'])

for name in vars(materials.HomeworkMaterialsTests):
    if name.startswith('test_'):
        setattr(HomeworkPostponementTests, name, None)
