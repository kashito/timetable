"""Park and restore fictional timetable rows through the real PHP APIs."""
import secrets
import shutil
import urllib.parse
import unittest
import test_lesson_creation as f


class LessonTransferTests(unittest.TestCase):
    setUpClass = classmethod(f.LessonCreationTests.setUpClass.__func__)
    tearDownClass = classmethod(f.LessonCreationTests.tearDownClass.__func__)
    write = classmethod(f.LessonCreationTests.write.__func__)
    request = classmethod(f.LessonCreationTests.request.__func__)
    login = classmethod(f.LessonCreationTests.login.__func__)
    client = classmethod(f.LessonCreationTests.client.__func__)
    post = f.LessonCreationTests.post
    read = f.LessonCreationTests.read
    snapshot = f.LessonCreationTests.snapshot
    setUp = f.LessonCreationTests.setUp
    tearDown = f.LessonCreationTests.tearDown
    group_api = 'lesson_group_move_api.php'
    api = 'lesson_transfer_api.php'

    def setup_files(self):
        for name in [self.api, 'lesson_transfer.php', 'data_api.php', self.group_api]:
            shutil.copyfile(f.ROOT/name, self.root/name)

    def park(self, row, source=None, **extra):
        return self.post(self.api, dict(action='park', sourceKey=source or row['_sourceKey'],
                                        sourceDate=row['日付'], sourceSlot=row['時間番号'], **extra))

    def schedule(self):
        code, data = self.request('data_api.php', client=self.client())
        self.assertEqual(code, 200, data)
        return data['schedule']

    def entries(self):
        code, data = self.request(self.api)
        self.assertEqual(code, 200, data)
        return data['entries']

    def seed_single(self, imported=False):
        self.setup_files()
        row = dict(f.row(7), 開始='19:25', 終了='20:05', 給与区分='中学生')
        if imported:
            self.write('schedule_data.json', {'schedule':[row], 'students':[]})
            source = 'XLSX:0|'+row['日付'].replace('-','/')+'|'+row['時間番号']+'|'+row['クラス']+'|'+row['担当講師']
        else:
            row['_追加ID']='fixture-one'
            self.write('added_lessons.json', [row])
            source='ADD:fixture-one'
        self.write('lesson_records.json', {f.key(row):{'memo':'検証カルテ','homework':'検証宿題'}})
        self.write('class_state.json', {f.key(row):{'attendance':{'検証生徒':'出席'},'publicNote':row['備考']}})
        self.write('student_attachments.json', [{'id':'demo','key':f.key(row)}])
        return dict(row,_sourceKey=source)

    def restore_input(self, row, **changes):
        return dict(action='restoreTransfer',sourceKey=row['_sourceKey'],transferId=self.entries()[0]['id'],
                    date='2026-09-26',slot='⑨',room='黄',**changes)

    def test_single_round_trip_preserves_identity_and_records(self):
        row=self.seed_single()
        before=self.snapshot()
        code,data=self.park(row);self.assertEqual(code,200,data)
        self.assertEqual(set(k for k,v in self.snapshot().items() if before.get(k)!=v),{'edited_lessons.json'})
        self.assertEqual(self.schedule(),[])
        entries=self.entries();self.assertEqual(len(entries),1)
        self.assertNotIn('備考',entries[0])
        self.assertNotIn('_transfer',self.request('lesson_add_api.php')[1]['edits'][row['_sourceKey']])
        self.assertEqual(self.park(row)[0],200);self.assertEqual(self.entries(),entries)
        payload=self.restore_input(row);code,data=self.post('lesson_add_api.php',payload);self.assertEqual(code,200,data)
        self.assertEqual(self.entries(),[])
        [placed]=self.schedule();self.assertEqual(placed['_sourceKey'],row['_sourceKey'])
        self.assertEqual((placed['日付'],placed['時間番号'],placed['教室'],placed['開始'],placed['終了'],placed['給与区分']),
                         ('2026-09-26','⑨','黄','20:15','20:55','中学生'))
        new_key=f.key(placed)
        self.assertEqual(self.read('lesson_records.json')[new_key]['homework'],'検証宿題')
        self.assertEqual(self.read('class_state.json')[new_key]['attendance'],{'検証生徒':'出席'})
        self.assertEqual(self.read('student_attachments.json')[0]['key'],new_key)
        self.assertEqual(self.read('lesson_key_aliases.json')[f.key(row)],new_key)
        self.assertEqual(self.post('lesson_add_api.php',payload)[0],409)
        self.assertEqual(len(self.schedule()),1)

    def test_xlsx_same_slot_restore_and_protection(self):
        row=self.seed_single(imported=True)
        bad=dict(action='park',sourceKey=row['_sourceKey'],sourceDate=row['日付'],sourceSlot=row['時間番号'])
        self.assertEqual(self.request(self.api,bad,self.client())[0],401)
        self.assertEqual(self.request(self.api,bad,self.teacher,self.teacher_csrf)[0],403)
        self.assertEqual(self.request(self.api,bad,self.admin)[0],403)
        self.assertEqual(self.request(self.api,client=self.client())[0],401)
        self.assertEqual(self.request(self.api,client=self.teacher)[0],403)
        self.write('lesson_fixed.json',{f.key(row):{'fixed':True}})
        code,data=self.park(row);self.assertEqual(code,409,data);self.assertTrue(data['fixedConflict'])
        self.assertEqual(self.park(row,overrideFixed=True)[0],200)
        before=self.snapshot()
        self.assertEqual(self.post('lesson_add_api.php',{'action':'delete','sourceKey':row['_sourceKey']})[0],409)
        duplicate={**row,'教室':'黄'};duplicate.pop('_sourceKey')
        self.assertEqual(self.post('lesson_add_api.php',{'action':'add','row':duplicate})[0],409)
        self.assertEqual(self.post('data_api.php',{'schedule':[f.row(0)],'students':[]})[0],409)
        self.assertEqual(before,self.snapshot())
        payload={**self.restore_input(row),'date':row['日付'],'slot':row['時間番号'],'room':row['教室']}
        code,data=self.post('lesson_add_api.php',payload);self.assertEqual(code,200,data)
        self.assertEqual(self.entries(),[]);self.assertEqual(self.schedule()[0]['開始'],row['開始'])
        self.assertTrue(self.read('lesson_fixed.json')[f.key(row)]['fixed'])

    def test_destination_conflicts_keep_entry_and_do_not_delete_other_schedule(self):
        row=self.seed_single()
        other=dict(f.row(8), 日付='2026-09-26',教室='黄',クラス='別クラス',_追加ID='fixture-other')
        self.write('added_lessons.json',[{k:v for k,v in row.items() if k!='_sourceKey'},other])
        self.assertEqual(self.park(row)[0],200)
        payload=self.restore_input(row);before=self.snapshot()
        code,data=self.post('lesson_add_api.php',payload);self.assertEqual(code,409,data);self.assertTrue(data['roomConflict']);self.assertEqual(before,self.snapshot())
        self.write('teacher_ng.json',[dict(teacher=row['担当講師'],date=payload['date'],slots=[payload['slot']])])
        code,data=self.post('lesson_add_api.php',dict(payload,overrideRoom=True));self.assertEqual(code,409,data);self.assertTrue(data['ngConflict'])
        self.assertEqual(len(self.entries()),1)
        code,data=self.post('lesson_add_api.php',dict(payload,overrideRoom=True,overrideNg=True));self.assertEqual(code,200,data)
        self.assertEqual({r['_追加ID'] for r in self.schedule()},{'fixture-one','fixture-other'})

    def test_linked_round_trip_and_same_slot_second_restore(self):
        self.setup_files()
        one=dict(f.row(7),_追加ID='group-1',_sourceKey='ADD:group-1')
        two=dict(f.row(8),_追加ID='group-2',_sourceKey='ADD:group-2')
        self.write('added_lessons.json',[one,two])
        g={'id':'a'*24,'key':'GROUP:'+'a'*24,'sources':[one['_sourceKey'],two['_sourceKey']],'snapshot':[one,two],'active':True,'mealBreak':True}
        self.write('lesson_groups.json',{g['id']:g})
        self.write('lesson_records.json',{g['key']:{'memo':'連結カルテ','homework':'連結宿題'}})
        self.write('class_state.json',{f.key(two):{'attendance':{'検証生徒':'遅刻'}}})
        self.assertEqual(self.park(two)[0],200)
        [entry]=self.entries();self.assertTrue(entry['linked']);self.assertEqual(entry['slots'],'⑧⑨')
        self.assertEqual(entry['sourceKey'],one['_sourceKey'])
        self.assertEqual(self.schedule(),[])
        self.assertEqual(self.request('lesson_group_api.php?action=index')[1]['groups'],[])
        self.assertEqual(self.request('lesson_group_api.php?action=detail&id='+g['id'])[0],409)
        self.assertEqual(self.post('lesson_add_api.php',self.restore_input(one))[0],409)
        inp={'sourceKey':entry['sourceKey'],'transferId':entry['id'],'date':'2026-09-27','slot':'⑪','room':'白'}
        self.assertEqual(self.request(self.group_api+'?'+urllib.parse.urlencode(inp))[0],400)
        inp['slot']='⑤'
        code,plan=self.request(self.group_api+'?'+urllib.parse.urlencode(inp));self.assertEqual(code,200,plan)
        payload=dict(inp,version=plan['version'],requestId=secrets.token_hex(16))
        code,data=self.post(self.group_api,payload);self.assertEqual(code,200,data)
        self.assertEqual(data['group']['slots'],'⑤⑥');self.assertTrue(data['group']['mealBreak'])
        self.assertEqual(self.entries(),[])
        actual=self.schedule();self.assertEqual(len(actual),2)
        self.assertEqual(self.read('class_state.json')[f.key(actual[1])]['attendance'],{'検証生徒':'遅刻'})
        self.assertEqual(self.read('lesson_records.json')[g['key']]['memo'],'連結カルテ')
        self.assertTrue(self.post(self.group_api,payload)[1]['replayed'])
        self.assertEqual(self.park(actual[0])[0],200)
        inp['transferId']=self.entries()[0]['id']
        code,plan=self.request(self.group_api+'?'+urllib.parse.urlencode(inp));self.assertEqual(code,200,plan)
        code,data=self.post(self.group_api,dict(inp,version=plan['version'],requestId=secrets.token_hex(16)))
        self.assertEqual(code,200,data);self.assertEqual(self.entries(),[]);self.assertEqual(len(self.schedule()),2)
