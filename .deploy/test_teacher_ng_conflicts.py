"""Staff-scoped conflict badges; real endpoint, synthetic filesystem."""
import shutil
import unittest
from urllib.parse import quote
import test_lesson_creation as fixture

class TeacherNgConflictsTests(unittest.TestCase):
    setUpClass=classmethod(fixture.LessonCreationTests.setUpClass.__func__)
    tearDownClass=classmethod(fixture.LessonCreationTests.tearDownClass.__func__)
    write=classmethod(fixture.LessonCreationTests.write.__func__)
    client=classmethod(fixture.LessonCreationTests.client.__func__)
    request=classmethod(fixture.LessonCreationTests.request.__func__)
    login=classmethod(fixture.LessonCreationTests.login.__func__)
    post=fixture.LessonCreationTests.post
    snapshot=fixture.LessonCreationTests.snapshot
    tearDown=fixture.LessonCreationTests.tearDown

    def setUp(self):
        fixture.LessonCreationTests.setUp(self)
        shutil.copyfile(fixture.ROOT/'teacher_ng_conflicts_api.php',self.root/'teacher_ng_conflicts_api.php')
        self.date='2026-09-25'
        self.endpoint='teacher_ng_conflicts_api.php?dates='+self.date
        self.a=fixture.row(7); self.a['担当講師']='検証teacher'
        self.b=fixture.row(8); self.b['担当講師']='検証teacher'
        self.c=fixture.row(9); self.c['担当講師']='別講師'
        self.d=fixture.row(10); self.d['担当講師']='未提出講師'
        self.write('schedule_data.json',{'schedule':[self.a,self.b,self.c,self.d]})

    def test_subset_by_role_explicit_only_notes_never_returned(self):
        date=self.date
        self.write('teacher_ng.json',[
            dict(date=date,teacher='検証teacher',slots=['⑨'],note='私的な理由'),
            dict(date=date,teacher='別講師',allDay=True,slots=[],note='他人の私的な理由'),
            dict(date=date,teacher='未提出講師',slots=[],allDay=False)])
        expected=[dict(key=fixture.key(self.b),slots=['⑨'])]
        code,response=self.request(self.endpoint,client=self.teacher)
        self.assertEqual(code,200);self.assertEqual(response['days'][date],expected)
        code,response=self.request(self.endpoint)
        self.assertEqual(code,200)
        self.assertEqual(response['days'][date],expected+[dict(key=fixture.key(self.c),slots=['⑩'])])
        self.assertNotIn('私的',str(response))

    def test_extension_half_open_bounds_slash_dates_and_deleted(self):
        date=self.date
        a=dict(self.a,日付=date.replace('-','/'),終了='20:10')
        b=dict(self.a,日付=date.replace('-','/'),終了='20:11',クラス='延長')
        deleted=dict(self.b,_追加ID='deleted')
        self.write('schedule_data.json',{'schedule':[a,b]})
        self.write('added_lessons.json',[deleted])
        self.write('edited_lessons.json',{'ADD:deleted':{'_deleted':True}})
        self.write('teacher_ng.json',[dict(date=date,teacher='検証teacher',slots=['⑨'])])
        expected=dict(key=fixture.key(dict(b,日付=date)),slots=['⑨'])
        self.assertEqual(self.request(self.endpoint)[1]['days'][date],[expected])

    def test_read_only_auth_and_input_validation(self):
        self.write('teacher_ng.json',[dict(date=self.date,teacher='検証teacher',slots=['⑨'])])
        before=self.snapshot()
        self.assertEqual(self.request(self.endpoint,client=self.client())[0],401)
        self.assertEqual(self.post(self.endpoint,{})[0],405)
        self.assertEqual(self.request('teacher_ng_conflicts_api.php?dates=2026-02-30')[0],400)
        dates=','.join('2026-10-%02d'%i for i in range(1,32))+',2026-11-01'
        self.assertEqual(self.request('teacher_ng_conflicts_api.php?dates='+quote(dates))[0],400)
        self.assertEqual(self.request(self.endpoint)[0],200)
        self.assertEqual(before,self.snapshot())
