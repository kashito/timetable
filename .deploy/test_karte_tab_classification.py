import urllib.parse
import unittest
from test_lesson_subject_tabs import LessonSubjectTabsTests
import test_lesson_creation as fixture

class KarteTabClassificationTests(unittest.TestCase):
    setUpClass=classmethod(LessonSubjectTabsTests.setUpClass.__func__)
    tearDownClass=classmethod(LessonSubjectTabsTests.tearDownClass.__func__)
    write=classmethod(LessonSubjectTabsTests.write.__func__)
    client=classmethod(LessonSubjectTabsTests.client.__func__)
    request=classmethod(LessonSubjectTabsTests.request.__func__)
    login=classmethod(LessonSubjectTabsTests.login.__func__)
    post=LessonSubjectTabsTests.post
    snapshot=LessonSubjectTabsTests.snapshot
    tearDown=LessonSubjectTabsTests.tearDown
    prepare_group=LessonSubjectTabsTests.prepare_group
    setUp=LessonSubjectTabsTests.setUp
    get=LessonSubjectTabsTests.get
    api=LessonSubjectTabsTests.api

    def test_moves_original_karte_without_rewriting_it_and_filters_history(self):
        k=fixture.key(self.first)
        self.write('lesson_records.json',{k:{'eventKey':k,'className':self.first['クラス'],'date':'2026-09-25','slot':'⑧','memo':'既存カルテ','subject':'数学','homework':'期限付き課題','replies':[{'text':'返信'}]}})
        self.api(self.today,'理科',action='add')
        self.api(self.today,'数学',action='add')
        before=self.snapshot()['lesson_records.json']
        query='lesson_karte_classification_api.php?'+urllib.parse.urlencode({'key':fixture.key(self.today)})
        self.assertEqual(self.request(query,client=self.client())[0],401)
        code,result=self.request(query,client=self.teacher)
        self.assertEqual(code,200,result)
        row=next(r for r in result['rows'] if r['key']==k)
        args={'key':fixture.key(self.today),'recordKey':k,'subject':'理科','from':'','revision':row['revision']}
        self.assertEqual(self.request('lesson_karte_classification_api.php',args,self.teacher)[0],403)
        self.assertEqual(self.request('lesson_karte_classification_api.php',{**args,'subject':'不明'},self.teacher,self.teacher_csrf)[0],400)
        self.assertEqual(self.request('lesson_karte_classification_api.php',args,self.teacher,self.teacher_csrf)[0],200)
        self.assertEqual(self.snapshot()['lesson_records.json'],before)
        self.assertEqual(self.get(self.today,'理科')[1]['history'][0]['memo'],'既存カルテ')
        self.assertFalse(any(x['memo']=='既存カルテ' for x in self.get(self.today,'数学')[1]['history']))
        self.assertEqual(self.request('lesson_karte_classification_api.php',args,self.teacher,self.teacher_csrf)[0],409)
        self.assertEqual(self.request('lesson_karte_classification_api.php',{**args,'subject':'','from':'理科'},self.teacher,self.teacher_csrf)[0],200)
        self.assertEqual(self.snapshot()['lesson_records.json'],before)
        self.assertEqual(self.get(self.today,'数学')[1]['history'][0]['memo'],'既存カルテ')

if __name__=='__main__':unittest.main()
