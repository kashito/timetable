"""Real PHP endpoints against isolated synthetic data; never production data."""
import hashlib
import http.cookiejar
import json
import os
from pathlib import Path
import secrets
import shutil
import socket
import subprocess
import tempfile
import time
import unittest
import urllib.error
import urllib.parse
import urllib.request

ROOT = Path(os.environ.get('LESSON_TEST_SOURCE', Path(__file__).resolve().parents[1]))
PHP = os.environ.get('TIMETABLE_TEST_PHP', 'php')
FILES = ['attendance_minutes.php','homework_materials.php','api_response.php','homework_explanation.php', 'homework_subject_data.php', 'homework_subject_api.php', 'lesson_subject_classification.php', 'lesson_karte_classification_api.php', 'student_ng_rules.php', 'teacher_shift.php', 'data_safety.php', 'staff_security.php', 'staff_auth_api.php', 'lesson_roster.php', 'lesson_policy.php',
         'lesson_groups.php', 'lesson_links.php', 'lesson_copy_api.php', 'lesson_add_api.php', 'lesson_resize_api.php',
         'recording_context.php', 'homework_completion.php', 'student_homework_api.php', 'lesson_record_api.php', 'lesson_group_api.php',
         'lesson_group_lengthen_api.php', 'lesson_group_extend_api.php', 'lesson_group_shorten_api.php', 'lesson_create_group_api.php']
SLOTS = list('①②③④⑤⑥⑦⑧⑨⑩⑪')
TIMES = [('13:30','14:10'),('14:20','15:00'),('15:10','15:50'),('16:00','16:40'),
         ('16:50','17:30'),('17:40','18:20'),('18:30','19:10'),('19:20','20:00'),
         ('20:10','20:50'),('21:00','21:40'),('21:50','22:30')]

def row(slot=6):
    return {'日付':'2026-09-25','時間番号':SLOTS[slot],'クラス':'検証クラス','担当講師':'検証講師',
            '種別':'授業','科目':'','教室':'青','給与区分':'','開始':TIMES[slot][0],
            '終了':TIMES[slot][1],'備考':'持ち物のテスト'}

def key(r):
    return '|'.join(r.get(f,'') for f in ['日付','時間番号','クラス','担当講師','種別','科目'])

class LessonCreationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory(prefix='timetable-lessons-test-')
        cls.root = Path(cls.temp.name).resolve()
        for name in FILES: shutil.copyfile(ROOT/name, cls.root/name)
        (cls.root/'data').mkdir(); (cls.root/'sessions').mkdir()
        cls.password = secrets.token_urlsafe(20)
        hashed = subprocess.check_output([PHP,'-r','echo password_hash(stream_get_contents(STDIN), PASSWORD_DEFAULT);'],input=cls.password.encode()).decode()
        cls.write('staff_accounts.php', {name:dict(id=name,name='検証'+name,role=name,active=True,version=1,mustChange=False,passwordHash=hashed) for name in ['admin','teacher']})
        cls.write('site_private_settings.php', dict(schema=1,initialAdminName='検証管理者',payrollExcludedNames=[],teacherToneRules=[]))
        with socket.socket() as sock: sock.bind(('127.0.0.1',0)); port=sock.getsockname()[1]
        cls.url='http://127.0.0.1:'+str(port)
        cls.log=(cls.root/'server.log').open('wb')
        cls.server=subprocess.Popen([PHP,*getattr(cls,'php_options',[]),'-d','session.save_path='+str(cls.root/'sessions'),'-S','127.0.0.1:'+str(port),'-t',str(cls.root)],stdout=cls.log,stderr=cls.log,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
        for _ in range(100):
            try:
                with socket.create_connection(('127.0.0.1',port),timeout=.1): break
            except OSError: time.sleep(.05)
        cls.admin,cls.csrf=cls.login('admin'); cls.teacher,cls.teacher_csrf=cls.login('teacher')

    @classmethod
    def write(cls, name, value):
        (cls.root/'data'/name).write_text(('<?php exit; ?>\n' if name.endswith('.php') else '')+json.dumps(value,ensure_ascii=False),encoding='utf-8')

    @classmethod
    def client(cls): return urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))

    @classmethod
    def request(cls, path, data=None, client=None, csrf=None):
        headers={'Content-Type':'application/json'}
        if csrf: headers['X-CSRF-Token']=csrf
        request=urllib.request.Request(cls.url+'/'+path, data=json.dumps(data,ensure_ascii=False).encode() if data is not None else None, headers=headers)
        try: response=(client or cls.admin).open(request,timeout=8)
        except urllib.error.HTTPError as e: response=e
        with response: return response.status,json.loads(response.read())

    @classmethod
    def login(cls, user):
        client=cls.client(); _,j=cls.request('staff_auth_api.php',client=client)
        code,j=cls.request('staff_auth_api.php',dict(action='login',id=user,password=cls.password),client,j['csrf'])
        assert code==200, j
        return client,j['csrf']

    @classmethod
    def tearDownClass(cls):
        cls.server.terminate();cls.server.wait(8);cls.log.close()
        assert cls.root.parent==Path(tempfile.gettempdir()).resolve() and cls.root.name.startswith('timetable-lessons-test-')
        cls.temp.cleanup()

    def setUp(self):
        for name in ['added_lessons.json','edited_lessons.json','lesson_groups.json','lesson_records.json','class_state.json','lesson_fixed.json','room_overrides.json','student_attachments.json','teacher_ng.json','lesson_key_aliases.json']:
            self.write(name, [] if name in ['added_lessons.json','student_attachments.json','teacher_ng.json'] else {})
        self.write('schedule_data.json', {'schedule':[], 'students':[]})
        self.account_hash=self.snapshot()['staff_accounts.php']

    def tearDown(self): self.assertEqual(self.snapshot()['staff_accounts.php'],self.account_hash)

    def snapshot(self):
        return {p.name:hashlib.sha256(p.read_bytes()).hexdigest() for p in (self.root/'data').iterdir() if p.is_file() and p.name!='.write.lock'}

    def read(self,name): return json.loads((self.root/'data'/name).read_text(encoding='utf-8'))
    def post(self,path,data): return self.request(path,data,csrf=self.csrf)
    def payload(self,count=3,slot=6):
        r=row(slot);r['終了']=TIMES[min(slot+count-1,10)][1]
        return dict(row=r,count=count,mealBreak=True,requestId=secrets.token_hex(16))
    def create(self, payload=None):return self.post('lesson_create_group_api.php',payload or self.payload())
    def prepare_group(self, with_next=True, deleted=True):
        rows=[]
        for slot in ([4,5,6] if with_next else [4,5]):
            r=row(slot);r['_追加ID']='fixture-'+str(slot);r['_sourceKey']='ADD:'+r['_追加ID'];rows.append(r)
        self.write('added_lessons.json', rows)
        group={'id':'a'*24,'key':'GROUP:'+'a'*24,'sources':[r['_sourceKey'] for r in rows[:2]],'snapshot':rows[:2],'active':True,'mealBreak':False}
        self.write('lesson_groups.json', {group['id']:group})
        self.write('lesson_records.json', {group['key']:{'memo':'共通カルテ','homework':'共通宿題'}})
        if with_next and deleted:
            code,j=self.post('lesson_add_api.php',dict(action='delete',sourceKey=rows[2]['_sourceKey']))
            self.assertEqual(code,200,j)
        return group, rows
    def plan(self,g): return self.request('lesson_group_lengthen_api.php?id='+g['id'])
    def lengthen(self,g,plan,**extra):return self.post('lesson_group_lengthen_api.php',dict(id=g['id'],version=plan['version'],requestId=secrets.token_hex(16),mealBreak=True,**extra))

    def copy_setup(self, extra=None, link=True, count=1):
        source=row(4)
        source['_追加ID']='copy-source'
        source['教室']='PC'
        self.write('added_lessons.json',[source]+(extra or []))
        self.write('lesson_move_archive.json',{})
        _,j=self.request('lesson_copy_api.php?sourceKey=ADD%3Acopy-source')
        return source,dict(sourceKey='ADD:copy-source',version=j['version'],requestId=secrets.token_hex(16),
                           targets=[dict(date=source['日付'],slot=SLOTS[i],room='PC') for i in range(5,5+count)],link=link)

    def test_copy_frees_empty_slot_and_archives_real_data_after_confirmation(self):
        source,p=self.copy_setup()
        old=key(row(5))
        record={'memo':'以前のカルテ','homework':'以前の宿題'}
        state={'attendance':{'検証生徒':'出席'},'ready':True,'publicNote':'以前の連絡'}
        self.write('lesson_records.json',{key(source):{'memo':'元のカルテ'},old:record})
        self.write('class_state.json',{old:state})
        self.write('lesson_fixed.json',{old:{'fixed':True}})
        self.write('room_overrides.json',{old:{'room':'別室'}})
        self.write('student_attachments.json',[{'key':old,'id':'fixture-file'}])
        before=self.snapshot()
        code,j=self.post('lesson_copy_api.php',p)
        self.assertEqual(code,409,j);self.assertTrue(j['copyConflict'])
        self.assertFalse(j['replacesLessons']);self.assertIn('時間割に授業はありません',j['error'])
        self.assertNotIn('以前のカルテ',j['error']);self.assertEqual(before,self.snapshot())
        code,result=self.post('lesson_copy_api.php',dict(p,resolveCopyConflict=j['copyToken']))
        self.assertEqual(code,200,result);self.assertEqual(result['group']['slots'],'⑤⑥')
        archive_key,archived=next(iter(self.read('lesson_move_archive.json').items()))
        self.assertEqual(archived['records']['lesson_records.json'],record)
        self.assertEqual(archived['records']['class_state.json'],state)
        self.assertEqual(self.read('student_attachments.json')[0]['key'],archive_key)
        self.assertNotIn(old,self.read('lesson_fixed.json'))
        self.assertNotIn(old,self.read('room_overrides.json'))
        common=self.read('lesson_records.json')[result['group']['key']]
        self.assertIn('元のカルテ',common['memo'])
        self.assertNotIn('以前のカルテ',common['memo'])
        self.assertNotIn(old,common['sourceRecords'])
        self.assertNotIn('attendance',self.read('class_state.json')[old])
        after=self.snapshot()
        code,j=self.post('lesson_copy_api.php',dict(p,resolveCopyConflict=j['copyToken']))
        self.assertEqual(code,200,j);self.assertTrue(j['replayed']);self.assertEqual(after,self.snapshot())

    def test_copy_conflict_confirmation_invalidated_if_records_change(self):
        _,p=self.copy_setup(count=2)
        old=key(row(6))
        self.write('class_state.json',{old:{'publicNote':'古い'}})
        _,first=self.post('lesson_copy_api.php',p)
        self.write('class_state.json',{old:{'publicNote':'新しい'}})
        before=self.snapshot()
        code,j=self.post('lesson_copy_api.php',dict(p,resolveCopyConflict=first['copyToken']))
        self.assertEqual(code,409,j);self.assertNotEqual(first['copyToken'],j['copyToken'])
        self.assertEqual(before,self.snapshot())
        code,j=self.post('lesson_copy_api.php',dict(p,resolveCopyConflict=j['copyToken']))
        self.assertEqual(code,200,j);self.assertEqual(j['group']['slots'],'⑤⑥⑦')

    def test_copy_distinguishes_real_duplicate_and_protects_linked_rows(self):
        old=row(5);old['_追加ID']='other';old['教室']='PC'
        _,p=self.copy_setup(extra=[old],link=False)
        before=self.snapshot()
        code,first=self.post('lesson_copy_api.php',p)
        self.assertEqual(code,409,first);self.assertTrue(first['replacesLessons'])
        self.assertEqual(before,self.snapshot())
        group=dict(id='existing',key='GROUP:existing',active=True,sources=['ADD:other'])
        self.write('lesson_groups.json',{'existing':group})
        before=self.snapshot()
        code,j=self.post('lesson_copy_api.php',dict(p,resolveCopyConflict=first['copyToken']))
        self.assertEqual(code,409,j);self.assertNotIn('copyToken',j);self.assertEqual(before,self.snapshot())
        self.write('lesson_groups.json',{})
        code,j=self.post('lesson_copy_api.php',dict(p,resolveCopyConflict=first['copyToken']))
        self.assertEqual(code,200,j);self.assertTrue(self.read('edited_lessons.json')['ADD:other']['_deleted'])

    def test_copy_reuses_old_date_without_stealing_moved_lesson_records(self):
        source,p=self.copy_setup()
        old=key(row(5));moved=key(row(8));earlier=key(row(7))
        self.write('lesson_key_aliases.json',{earlier:old,old:moved})
        self.write('lesson_records.json',{moved:{'memo':'移動した授業のカルテ'}})
        self.write('student_attachments.json',[{'key':old,'id':'moved-file'}])
        code,j=self.post('lesson_copy_api.php',p)
        self.assertEqual(code,409,j);self.assertFalse(j['replacesLessons'])
        code,j=self.post('lesson_copy_api.php',dict(p,resolveCopyConflict=j['copyToken']))
        self.assertEqual(code,200,j)
        self.assertEqual(self.read('lesson_key_aliases.json'),{earlier:moved})
        records=self.read('lesson_records.json')
        self.assertEqual(records[moved]['memo'],'移動した授業のカルテ')
        self.assertNotIn('移動した授業のカルテ',records[j['group']['key']]['memo'])
        self.assertEqual(self.read('student_attachments.json')[0]['key'],moved)

    def test_copy_cannot_be_forced_by_teacher_or_without_csrf(self):
        _,p=self.copy_setup()
        old=key(row(5))
        self.write('class_state.json',{old:{'publicNote':'以前の連絡'}})
        _,issue=self.post('lesson_copy_api.php',p)
        p['resolveCopyConflict']=issue['copyToken']
        before=self.snapshot()
        for client,csrf in [(self.teacher,self.teacher_csrf),(self.admin,None)]:
            code,j=self.request('lesson_copy_api.php',p,client,csrf)
            self.assertEqual(code,403,j)
        self.assertEqual(before,self.snapshot())

    def test_create_three_linked_periods_atomically(self):
        code,j=self.create();self.assertEqual(code,200,j)
        self.assertEqual(j['group']['slots'],'⑦⑧⑨');self.assertTrue(j['group']['mealBreak'])
        self.assertEqual([(r['開始'],r['終了']) for r in j['rows']],TIMES[6:9])
        self.assertEqual(len(self.read('added_lessons.json')),3) # payroll still has three real periods
        self.assertEqual(len(self.read('lesson_records.json')),1)
        self.assertEqual(len(self.read('class_state.json')),3)
        self.assertTrue(all(s['publicNote']=='持ち物のテスト' and not s['attendance'] and not s['ready'] for s in self.read('class_state.json').values()))

    def test_same_request_replayed_without_duplicate(self):
        p=self.payload();code,j=self.create(p);self.assertEqual(code,200,j)
        before=self.snapshot();code,k=self.create(p)
        self.assertEqual(code,200,k);self.assertTrue(k['replayed']);self.assertEqual(k['group']['id'],j['group']['id']);self.assertEqual(before,self.snapshot())
        p['mealBreak']=False;code,j=self.create(p);self.assertEqual(code,409,j);self.assertEqual(before,self.snapshot())

    def test_last_slot_conflict_does_not_partially_create(self):
        r=row(8);r['_追加ID']='occupied';self.write('added_lessons.json',[r]);before=self.snapshot()
        code,j=self.create();self.assertEqual(code,409,j);self.assertEqual(before,self.snapshot())

    def test_existing_records_never_overwritten_by_new_group(self):
        self.write('class_state.json',{key(row(8)):{'attendance':{'検証生徒':'出席'}}});before=self.snapshot()
        code,j=self.create();self.assertEqual(code,409,j);self.assertEqual(before,self.snapshot())

    def test_new_linked_5_6_preserves_hidden_records_and_requires_current_confirmation(self):
        p=self.payload(2,4);p['row']['教室']='PC'
        destination=key(row(5))
        prev={'memo':'旧カルテ','homework':'旧宿題'}
        self.write('lesson_records.json',{destination:prev})
        self.write('class_state.json',{destination:{'attendance':{'試験':'出席'}}})
        self.write('student_attachments.json',[{'key':destination,'id':'old-file'}])
        self.write('lesson_move_archive.json',{})
        before=self.snapshot()
        code,issue=self.create(p)
        self.assertEqual(code,409,issue); self.assertTrue(issue['createConflict'])
        self.assertFalse(issue['replacesLessons']); self.assertIn('⑥',issue['error'])
        self.assertEqual(before,self.snapshot())
        self.write('class_state.json',{destination:{'attendance':{'試験':'遅刻'}}})
        before=self.snapshot()
        code,changed=self.create(dict(p,resolveCreateConflict=issue['replacementToken']))
        self.assertEqual(code,409,changed); self.assertNotEqual(changed['replacementToken'],issue['replacementToken'])
        self.assertEqual(before,self.snapshot())
        allowed=dict(p,resolveCreateConflict=changed['replacementToken'])
        code,j=self.create(allowed)
        self.assertEqual(code,200,j);self.assertEqual(j['group']['slots'],'⑤⑥')
        archived_file,archive=next(iter(self.read('lesson_move_archive.json').items()))
        self.assertEqual(archive['records']['class_state.json']['attendance'],{'試験':'遅刻'})
        self.assertEqual(archive['records']['lesson_records.json'],prev)
        self.assertEqual(self.read('student_attachments.json')[0]['key'],archived_file)
        self.assertNotIn('旧カルテ',self.read('lesson_records.json')[j['group']['key']]['memo'])
        before=self.snapshot()
        code,retry=self.create(allowed)
        self.assertEqual(code,200,retry);self.assertTrue(retry['replayed']);self.assertEqual(before,self.snapshot())

    def test_new_linked_does_not_replace_member_of_active_group(self):
        p=self.payload(2,4)
        old=row(5);old['_追加ID']='active'
        self.write('added_lessons.json',[old])
        self.write('lesson_groups.json',{'group':{'active':True,'id':'group','key':'GROUP:group','sources':['ADD:active']}})
        before=self.snapshot();code,j=self.create(p)
        self.assertEqual(code,409,j);self.assertNotIn('replacementToken',j);self.assertEqual(before,self.snapshot())

    def test_empty_orphan_states_do_not_block_two_period_creation(self):
        p=self.payload(2,8);p['row']['教室']='PC';p['row']['備考']=''
        prior={key(row(i)):dict(publicNote='',ready=False,attendance={},updatedAt='old',updatedBy='previous') for i in [8,9]}
        self.write('class_state.json',prior)
        code,j=self.create(p);self.assertEqual(code,200,j)
        self.assertEqual(j['group']['slots'],'⑨⑩')
        g=self.read('lesson_groups.json')[j['group']['id']]
        self.assertNotIn('creationHistory',g)
        self.assertTrue(all(self.read('class_state.json')[k]['updatedAt']!='old' for k in prior))
        before=self.snapshot();code,retry=self.create(p)
        self.assertEqual(code,200,retry);self.assertTrue(retry['replayed']);self.assertEqual(before,self.snapshot())

    def test_empty_record_shell_is_removed_only_during_successful_destination_save(self):
        for copy in [False,True]:
            self.write('lesson_groups.json',{})
            if copy: _,p=self.copy_setup(link=False)
            else: p=self.payload(2,4)
            k=key(row(5)); other=key(row(8))
            shell={'eventKey':k,'author':'検証','memo':' ','homework':'','dueHomework':'','replies':[],
                   'homeworkTaskRefs':{'next':[],'due':[]}}
            self.write('lesson_records.json',{k:shell,other:{}})
            self.write('class_state.json',{k:{'attendance':[],'ready':False,'publicNote':''}})
            self.write('lesson_move_archive.json',{})
            code,j=self.post('lesson_copy_api.php',p) if copy else self.create(p)
            self.assertEqual(code,200,j)
            self.assertNotIn(k,self.read('lesson_records.json'));self.assertIn(other,self.read('lesson_records.json'))
            self.assertEqual(self.read('lesson_move_archive.json'),{})
            self.assertNotEqual(self.read('class_state.json')[k],{'attendance':[],'ready':False,'publicNote':''})

    def test_empty_cleanup_keeps_progress_replies_and_unknown_fields(self):
        k=key(row(5))
        for value in [{'memo':'カルテ'}, {'homework':'宿題'}, {'replies':[{'text':'返信'}]},
                      {'homeworkChecks':{'item':{'checked':False}}}, {'unknown':[]}, {'memo':None},
                      {'homeworkTaskRefs':{'next':[{'id':'item'}]}}]:
            with self.subTest(value=value):
                _,p=self.copy_setup(link=True)
                self.write('lesson_records.json',{k:value});before=self.snapshot()
                code,j=self.post('lesson_copy_api.php',p)
                self.assertEqual(code,409,j);self.assertTrue(j['copyConflict'])
                self.assertEqual(before,self.snapshot())

    def test_orphan_state_with_any_real_or_unknown_content_still_blocks(self):
        for state in [{'publicNote':'keep'}, {'ready':True}, {'attendance':{'fixture':'present'}},
                      {'customField':''}, {'ready':0}, {'attendance':'bad'}, {'publicNote':[]}]:
            with self.subTest(state=state):
                self.write('class_state.json',{key(row(8)):state});before=self.snapshot()
                code,j=self.create();self.assertEqual(code,409,j);self.assertEqual(before,self.snapshot())

    def test_empty_orphan_state_keeps_other_history_guards(self):
        k=key(row(8))
        for name,value in [('lesson_records.json',{k:{'memo':'old'}}),
                           ('lesson_fixed.json',{k:{'fixed':False}}),
                           ('room_overrides.json',{k:{'room':'PC'}}),
                           ('student_attachments.json',[{'id':'fixture','key':k}]),
                           ('lesson_key_aliases.json',{k:'old-destination'})]:
            with self.subTest(name=name):
                self.write('class_state.json',{k:{'publicNote':''}})
                self.write(name,value);before=self.snapshot()
                code,j=self.create();self.assertEqual(code,409,j);self.assertEqual(before,self.snapshot())
                self.write(name,[] if name=='student_attachments.json' else {})

    def test_empty_orphan_state_is_not_written_before_ng_confirmation(self):
        self.write('class_state.json',{key(row(6)):{'publicNote':''}})
        self.write('teacher_ng.json',[dict(teacher='検証講師',date='2026-09-25',slots=['⑧'])])
        before=self.snapshot();code,j=self.create()
        self.assertEqual(code,409,j);self.assertTrue(j['ngConflict']);self.assertEqual(before,self.snapshot())
        p=self.payload();p['overrideNg']=True;code,j=self.create(p);self.assertEqual(code,200,j)
        self.assertNotIn('creationHistory',self.read('lesson_groups.json')[j['group']['id']])

    def test_empty_orphan_state_does_not_bypass_later_occupied_period(self):
        self.write('class_state.json',{key(row(6)):{'publicNote':''}})
        r=row(8);r['_追加ID']='occupied';self.write('added_lessons.json',[r]);before=self.snapshot()
        code,j=self.create();self.assertEqual(code,409,j);self.assertEqual(before,self.snapshot())

    def test_invalid_period_count_dates_and_times_leave_data_unchanged(self):
        for edit in [dict(count=12),dict(count=1),dict(count='3'),dict(row={**row(),'日付':'2026-02-31'}),dict(row={**row(),'時間番号':'⑪'}),dict(row={**row(),'開始':'20:00'})]:
            with self.subTest(edit=edit):
                p=self.payload();p.update(edit);before=self.snapshot();code,j=self.create(p);self.assertEqual(code,400,j);self.assertEqual(before,self.snapshot())

    def test_room_and_ng_conflicts_require_confirmation(self):
        r=row(7);r['クラス']='別の検証クラス';r['_追加ID']='occupied';self.write('added_lessons.json',[r])
        p=self.payload();before=self.snapshot();code,j=self.create(p);self.assertEqual(code,409,j);self.assertTrue(j['roomConflict']);self.assertEqual(before,self.snapshot())
        self.write('teacher_ng.json',[dict(teacher='検証講師',date='2026-09-25',slots=['⑧'])]);p['overrideRoom']=True
        before=self.snapshot();code,j=self.create(p);self.assertEqual(code,409,j);self.assertTrue(j['ngConflict']);self.assertEqual(before,self.snapshot())
        p['overrideNg']=True;code,j=self.create(p);self.assertEqual(code,200,j)

    def test_pc_room_sharing_remains_allowed(self):
        r=row(7);r['クラス']='別の検証クラス';r['教室']='PC';r['_追加ID']='occupied';self.write('added_lessons.json',[r])
        p=self.payload();p['row']['教室']='PC';code,j=self.create(p);self.assertEqual(code,200,j)

    def test_end_of_day_two_periods(self):
        code,j=self.create(self.payload(2,9));self.assertEqual(code,200,j);self.assertEqual(j['group']['slots'],'⑩⑪')

    def test_admin_auth_and_csrf_required(self):
        for endpoint,payload in [('lesson_create_group_api.php',self.payload()),('lesson_group_lengthen_api.php',{'id':'a'*24}),('lesson_group_shorten_api.php',{'id':'a'*24}),('lesson_resize_api.php',{'sourceKey':'ADD:fixture','edge':'start','time':'18:35','expectedStart':'18:30','expectedEnd':'19:10'})]:
            before=self.snapshot()
            self.assertEqual(self.request(endpoint,payload,self.client())[0],401)
            self.assertEqual(self.request(endpoint,payload,self.teacher,self.teacher_csrf)[0],403)
            self.assertEqual(self.request(endpoint,payload)[0],403)
            self.assertEqual(before,self.snapshot())

    def test_deleted_period_with_note_can_be_extended_without_losing_state(self):
        g,rows=self.prepare_group();state={key(rows[2]):{'publicNote':'消さない連絡','ready':False}}
        self.write('class_state.json',state);before=self.snapshot();code,p=self.plan(g)
        self.assertEqual(code,200,p);self.assertEqual(p['mode'],'recover');self.assertEqual(before,self.snapshot())
        code,j=self.lengthen(g,p);self.assertEqual(code,200,j);self.assertEqual(j['group']['slots'],'⑤⑥⑦');self.assertTrue(j['group']['mealBreak'])
        self.assertEqual(self.read('class_state.json'),state);self.assertEqual(self.read('edited_lessons.json')[rows[2]['_sourceKey']]['_deleted'],True)

    def test_recovery_preserves_rich_records_fixed_and_attachments(self):
        g,rows=self.prepare_group();k=key(rows[2]);records=self.read('lesson_records.json')
        records[k]={'memo':'以前のカルテ','homework':'以前の宿題','replies':[{'text':'以前の返信'}]};self.write('lesson_records.json',records)
        state={k:{'attendance':{'検証生徒':'出席'},'ready':True,'publicNote':'以前の連絡'}};self.write('class_state.json',state)
        self.write('lesson_fixed.json',{k:{'fixed':True}});files=[dict(id='fixture',key=k)];self.write('student_attachments.json',files)
        code,p=self.plan(g);self.assertEqual(code,200,p);before=self.snapshot();code,j=self.lengthen(g,p);self.assertEqual(code,409,j);self.assertTrue(j['fixedConflict']);self.assertEqual(before,self.snapshot())
        data=dict(id=g['id'],version=p['version'],requestId=secrets.token_hex(16),mealBreak=False,overrideFixed=True)
        code,j=self.post('lesson_group_lengthen_api.php',data);self.assertEqual(code,200,j)
        self.assertEqual(self.read('class_state.json'),state);self.assertEqual(self.read('student_attachments.json'),files)
        self.assertEqual(self.read('lesson_records.json')[k],records[k]);self.assertEqual(self.read('lesson_fixed.json'),{k:{'fixed':True}})
        self.assertIn('以前のカルテ',self.read('lesson_records.json')[g['key']]['memo'])
        before=self.snapshot();code,j=self.post('lesson_group_lengthen_api.php',data);self.assertEqual(code,200,j);self.assertTrue(j['replayed']);self.assertEqual(before,self.snapshot())

    def test_stale_recovery_preview_stops_before_any_write(self):
        g,rows=self.prepare_group();code,p=self.plan(g);self.assertEqual(code,200,p)
        self.write('class_state.json',{key(rows[2]):{'publicNote':'別の保存'}});before=self.snapshot();code,j=self.lengthen(g,p)
        self.assertEqual(code,409,j);self.assertEqual(before,self.snapshot())

    def test_moved_history_alias_is_still_rejected(self):
        g,rows=self.prepare_group();self.write('lesson_key_aliases.json',{key(rows[2]):key(rows[0])});before=self.snapshot()
        code,j=self.plan(g);self.assertEqual(code,409,j);self.assertEqual(before,self.snapshot())

    def test_existing_next_period_is_joined_not_duplicated(self):
        g,rows=self.prepare_group(deleted=False);code,p=self.plan(g);self.assertEqual(code,200,p);self.assertEqual(p['mode'],'join')
        code,j=self.lengthen(g,p);self.assertEqual(code,200,j);self.assertEqual(len(self.read('added_lessons.json')),3)

    def test_empty_next_period_is_created(self):
        g,rows=self.prepare_group(with_next=False);code,p=self.plan(g);self.assertEqual(code,200,p);self.assertEqual(p['mode'],'create')
        code,j=self.lengthen(g,p);self.assertEqual(code,200,j);self.assertEqual(len(self.read('added_lessons.json')),3)

    def test_group_detail_returns_next_lesson_with_same_name_across_teachers_without_writes(self):
        g,rows=self.prepare_group(with_next=False,deleted=False)
        other=row(6);other.update({'日付':'2026-09-26','担当講師':'別講師','_追加ID':'other','_sourceKey':'ADD:other'})
        future=row(6);future.update({'日付':'2026-10-02','_追加ID':'future','_sourceKey':'ADD:future'})
        self.write('added_lessons.json',rows+[other,future]);before=self.snapshot()
        code,j=self.request('lesson_group_api.php?action=detail&id='+g['id'])
        self.assertEqual(code,200,j);self.assertEqual(j['nextLesson'],{'date':'2026-09-26','slot':'⑦','start':'18:30','end':'19:10'})
        self.assertEqual(before,self.snapshot())

    def test_linked_attendance_minutes_update_and_clear(self):
        group,rows=self.prepare_group(with_next=False,deleted=False)
        name='検証生徒'
        path='lesson_group_api.php'
        def save(attendance,minutes):
            version=self.request(path+'?action=detail&id='+group['id'])[1]['version']
            return self.post(path,dict(action='save',id=group['id'],version=version,
                memo='メモ',homework='宿題',attendance=attendance,attendanceMinutes=minutes))
        self.assertEqual(save({name:'遅刻'},{name:9})[0],200)
        self.assertEqual(save({name:'遅刻'},{name:13})[0],200)
        states=self.read('class_state.json')
        self.assertEqual([states[key(r)]['attendanceMinutes'][name] for r in rows],[13,13])
        before=self.snapshot()
        self.assertEqual(save({name:'早退'},{name:-1})[0],400)
        self.assertEqual(self.snapshot(),before)
        self.assertEqual(save({name:'出席'},{})[0],200)
        self.assertTrue(all('attendanceMinutes' not in self.read('class_state.json')[key(r)] for r in rows))

    def test_group_detail_saves_extra_invitation_to_every_linked_period(self):
        g,rows=self.prepare_group(with_next=False,deleted=False)
        self.write('schedule_data.json', {'schedule':[], 'students':[
            {'生徒名':'通常生徒','クラス':'検証クラス'},
            {'生徒名':'追加生徒','クラス':'別クラス'}
        ]})
        code,detail=self.request('lesson_group_api.php?action=detail&id='+g['id']);self.assertEqual(code,200,detail)
        self.assertEqual(detail['students'],['通常生徒']);self.assertIn('追加生徒',detail['availableStudents'])
        payload={'action':'save','id':g['id'],'version':detail['version'],'memo':'共通カルテ','homework':'共通宿題','attendance':{},'invitedStudents':['追加生徒']}
        code,saved=self.post('lesson_group_api.php',payload);self.assertEqual(code,200,saved)
        states=self.read('class_state.json')
        self.assertEqual([states[key(r)]['invitedStudents'] for r in rows], [['追加生徒'],['追加生徒']])
        code,detail=self.request('lesson_group_api.php?action=detail&id='+g['id']);self.assertEqual(code,200,detail)
        self.assertEqual(detail['invitedStudents'],['追加生徒']);self.assertEqual(detail['students'],['追加生徒','通常生徒'])

    def test_previous_homework_check_is_saved_immediately_and_only_unfinished_carries(self):
        g,rows=self.prepare_group(with_next=False,deleted=False)
        old=row(6);old.update({'日付':'2026-09-11','_追加ID':'old','_sourceKey':'ADD:old'})
        previous=row(6);previous.update({'日付':'2026-09-18','_追加ID':'previous','_sourceKey':'ADD:previous'})
        future=row(6);future.update({'日付':'2026-10-02','_追加ID':'future','_sourceKey':'ADD:future'})
        self.write('added_lessons.json',[old,previous]+rows+[future])
        records=self.read('lesson_records.json');records[key(old)]={'eventKey':key(old),'date':'2026-09-11','homework':'古い完了扱いの宿題'};records[key(previous)]={'eventKey':key(previous),'date':'2026-09-18','homework':'問題1\n問題2'};self.write('lesson_records.json',records)
        code,j=self.request('lesson_record_api.php?action=previous_homework&scope=personal&key='+urllib.parse.quote(g['key']))
        self.assertEqual(code,200,j);self.assertEqual([x['text'] for x in j['items']],['問題1','問題2']);task=j['items'][0]['id']
        code,saved=self.post('lesson_record_api.php',{'action':'homework_check','eventKey':g['key'],'taskId':task,'checked':True})
        self.assertEqual(code,200,saved);self.assertTrue(next(x for x in saved['previousHomework']['items'] if x['id']==task)['checked'])
        code,next_view=self.request('lesson_record_api.php?action=previous_homework&scope=personal&key='+urllib.parse.quote(key(future)))
        self.assertEqual(code,200,next_view);self.assertNotIn('問題1',[x['text'] for x in next_view['items']]);self.assertIn('問題2',[x['text'] for x in next_view['items']]);self.assertNotIn('古い完了扱いの宿題',[x['text'] for x in next_view['items']])
        code,_=self.post('lesson_record_api.php',{'action':'homework_check','eventKey':g['key'],'taskId':task,'checked':False});self.assertEqual(code,200)
        code,next_view=self.request('lesson_record_api.php?action=previous_homework&scope=personal&key='+urllib.parse.quote(key(future)))
        self.assertEqual(code,200,next_view);self.assertIn('問題1',[x['text'] for x in next_view['items']])

    def test_linked_previous_homework_is_shown_once_and_keeps_legacy_checks(self):
        current,current_rows=self.prepare_group(with_next=False,deleted=False)
        previous_rows=[]
        for slot in [4,5]:
            item=row(slot);item.update({'日付':'2026-09-18','_追加ID':'previous-'+str(slot),'_sourceKey':'ADD:previous-'+str(slot)});previous_rows.append(item)
        previous={'id':'b'*24,'key':'GROUP:'+'b'*24,'sources':[r['_sourceKey'] for r in previous_rows],'snapshot':previous_rows,'active':True,'mealBreak':False}
        self.write('added_lessons.json',previous_rows+current_rows)
        self.write('lesson_groups.json',{previous['id']:previous,current['id']:current})
        texts=['関数103','98-102直し']
        legacy_id='hw_'+hashlib.sha256((key(previous_rows[1])+'\0'+'0'+'\0'+texts[0]).encode()).hexdigest()[:24]
        records={previous['key']:{'eventKey':previous['key'],'date':'2026-09-18','homework':'\n'.join(texts)},current['key']:{'eventKey':current['key'],'date':'2026-09-25','homework':'','homeworkChecks':{legacy_id:{'checked':True}}}}
        self.write('lesson_records.json',records)
        code,result=self.request('lesson_record_api.php?action=previous_homework&scope=personal&key='+urllib.parse.quote(current['key']))
        self.assertEqual(code,200,result);self.assertEqual([item['text'] for item in result['items']],texts)
        self.assertEqual(len(result['items']),2);self.assertTrue(result['items'][0]['checked'])
        canonical_id=result['items'][0]['id']
        code,saved=self.post('lesson_record_api.php',{'action':'homework_check','eventKey':current['key'],'taskId':canonical_id,'checked':False})
        self.assertEqual(code,200,saved);self.assertFalse(next(item for item in saved['previousHomework']['items'] if item['id']==canonical_id)['checked'])

    def test_unknown_homework_task_cannot_change_records(self):
        g,_=self.prepare_group(with_next=False,deleted=False);before=self.snapshot()
        code,j=self.post('lesson_record_api.php',{'action':'homework_check','eventKey':g['key'],'taskId':'hw_'+'a'*24,'checked':True})
        self.assertEqual(code,409,j);self.assertEqual(before,self.snapshot())

    def test_incompatible_historical_room_is_not_silently_changed(self):
        g,rows=self.prepare_group();self.write('room_overrides.json',{key(row()):{'room':'黄'}});before=self.snapshot()
        code,j=self.plan(g);self.assertEqual(code,409,j);self.assertEqual(before,self.snapshot())

    def test_group_can_be_shortened_from_either_edge_without_deleting_periods(self):
        for source_index,expected in [(0,'⑥⑦'),(2,'⑤⑥')]:
            with self.subTest(source_index=source_index):
                g,rows=self.prepare_group(deleted=False);g['sources']=[r['_sourceKey'] for r in rows];g['snapshot']=rows
                self.write('lesson_groups.json',{g['id']:g});records=self.read('lesson_records.json');records[g['key']]['slot']='⑤⑥⑦';self.write('lesson_records.json',records)
                code,plan=self.request('lesson_group_shorten_api.php?id='+g['id']);self.assertEqual(code,200,plan);self.assertEqual(len(plan['choices']),2)
                before_rows=self.read('added_lessons.json');request_id=secrets.token_hex(16)
                payload=dict(id=g['id'],version=plan['version'],source=rows[source_index]['_sourceKey'],requestId=request_id)
                code,result=self.post('lesson_group_shorten_api.php',payload);self.assertEqual(code,200,result);self.assertEqual(result['group']['slots'],expected)
                self.assertEqual(self.read('added_lessons.json'),before_rows);self.assertEqual(self.read('lesson_records.json')[g['key']]['slot'],expected)
                after=self.snapshot();code,replay=self.post('lesson_group_shorten_api.php',payload);self.assertEqual(code,200,replay);self.assertTrue(replay['replayed']);self.assertEqual(after,self.snapshot())

    def test_existing_adjacent_period_can_be_added_to_linked_group(self):
        g,rows=self.prepare_group(deleted=False);before_rows=self.read('added_lessons.json')
        code,plan=self.request('lesson_group_extend_api.php?id='+g['id']);self.assertEqual(code,200,plan)
        self.assertEqual([c['row']['時間番号'] for c in plan['candidates']],['⑦'])
        payload=dict(id=g['id'],version=plan['version'],sources=[rows[2]['_sourceKey']],requestId=secrets.token_hex(16))
        code,result=self.post('lesson_group_extend_api.php',payload);self.assertEqual(code,200,result)
        self.assertEqual(result['group']['slots'],'⑤⑥⑦');self.assertEqual(len(result['group']['sources']),3)
        self.assertEqual(self.read('added_lessons.json'),before_rows);self.assertEqual(self.read('lesson_records.json')[g['key']]['slot'],'⑤⑥⑦')

    def test_unlink_keeps_each_period_and_record(self):
        g,rows=self.prepare_group(deleted=False);code,detail=self.request('lesson_group_api.php?action=detail&id='+g['id']);self.assertEqual(code,200,detail)
        before_rows=self.read('added_lessons.json');before_records=self.read('lesson_records.json');before_states=self.read('class_state.json')
        code,result=self.post('lesson_group_api.php',dict(action='unlink',id=g['id'],version=detail['version']));self.assertEqual(code,200,result)
        saved=self.read('lesson_groups.json')[g['id']];self.assertFalse(saved['active']);self.assertEqual(saved['snapshot'],rows[:2])
        self.assertEqual(self.read('added_lessons.json'),before_rows);self.assertEqual(self.read('lesson_records.json')[g['key']],before_records[g['key']]);self.assertEqual(self.read('class_state.json'),before_states)
        for r in rows[:2]: self.assertEqual(self.read('lesson_records.json')[key(r)]['homework'],before_records[g['key']]['homework'])

    def test_shorten_rejects_middle_stale_and_two_period_groups_without_writes(self):
        g,rows=self.prepare_group(deleted=False);g['sources']=[r['_sourceKey'] for r in rows];g['snapshot']=rows;self.write('lesson_groups.json',{g['id']:g})
        code,plan=self.request('lesson_group_shorten_api.php?id='+g['id']);self.assertEqual(code,200,plan);before=self.snapshot()
        code,_=self.post('lesson_group_shorten_api.php',dict(id=g['id'],version=plan['version'],source=rows[1]['_sourceKey'],requestId=secrets.token_hex(16)));self.assertEqual(code,400);self.assertEqual(before,self.snapshot())
        code,_=self.post('lesson_group_shorten_api.php',dict(id=g['id'],version='0'*64,source=rows[2]['_sourceKey'],requestId=secrets.token_hex(16)));self.assertEqual(code,409);self.assertEqual(before,self.snapshot())
        g['sources']=g['sources'][:2];g['snapshot']=rows[:2];self.write('lesson_groups.json',{g['id']:g});before=self.snapshot();self.assertEqual(self.request('lesson_group_shorten_api.php?id='+g['id'])[0],409);self.assertEqual(before,self.snapshot())

    def test_single_lesson_start_and_end_can_be_resized_without_changing_period(self):
        item=row(6);item['_追加ID']='resize-single';self.write('added_lessons.json',[item])
        source='ADD:resize-single'
        code,j=self.post('lesson_resize_api.php',dict(sourceKey=source,edge='start',time='18:35',expectedStart='18:30',expectedEnd='19:10'))
        self.assertEqual(code,200,j);self.assertFalse(j['grouped'])
        saved=self.read('edited_lessons.json')[source];self.assertEqual(saved['開始'],'18:35');self.assertEqual(saved['終了'],'19:10');self.assertEqual(saved['時間番号'],'⑦')
        code,j=self.post('lesson_resize_api.php',dict(sourceKey=source,edge='end',time='19:05',expectedStart='18:35',expectedEnd='19:10'))
        self.assertEqual(code,200,j);saved=self.read('edited_lessons.json')[source];self.assertEqual((saved['開始'],saved['終了']),('18:35','19:05'))
        code,j=self.post('lesson_resize_api.php',dict(sourceKey=source,edge='end',time='20:00',expectedStart='18:35',expectedEnd='19:05'))
        self.assertEqual(code,200,j);saved=self.read('edited_lessons.json')[source];self.assertEqual(saved['終了'],'20:00');self.assertEqual(saved['時間番号'],'⑦')

    def test_linked_lesson_resizes_only_outer_edges_and_keeps_members(self):
        g,rows=self.prepare_group(deleted=False);before_rows=self.read('added_lessons.json')
        self.write('homework_explanation_checks.php',{'hwc_'+'a'*24:{'checked':True,'scope':'explanation'}});self.write('student_homework_checks.php',{'synthetic':{'task':{'checked':True}}})
        protected={name:(self.root/'data'/name).read_bytes() for name in ['lesson_records.json','homework_explanation_checks.php','student_homework_checks.php']}
        code,j=self.post('lesson_resize_api.php',dict(sourceKey=rows[0]['_sourceKey'],edge='start',time='16:55',expectedStart='16:50',expectedEnd='18:20'))
        self.assertEqual(code,200,j);self.assertTrue(j['grouped']);self.assertEqual(j['group']['slots'],'⑤⑥')
        edits=self.read('edited_lessons.json');self.assertEqual(edits[rows[0]['_sourceKey']]['開始'],'16:55');self.assertNotIn(rows[1]['_sourceKey'],edits)
        code,j=self.post('lesson_resize_api.php',dict(sourceKey=rows[0]['_sourceKey'],edge='end',time='18:15',expectedStart='16:55',expectedEnd='18:20'))
        self.assertEqual(code,200,j);edits=self.read('edited_lessons.json');self.assertEqual(edits[rows[1]['_sourceKey']]['終了'],'18:15')
        self.assertEqual(self.read('added_lessons.json'),before_rows);saved_group=self.read('lesson_groups.json')[g['id']]
        self.assertEqual(saved_group['sources'],g['sources']);self.assertEqual((saved_group['snapshot'][0]['開始'],saved_group['snapshot'][1]['終了']),('16:55','18:15'))
        extension=dict(sourceKey=rows[0]['_sourceKey'],edge='end',time='19:10',expectedStart='16:55',expectedEnd='18:15')
        before=self.snapshot();code,j=self.post('lesson_resize_api.php',extension);self.assertEqual(code,409,j);self.assertTrue(j['placementConflict']);self.assertEqual(before,self.snapshot())
        extension['replacePlacement']=j['replacementToken'];code,j=self.post('lesson_resize_api.php',extension)
        self.assertEqual(code,200,j);self.assertEqual(self.read('edited_lessons.json')[rows[1]['_sourceKey']]['終了'],'19:10');self.assertEqual(j['group']['slots'],'⑤⑥')

        for name,original in protected.items():self.assertEqual((self.root/'data'/name).read_bytes(),original,name)

    def test_resize_rejects_stale_invalid_and_fixed_changes_without_writes(self):
        item=row(6);item['_追加ID']='resize-protected';self.write('added_lessons.json',[item]);source='ADD:resize-protected'
        before=self.snapshot();code,_=self.post('lesson_resize_api.php',dict(sourceKey=source,edge='start',time='18:35',expectedStart='18:25',expectedEnd='19:10'));self.assertEqual(code,409);self.assertEqual(before,self.snapshot())
        code,_=self.post('lesson_resize_api.php',dict(sourceKey=source,edge='end',time='19:11',expectedStart='18:30',expectedEnd='19:10'));self.assertEqual(code,400);self.assertEqual(before,self.snapshot())
        self.write('lesson_fixed.json',{key(item):{'fixed':True}});before=self.snapshot();code,j=self.post('lesson_resize_api.php',dict(sourceKey=source,edge='end',time='19:05',expectedStart='18:30',expectedEnd='19:10'));self.assertEqual(code,409);self.assertTrue(j['fixedConflict']);self.assertEqual(before,self.snapshot())
        code,j=self.post('lesson_resize_api.php',dict(sourceKey=source,edge='end',time='19:05',expectedStart='18:30',expectedEnd='19:10',overrideFixed=True));self.assertEqual(code,200,j)

    def test_right_edge_shortens_three_linked_periods_to_two(self):
        rows=[]
        for slot in [3,4,5]:
            r=dict(row(slot),日付='2027-01-04',教室='黄',_追加ID='resize-'+str(slot),_sourceKey='ADD:resize-'+str(slot));rows.append(r)
        g={'id':'b'*24,'key':'GROUP:'+'b'*24,'sources':[r['_sourceKey'] for r in rows],'snapshot':rows,'active':True,'mealBreak':False}
        self.write('added_lessons.json',rows);self.write('lesson_groups.json',{g['id']:g})
        original={'slot':'④⑤⑥','memo':'合成カルテ','homework':'合成宿題','sourceRecords':{key(rows[2]):{'memo':'個別記録'}}}
        self.write('lesson_records.json',{g['key']:original,key(rows[2]):{'memo':'個別記録'}})
        self.write('class_state.json',{key(rows[2]):{'attendance':{'合成生徒':'出席'}}})
        self.write('lesson_fixed.json',{key(rows[2]):{'fixed':True}})
        payload=dict(sourceKey=rows[0]['_sourceKey'],edge='end',time='17:30',expectedStart='16:00',expectedEnd='18:20',expectedSlots=['④','⑤','⑥'],removeSlots=['⑥'])
        before=self.snapshot()
        code,j=self.post('lesson_resize_api.php',dict(payload,removeSlots=[]));self.assertEqual(code,409,j);self.assertEqual(before,self.snapshot())
        code,j=self.post('lesson_resize_api.php',payload);self.assertEqual(code,409,j);self.assertTrue(j['fixedConflict']);self.assertEqual(before,self.snapshot())
        code,j=self.post('lesson_resize_api.php',dict(payload,overrideFixed=True));self.assertEqual(code,200,j)
        self.assertEqual((j['group']['slots'],j['start'],j['end']),('④⑤','16:00','17:30'))
        self.assertEqual(self.read('lesson_groups.json')[g['id']]['sources'],g['sources'][:2])
        self.assertTrue(self.read('edited_lessons.json')[rows[2]['_sourceKey']]['_deleted'])
        self.assertEqual(self.read('added_lessons.json'),rows)
        records=self.read('lesson_records.json');self.assertEqual(records[g['key']],dict(original,slot='④⑤'));self.assertEqual(records[key(rows[2])],{'memo':'個別記録'})
        for name,digest in before.items():
            if name not in ['edited_lessons.json','lesson_groups.json','lesson_records.json']:self.assertEqual(self.snapshot()[name],digest,name)
        after=self.snapshot();code,j=self.post('lesson_resize_api.php',dict(payload,overrideFixed=True));self.assertEqual(code,200,j);self.assertTrue(j['replayed']);self.assertEqual(after,self.snapshot())


    def test_single_add_retry_is_idempotent_and_can_be_read_confirmed(self):
        request_id=secrets.token_hex(16);payload=dict(action='add',row=row(),requestId=request_id)
        code,first=self.post('lesson_add_api.php',payload);self.assertEqual(code,200,first)
        code,again=self.post('lesson_add_api.php',payload);self.assertEqual(code,200,again)
        self.assertTrue(again['replayed']);self.assertEqual(first['row']['_追加ID'],again['row']['_追加ID'])
        self.assertEqual(len(self.read('added_lessons.json')),1)
        before=self.snapshot();code,status=self.request('lesson_add_api.php?requestId='+request_id)
        self.assertEqual(code,200,status);self.assertTrue(status['noteSynced']);self.assertEqual(before,self.snapshot())
        self.assertEqual(status['sourceKey'],'ADD:'+first['row']['_追加ID'])

    def test_single_add_receipt_rejects_changed_input(self):
        payload=dict(action='add',row=row(),requestId=secrets.token_hex(16));self.post('lesson_add_api.php',payload)
        before=self.snapshot();payload['row']['備考']='different';code,j=self.post('lesson_add_api.php',payload)
        self.assertEqual(code,409,j);self.assertEqual(before,self.snapshot())

    def test_single_add_receipt_does_not_recreate_deleted_lesson(self):
        payload=dict(action='add',row=row(),requestId=secrets.token_hex(16));_,first=self.post('lesson_add_api.php',payload)
        source='ADD:'+first['row']['_追加ID'];self.post('lesson_add_api.php',dict(action='delete',sourceKey=source))
        before=self.snapshot();code,j=self.post('lesson_add_api.php',payload);self.assertEqual(code,409,j);self.assertEqual(before,self.snapshot())

    def test_single_add_read_confirmation_is_scoped_to_actor(self):
        payload=dict(action='add',row=row(),requestId=secrets.token_hex(16));self.post('lesson_add_api.php',payload)
        code,j=self.request('lesson_add_api.php?requestId='+payload['requestId'],client=self.teacher)
        self.assertEqual(code,200,j);self.assertIsNone(j['row'])

if __name__=='__main__':unittest.main()
