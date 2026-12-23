"""Report homework due dates via the authenticated generator endpoint."""
import unittest
from datetime import datetime, timedelta, timezone
from urllib.parse import quote
import test_lesson_creation as fixture


class GeneratorDueHomeworkTests(unittest.TestCase):
    setUpClass = classmethod(fixture.LessonCreationTests.setUpClass.__func__)
    tearDownClass = classmethod(fixture.LessonCreationTests.tearDownClass.__func__)
    write = classmethod(fixture.LessonCreationTests.write.__func__)
    client = classmethod(fixture.LessonCreationTests.client.__func__)
    request = classmethod(fixture.LessonCreationTests.request.__func__)
    login = classmethod(fixture.LessonCreationTests.login.__func__)

    def test_actual_due_day_direct_timed_linked_and_teacher_handoff(self):
        def lesson(date, id, slot=6, cls='検証クラス', teacher='検証講師'):
            return dict(fixture.row(slot), 日付=date, クラス=cls, 担当講師=teacher, _追加ID=id, _sourceKey='ADD:'+id)

        previous = lesson('2026-10-06', 'prev')
        first = lesson('2026-10-13', 'first', 6, teacher='交代講師')
        second = lesson('2026-10-13', 'second', 7, teacher='交代講師')
        following = lesson('2026-10-20', 'after')
        other = lesson('2026-10-13', 'other', 4, '別クラス')
        gid = 'e' * 24
        key = 'GROUP:' + gid
        self.write('schedule_data.json', {})
        self.write('added_lessons.json', [previous, first, second, following, other])
        self.write('lesson_groups.json', {gid: dict(id=gid, key=key, sources=[first['_sourceKey'], second['_sourceKey']], snapshot=[first, second], active=True)})
        self.write('lesson_records.json', {
            fixture.key(previous): dict(eventKey=fixture.key(previous), date=previous['日付'], homework='前の授業で課した課題\n別日に提出', memo='出してはいけないカルテ', homeworkTaskRefs={'next': [
                dict(id='hwx_'+'a'*32, text='前の授業で課した課題'),
                dict(id='hwx_'+'b'*32, text='別日に提出', dueDate='2026-10-12', dueTime='18:30'),
            ]}),
            key: dict(eventKey=key, date=first['日付'], homework='次の授業の課題', dueHomework='この授業までに予習\n前の授業で課した課題'),
            fixture.key(other): dict(eventKey=fixture.key(other), date=other['日付'], homework='次回授業日未登録'),
        })
        path = 'lesson_record_api.php?action=generator_due_homework'
        self.assertEqual(self.request(path, client=self.client())[0], 401)
        self.assertEqual(self.request(path, client=self.teacher)[0], 403)
        before = (self.root/'data'/'lesson_records.json').read_bytes()
        status, data = self.request(path)
        self.assertEqual(status, 200, data)
        self.assertEqual(before, (self.root/'data'/'lesson_records.json').read_bytes())
        self.assertEqual(set(data['days']), {'2026-10-12','2026-10-13','2026-10-20'})
        self.assertEqual(data['days']['2026-10-12'], [dict(className='検証クラス', text='別日に提出', dueTime='18:30', explicit=True, assignmentSources=[dict(teachers=[], assignedOn='', lessonOn='2026-10-06', lessonTeachers=['検証講師'])])])
        self.assertCountEqual([r['text'] for r in data['days']['2026-10-13']], ['前の授業で課した課題', 'この授業までに予習'])
        self.assertEqual([r['text'] for r in data['days']['2026-10-20']], ['次の授業の課題'])
        self.assertNotIn('出してはいけないカルテ', str(data))
        whole='lesson_record_api.php?action=whole_due_homework'
        self.assertEqual(self.request(whole,client=self.client())[0],401)
        self.assertEqual(self.request(whole,client=self.teacher),(200,data))
        self.assertNotIn('次の授業の課題',[item['text'] for item in data['days']['2026-10-13']])
        self.assertEqual(self.request('lesson_record_api.php?action=homework', client=self.client())[1]['records'][fixture.key(first)]['homework'], '次の授業の課題')


    def test_authorship_uses_saving_teacher_and_survives_other_teacher_edits(self):
        prior = fixture.row(6)
        following = dict(fixture.row(6), 日付='2026-10-02', 担当講師='次回の担当講師')
        self.write('schedule_data.json', {'schedule': [prior, following], 'students': []})
        for name in ['lesson_groups.json', 'added_lessons.json']:
            self.write(name, {} if name.startswith('lesson_groups') else [])
        key = fixture.key(prior)
        self.write('lesson_records.json', {key: {'eventKey': key, 'date': prior['日付'],
            'homework': '旧宿題', 'author': '元カルテの作成者', 'editedBy': '旧編集者'}})
        h_id = 'hwx_' + 'f' * 32
        status, detail = self.request('lesson_record_api.php?key=' + quote(key), client=self.teacher)
        self.assertEqual(status, 200, detail)
        old = detail['record']['homeworkTaskRefs']['next'][0]
        status, saved = self.request('lesson_record_api.php', dict(eventKey=key,
            homework='旧宿題\n次回の課題', dueHomework='この日までに提出', homeworkTaskRefs={
                'next': [old, {'id': h_id, 'text': '次回の課題', 'dueDate': following['日付'], 'dueTime': '19:00'}],
            }), client=self.teacher, csrf=self.teacher_csrf)
        self.assertEqual(status, 200, saved)
        refs = saved['record']['homeworkTaskRefs']
        self.assertNotIn('assignedBy', refs['next'][0])
        self.assertEqual(refs['next'][1]['assignedBy'], ['検証teacher'])
        today = datetime.now(timezone(timedelta(hours=9))).date().isoformat()
        self.assertEqual(refs['next'][1]['assignedOn'], today)
        self.assertNotIn('assignedOn', refs['next'][0])
        self.assertEqual(refs['due'][0]['assignedBy'], ['検証teacher'])
        status, saved = self.request('lesson_record_api.php', dict(eventKey=key,
            memo='別の先生がカルテを編集', homework='旧宿題\n次回の課題'), csrf=self.csrf)
        self.assertEqual(status, 200, saved)
        code, summary = self.request('lesson_record_api.php?action=generator_due_homework')
        self.assertEqual(code, 200, summary)
        items = {i['text']: i for day in summary['days'].values() for i in day}
        self.assertEqual(items['次回の課題']['assignedBy'], ['検証teacher'])
        self.assertEqual(items['次回の課題']['dueTime'], '19:00')
        self.assertEqual(items['次回の課題']['assignmentSources'],
                         [dict(teachers=['検証teacher'], assignedOn=today, lessonOn=prior['日付'], lessonTeachers=['検証講師'])])
        public = self.request('lesson_record_api.php?action=homework', client=self.client())[1]
        self.assertNotIn('assignmentSources', str(public))
        self.assertNotIn('assignedOn', str(public))
        self.assertEqual(items['この日までに提出']['assignedBy'], ['検証teacher'])
        self.assertNotIn('assignedBy', items['旧宿題'])
        self.assertNotIn('assignedBy', str(self.request('lesson_record_api.php?action=homework', client=self.client())[1]))

    def test_linked_group_single_assignment_stays_attributed_once(self):
        rows = [dict(fixture.row(slot), _追加ID='group-'+str(slot), _sourceKey='ADD:group-'+str(slot)) for slot in [4, 5]]
        gid = 'a' * 24
        gkey = 'GROUP:' + gid
        self.write('schedule_data.json', {'schedule': [], 'students': []})
        self.write('added_lessons.json', rows)
        self.write('lesson_groups.json', {gid: dict(id=gid, key=gkey, sources=[r['_sourceKey'] for r in rows], snapshot=rows, active=True)})
        self.write('lesson_records.json', {gkey: {}})
        detail_path = 'lesson_group_api.php?action=detail&id=' + gid
        status, detail = self.request(detail_path, client=self.teacher)
        self.assertEqual(status, 200, detail)
        status, saved = self.request('lesson_group_api.php', dict(action='save', id=gid, version=detail['version'],
            memo='検証', dueHomework='連結の宿題', homework='', attendance={}), client=self.teacher, csrf=self.teacher_csrf)
        self.assertEqual(status, 200, saved)
        code, summary = self.request('lesson_record_api.php?action=generator_due_homework')
        self.assertEqual(code, 200, summary)
        self.assertEqual(summary['days']['2026-09-25'], [dict(className='検証クラス', text='連結の宿題',
            dueTime='', explicit=False, assignedBy=['検証teacher'],
            assignmentSources=[dict(teachers=['検証teacher'], assignedOn=datetime.now(timezone(timedelta(hours=9))).date().isoformat(), lessonOn='2026-09-25', lessonTeachers=['検証講師'])])])

if __name__ == '__main__':
    unittest.main()
