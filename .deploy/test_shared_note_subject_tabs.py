"""Move existing messages without changing the underlying note or access rules."""
import shutil
import urllib.parse
import test_lesson_creation as fixture
import test_teacher_todo_overview as base


def test_classification_round_trip(self):
    def notes(client=None):
        return self.request('shared_notes_api.php?className=Current', client=client or self.teacher)
    def row(note_id):
        return next(x for x in notes()[1]['notes'] if x['id'] == note_id)
    def classify(note_id, tab, key=None, client=None, csrf=None, version=None):
        return self.request('shared_notes_api.php', {
            'action': 'classify', 'className': 'Current', 'id': note_id,
            'version': version or row(note_id)['version'], 'subjectTab': tab,
            'lessonKey': key or fixture.key(self.rows[0]),
        }, client or self.teacher, csrf if csrf is not None else self.teacher_csrf)
    self.write('class_memos.json', {'Current': '昔の共有メモ'})
    r=self.rows[0]
    for subject in ('数学','理科'):
        code, body=self.request('lesson_subject_api.php',{
            'action':'add','key':fixture.key(r),'subject':subject,
        },self.teacher,self.teacher_csrf)
        self.assertEqual(code,200,body)
    ordinary='ordinary-note'; before=row(ordinary)
    compare=lambda r:{k:v for k,v in r.items() if k not in ('version','subjectTab')}
    self.assertEqual(classify(ordinary,'存在しない')[0],400)
    self.assertEqual(classify(ordinary,'数学',fixture.key(self.rows[-1]))[0],403)
    self.assertEqual(classify('mine','数学')[0],403)
    self.assertEqual(classify(ordinary,'数学',version='stale')[0],409)
    self.assertEqual(classify(ordinary,'数学',client=self.client())[0],401)
    self.assertEqual(classify(ordinary,'数学',csrf='invalid')[0],403)
    for name in ('数学','理科',''):
        code, data=classify(ordinary,name)
        self.assertEqual(code,200,data)
        self.assertEqual(row(ordinary).get('subjectTab',''),name)
        self.assertEqual(compare(row(ordinary)),compare(before))
    legacy=next(x for x in notes()[1]['notes'] if x['text']=='昔の共有メモ')
    self.assertEqual(classify(legacy['id'],'数学')[0],200)
    projected=[x for x in notes()[1]['notes'] if x['text']=='昔の共有メモ']
    self.assertEqual(len(projected),1)
    self.assertEqual(compare(projected[0]),compare(legacy))
    self.assertEqual(projected[0]['subjectTab'],'数学')


class SharedNoteSubjectTabsTests(base.TeacherTodoOverviewTests):
    def setUp(self):
        super().setUp()
        for filename in ('lesson_subject_api.php','lesson_subject_classification.php'):
            shutil.copyfile(fixture.ROOT/filename,self.root/filename)

    test_classification_round_trip=test_classification_round_trip
