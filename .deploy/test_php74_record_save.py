"""Exercise record saves without PHP 8-only prefix functions (production is PHP 7.4)."""
import urllib.parse
import shutil
import test_lesson_creation as fixture

class Php74RecordSaveTests(fixture.LessonCreationTests):
    php_options=['-d','disable_functions=str_starts_with']
    def test_single_saves_as_teacher_and_admin_then_reloads(self):
        row=fixture.row(5);row.update(_追加ID='php74-single',_sourceKey='ADD:php74-single');self.write('added_lessons.json',[row]);key=fixture.key(row)
        for client,csrf,name in [(self.teacher,self.teacher_csrf,'teacher'),(self.admin,self.csrf,'admin')]:
            code,j=self.request('lesson_record_api.php',dict(eventKey=key,memo='PHP74 '+name,homework='',dueHomework=''),client,csrf);self.assertEqual(code,200,j)
            code,j=self.request('lesson_record_api.php?key='+urllib.parse.quote(key),client=client);self.assertEqual(code,200,j);self.assertEqual(j['record']['memo'],'PHP74 '+name)
    def test_group_revision_guard_still_rejects_missing_and_stale_revision(self):
        group,rows=self.prepare_group(with_next=False,deleted=False);key=group['key'];path='lesson_record_api.php?key='+urllib.parse.quote(key)
        old=self.request(path)[1]['record'];payload=dict(eventKey=key,memo='PHP74 common memo',homework='common homework')
        before=self.snapshot();code,j=self.request('lesson_record_api.php',payload,self.teacher,self.teacher_csrf);self.assertEqual(code,409,j);self.assertEqual(before,self.snapshot())
        payload['expectedRevision']=old['_revision'];code,j=self.request('lesson_record_api.php',payload,self.teacher,self.teacher_csrf);self.assertEqual(code,200,j);self.assertEqual(self.request(path)[1]['record']['memo'],'PHP74 common memo')
        before=self.snapshot();code,j=self.request('lesson_record_api.php',payload,self.teacher,self.teacher_csrf);self.assertEqual(code,409,j);self.assertEqual(before,self.snapshot())

    def test_single_autosave_merges_attendance_and_refuses_stale_homework(self):
        row=fixture.row(5);row.update(_追加ID='auto-single',_sourceKey='ADD:auto-single')
        self.write('schedule_data.json', {});self.write('added_lessons.json',[row]);self.write('lesson_groups.json',{});self.write('lesson_records.json',{});self.write('class_state.json',{})
        key=fixture.key(row); path='lesson_record_api.php?key='+urllib.parse.quote(key)
        shutil.copyfile(fixture.ROOT/'state_api.php',self.root/'state_api.php')
        def state(**body):return self.request('state_api.php',dict(eventKey=key,**body),self.teacher,self.teacher_csrf)
        code,j=state(attendance={'検証生徒':'出席','別の生徒':'早退'},attendanceMinutes={'別の生徒':10});self.assertEqual(code,200,j)
        code,j=state(attendance={'検証生徒':'遅刻'},attendanceMinutes={'検証生徒':5},mergeAttendance=True);self.assertEqual(code,200,j)
        self.assertEqual(j['state']['attendance'],{'検証生徒':'遅刻','別の生徒':'早退'})
        self.assertEqual(j['state']['attendanceMinutes'],{'検証生徒':5,'別の生徒':10})
        code,j=state(attendance={'検証生徒':'---'},mergeAttendance=True);self.assertEqual(code,200,j)
        self.assertEqual(j['state']['attendance'],{'別の生徒':'早退'})
        self.assertEqual(j['state']['attendanceMinutes'],{'別の生徒':10})
        payload=dict(eventKey=key,homework='自動保存',expectedRevision='')
        code,j=self.request('lesson_record_api.php',payload,self.teacher,self.teacher_csrf);self.assertEqual(code,200,j)
        payload['expectedRevision']=j['record']['_revision'];payload['homework']='2回目'
        code,j=self.request('lesson_record_api.php',payload,self.teacher,self.teacher_csrf);self.assertEqual(code,200,j)
        payload['homework']='古い版では上書きしない'
        code,j=self.request('lesson_record_api.php',payload,self.teacher,self.teacher_csrf);self.assertEqual(code,409,j)
        self.assertEqual(self.request(path,client=self.teacher)[1]['record']['homework'],'2回目')

    def test_linked_autosave_returns_exact_new_revision(self):
        group,rows=self.prepare_group(with_next=False,deleted=False); gid=group['id']
        path='lesson_group_api.php?action=detail&id='+gid
        version=self.request(path,client=self.teacher)[1]['version']
        for homework in ['第1自動保存','第2自動保存']:
            code,j=self.request('lesson_group_api.php',dict(action='save',id=gid,version=version,memo='カルテ',homework=homework),self.teacher,self.teacher_csrf)
            self.assertEqual(code,200,j); version=j['version']
            got=self.request(path,client=self.teacher)[1]
            self.assertEqual(got['version'],version)
            self.assertEqual(got['record']['homework'],homework)


for name in vars(fixture.LessonCreationTests):
    if name.startswith('test_'):setattr(Php74RecordSaveTests,name,None)
