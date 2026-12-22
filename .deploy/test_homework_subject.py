"""Subject labels change only the staff view and preserve assignment identity."""
import shutil
import unittest
import test_homework_postponement as postponement
import test_lesson_creation as fixture

class HomeworkSubjectTests(postponement.HomeworkPostponementTests):
    def setUp(self):
        super().setUp()
        for name in ['lesson_subject_api.php','lesson_subject_classification.php','homework_subject_api.php']:
            shutil.copyfile(fixture.ROOT/name,self.root/name)

    def test_classification_preserves_student_data_and_moves_back(self):
        key=fixture.key(self.rows[3])
        item=self.task()
        before=self.public_records()
        learner=self.catalog()
        for name in ['国語','英語']:
            code,data=self.post('lesson_subject_api.php',dict(key=key,subject=name,action='add'))
            self.assertEqual(code,200,data)
        def assign(target,expected='',client=None,csrf=None):
            fields=dict(key=key,taskId=item['id'],subject=target,expected=expected)
            return self.request('homework_subject_api.php',fields,client or self.teacher,self.teacher_csrf if csrf is None else csrf)
        self.assertEqual(assign('国語',client=self.a,csrf=self.a_csrf)[0],401)
        self.assertEqual(assign('国語',csrf='')[0],403)
        self.assertEqual(assign('不明')[0],409)
        self.assertEqual(assign('国語')[0],200)
        self.assertEqual(assign('英語')[0],409)
        tagged=next(i for i in self.context(3)['items'] if i['id']==item['id'])
        self.assertEqual(tagged['id'],item['id'])
        self.assertEqual(tagged['subjectTab'],'国語')
        self.assertEqual(assign('英語','国語')[0],200)
        self.assertEqual(next(i for i in self.context(3)['items'] if i['id']==item['id'])['subjectTab'],'英語')
        self.assertEqual(assign('','英語')[0],200)
        self.assertEqual(next(i for i in self.context(3)['items'] if i['id']==item['id'])['subjectTab'],'')
        self.assertEqual(self.public_records(),before)
        self.assertEqual(self.catalog(),learner)

    def test_next_lesson_homework_can_be_classified_without_changing_due_today(self):
        key=fixture.key(self.rows[3])
        data=self.context(3)
        upcoming=data['upcoming'][0]
        self.assertEqual(upcoming['assignedDate'],'2026-10-08')
        self.assertEqual(upcoming['targetDate'],'2026-10-15')
        self.assertNotIn(upcoming['id'],[i['id'] for i in data['items']])
        self.assertEqual(self.post('lesson_subject_api.php',dict(key=key,subject='数学',action='add'))[0],200)
        code,result=self.request('homework_subject_api.php',dict(key=key,taskId=upcoming['id'],subject='数学',expected=''),self.teacher,self.teacher_csrf)
        self.assertEqual(code,200,result)
        after=self.context(3)
        self.assertEqual(after['items'],data['items'])
        self.assertEqual(after['homework'],data['homework'])
        self.assertEqual(next(i for i in after['upcoming'] if i['id']==upcoming['id'])['subjectTab'],'数学')

# Limit this module to the new regression; the base tests have their own suite.
for name in dir(postponement.HomeworkPostponementTests):
    if name.startswith('test_'):
        setattr(HomeworkSubjectTests,name,None)
