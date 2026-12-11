"""Report homework due dates via the authenticated generator endpoint."""
import unittest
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
        self.assertEqual(data['days']['2026-10-12'], [dict(className='検証クラス', text='別日に提出', dueTime='18:30', explicit=True)])
        self.assertCountEqual([r['text'] for r in data['days']['2026-10-13']], ['前の授業で課した課題', 'この授業までに予習'])
        self.assertEqual([r['text'] for r in data['days']['2026-10-20']], ['次の授業の課題'])
        self.assertNotIn('出してはいけないカルテ', str(data))
        self.assertEqual(self.request('lesson_record_api.php?action=homework', client=self.client())[1]['records'][fixture.key(first)]['homework'], '次の授業の課題')


if __name__ == '__main__':
    unittest.main()
