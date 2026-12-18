"""Staff-only subject tabs against isolated synthetic timetable files."""
import json
import shutil
import unittest
import urllib.parse
import test_lesson_creation as fixture


class LessonSubjectTabsTests(unittest.TestCase):
    setUpClass=classmethod(fixture.LessonCreationTests.setUpClass.__func__)
    tearDownClass=classmethod(fixture.LessonCreationTests.tearDownClass.__func__)
    write=classmethod(fixture.LessonCreationTests.write.__func__)
    client=classmethod(fixture.LessonCreationTests.client.__func__)
    request=classmethod(fixture.LessonCreationTests.request.__func__)
    login=classmethod(fixture.LessonCreationTests.login.__func__)
    post=fixture.LessonCreationTests.post
    snapshot=fixture.LessonCreationTests.snapshot
    tearDown=fixture.LessonCreationTests.tearDown
    prepare_group=fixture.LessonCreationTests.prepare_group
    php_options=['-d','disable_functions=str_contains,str_starts_with,array_is_list']

    def setUp(self):
        fixture.LessonCreationTests.setUp(self)
        shutil.copyfile(fixture.ROOT/'lesson_subject_api.php',self.root/'lesson_subject_api.php')
        self.first={**fixture.row(), '_追加ID':'a', '科目':'理科'}
        self.today={**fixture.row(), '_追加ID':'b', '日付':'2026-09-26', '科目':'数学', '担当講師':'別の講師'}
        self.other={**self.today, '_追加ID':'c', 'クラス':'別のクラス'}
        self.write('added_lessons.json',[self.first,self.today,self.other])
        self.write('lesson_records_subjects.php',{})
        self.url_api='lesson_subject_api.php'

    def get(self,row,subject=None,client=None):
        query={'key':row if isinstance(row,str) else fixture.key(row)}
        if subject is not None:query['subject']=subject
        return self.request(self.url_api+'?'+urllib.parse.urlencode(query),client=client)

    def api(self,row,subject,**kw):
        return self.request(self.url_api,{'key':row if isinstance(row,str) else fixture.key(row),'subject':subject,**kw},self.teacher,self.teacher_csrf)

    def test_separate_tabs_follow_subject_across_teachers_and_preserve_shared_data(self):
        self.write('lesson_records.json',{fixture.key(self.first):{'memo':'共通のカルテ','homework':'共通の宿題'}})
        self.write('class_state.json',{fixture.key(self.first):{'attendance':{'架空生徒':'出席'}}})
        before=self.snapshot()
        self.assertEqual(self.api(self.first,'理科',action='add')[0],200)
        code,j=self.get(self.first,'理科')
        self.assertEqual(code,200,j)
        self.assertEqual(j['subjects'],['理科'])
        self.assertEqual(j['entry']['memo'],'')
        self.assertEqual(self.api(self.first,'理科',memo='電流の確認',message='次は回路',revision=j['entry']['revision'])[0],200)
        self.assertEqual(self.api(self.first,'数学',memo='二次関数',message='',revision='')[0],200)
        code,j=self.get(self.today,'理科')
        self.assertEqual(code,200,j)
        self.assertEqual(j['entry']['memo'],'')
        self.assertIn('理科',j['suggestions'])
        self.assertEqual(j['history'][0]['memo'],'電流の確認')
        self.assertEqual(j['history'][0]['message'],'次は回路')
        self.assertEqual(self.get(self.today,'数学')[1]['history'][0]['memo'],'二次関数')
        self.assertEqual(self.get(self.other,'理科')[1]['history'],[])
        self.assertEqual(self.get(self.first,'理科',self.client())[0],401)
        self.assertEqual(self.request('lesson_record_api.php?action=homework',client=self.client())[1]['records'][fixture.key(self.first)]['homework'],'共通の宿題')
        self.assertEqual({k for k,v in self.snapshot().items() if v!=before.get(k)},{'lesson_records_subjects.php'})

    def test_merge_requires_both_revisions_and_keeps_originals_and_other_lessons(self):
        a=self.api(self.today,'理科',memo='電流',message='理科向け',revision='')[1]['entry']
        b=self.api(self.today,'数学',memo='関数',message='数学向け',revision='')[1]['entry']
        self.api(self.first,'理科',memo='以前の理科',message='',revision='')
        args=dict(action='merge',source='理科',sourceRevision=a['revision'],revision=b['revision'])
        before=self.snapshot()
        self.assertEqual(self.api(self.today,'数学',**args)[0],400)
        self.assertEqual(self.api(self.today,'数学',**{**args,'sourceRevision':'old','confirmed':True})[0],409)
        self.assertEqual(before,self.snapshot())
        code,j=self.api(self.today,'数学',**args,confirmed=True)
        self.assertEqual(code,200,j)
        self.assertEqual(j['entry']['memo'],'【数学】\n関数\n\n【理科】\n電流')
        self.assertEqual(j['entry']['message'],'【数学】\n数学向け\n\n【理科】\n理科向け')
        self.assertEqual(self.get(self.today)[1]['subjects'],['数学'])
        self.assertEqual(self.get(self.first,'理科')[1]['entry']['memo'],'以前の理科')
        raw=(self.root/'data'/'lesson_records_subjects.php').read_text()
        self.assertTrue(raw.startswith('<?php exit; ?>'))
        self.assertIn('"merged"',raw)
        self.assertEqual(self.api(self.today,'数学',memo='上書きしない',message='',revision=b['revision'])[0],409)

    def test_active_linked_member_and_linked_detail_use_same_tab(self):
        group,rows=self.prepare_group(False,False)
        self.write('added_lessons.json',rows)
        self.write('lesson_groups.json',{group['id']:group})
        key=group['key']
        self.assertEqual(self.api(key,'英語',memo='共通コマ内の英語',message='動詞',revision='')[0],200)
        self.assertEqual(self.get(rows[0],'英語')[1]['entry']['memo'],'共通コマ内の英語')
        group['active']=False
        self.write('lesson_groups.json',{group['id']:group})
        self.assertEqual(self.get(key,'英語')[0],404)
        code,j=self.get(rows[0],'英語')
        self.assertEqual(code,200,j)
        self.assertEqual(j['entry']['memo'],'')
        self.assertTrue(j['history'][0]['previousStructure'])

    def test_reads_explicit_legacy_subject_only_and_does_not_expose_mixed_notes(self):
        self.write('lesson_records.json',{
            'legacy':{'date':'2026-09-10','className':'検証クラス','slot':'⑧','subject':'理科','memo':'以前は天体'},
            'mixed':{'date':'2026-09-12','className':'検証クラス','subject':'理科、数学','memo':'混ざった記録'},
        })
        j=self.get(self.today,'理科')[1]
        self.assertEqual([r['memo'] for r in j['history']],['以前は天体'])
        self.assertEqual(j['entry']['memo'],'')

    def test_requires_session_csrf_live_lesson_and_valid_tab_name(self):
        self.assertEqual(self.api('missing','理科',action='add')[0],404)
        self.assertEqual(self.api(self.today,'改\n行',action='add')[0],400)
        self.assertEqual(self.request(self.url_api,{'key':fixture.key(self.today),'subject':'理科','action':'add'},self.teacher)[0],403)
