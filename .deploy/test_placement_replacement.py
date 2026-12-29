"""Placement replacement uses synthetic schedules, never the live site."""
import secrets
import shutil
import urllib.parse
import unittest
import test_lesson_creation as f

class PlacementTests(unittest.TestCase):
    setUpClass=classmethod(f.LessonCreationTests.setUpClass.__func__)
    tearDownClass=classmethod(f.LessonCreationTests.tearDownClass.__func__)
    write=classmethod(f.LessonCreationTests.write.__func__)
    request=classmethod(f.LessonCreationTests.request.__func__)
    login=classmethod(f.LessonCreationTests.login.__func__)
    client=classmethod(f.LessonCreationTests.client.__func__)
    post=f.LessonCreationTests.post
    read=f.LessonCreationTests.read
    snapshot=f.LessonCreationTests.snapshot
    prepare_group=f.LessonCreationTests.prepare_group
    plan=f.LessonCreationTests.plan
    lengthen=f.LessonCreationTests.lengthen
    tearDown=f.LessonCreationTests.tearDown

    def setUp(self):
        f.LessonCreationTests.setUp(self)
        self.write('lesson_move_archive.json',{})
        shutil.copyfile(f.ROOT/'lesson_group_move_api.php',self.root/'lesson_group_move_api.php')

    def test_single_move_replaces_exact_occurrence_with_records_archived(self):
        origin={**f.row(4),'_追加ID':'origin'}
        destination={**f.row(5),'_追加ID':'old'}
        old_key=f.key(origin); key=f.key(destination)
        self.write('added_lessons.json',[origin,destination])
        self.write('lesson_records.json',{old_key:{'memo':'運ぶ'},key:{'memo':'残す'}})
        self.write('class_state.json',{key:{'attendance':{'検証':'欠席'}}})
        self.write('student_attachments.json',[{'key':key,'id':'file1'}])
        payload=dict(action='update',sourceKey='ADD:origin',row={**destination,'_追加ID':'origin'})
        before=self.snapshot()
        code,j=self.post('lesson_add_api.php',payload)
        self.assertEqual(code,409,j);self.assertTrue(j['placementConflict']);self.assertIn('検証クラス',j['error'])
        self.assertEqual(before,self.snapshot())
        code,j=self.post('lesson_add_api.php',dict(payload,replacePlacement=True))
        self.assertEqual(code,409,j);self.assertEqual(before,self.snapshot())
        code,j=self.post('lesson_add_api.php',dict(payload,replacePlacement=j['replacementToken']))
        self.assertEqual(code,200,j);self.assertTrue(self.read('edited_lessons.json')['ADD:old']['_deleted'])
        saved=self.read('lesson_records.json');self.assertEqual(saved[key]['memo'],'運ぶ')
        archive=next(iter(self.read('lesson_move_archive.json')))
        self.assertEqual(saved[archive]['memo'],'残す')
        self.assertEqual(self.read('class_state.json')[archive]['attendance'],{'検証':'欠席'})
        self.assertEqual(self.read('student_attachments.json')[0]['key'],archive)

    def test_single_move_reuses_vacated_slot_preserving_both_records(self):
        origin={**f.row(4),'_追加ID':'origin'}
        target={**f.row(5),'_追加ID':'origin'}
        former={**target,'_追加ID':'former','日付':'2026-10-03'}
        former_key=f.key(former); key=f.key(target); old=f.key(origin)
        self.write('added_lessons.json',[origin,former])
        self.write('lesson_key_aliases.json',{key:former_key,'prior':key})
        self.write('lesson_records.json',{old:{'memo':'今回'},former_key:{'memo':'前回','homework':'残す'}})
        self.write('class_state.json',{former_key:{'attendance':{'別の生徒':'出席'}}})
        self.write('student_attachments.json',[{'key':'prior','id':'former-file'},{'key':old,'id':'new-file'}])
        code,result=self.post('lesson_add_api.php',dict(action='update',sourceKey='ADD:origin',row=target))
        self.assertEqual(code,200,result)
        records=self.read('lesson_records.json')
        self.assertEqual(records[former_key],{'memo':'前回','homework':'残す'})
        self.assertEqual(records[key]['memo'],'今回')
        self.assertEqual(self.read('class_state.json')[former_key]['attendance'],{'別の生徒':'出席'})
        self.assertEqual(self.read('lesson_key_aliases.json')['prior'],former_key)
        self.assertNotIn(key,self.read('lesson_key_aliases.json'))
        self.assertEqual({f['id']:f['key'] for f in self.read('student_attachments.json')},{'former-file':former_key,'new-file':key})

    def test_single_move_keeps_cyclic_history_guard(self):
        origin={**f.row(4),'_追加ID':'origin'}
        target={**f.row(5),'_追加ID':'origin'}
        key=f.key(target)
        self.write('added_lessons.json',[origin])
        self.write('lesson_key_aliases.json',{key:'cycle','cycle':key})
        before=self.snapshot()
        code,result=self.post('lesson_add_api.php',dict(action='update',sourceKey='ADD:origin',row=target))
        self.assertEqual(code,409,result)
        self.assertEqual(self.snapshot(),before)

    def test_group_move_reuses_one_vacated_member_without_inheriting_records(self):
        group,rows=self.prepare_group(False)
        date='2026-10-01'
        target={**rows[0],'日付':date}
        former={**target,'日付':'2026-10-03','_追加ID':'former'}
        former.pop('_sourceKey',None)
        former_key=f.key(former); key=f.key(target)
        self.write('added_lessons.json',rows+[former])
        self.write('lesson_key_aliases.json',{key:former_key})
        records=self.read('lesson_records.json')
        records[former_key]={'memo':'前の授業'}
        records[f.key(rows[0])]={'memo':'今回の授業'}
        self.write('lesson_records.json',records)
        self.write('student_attachments.json',[{'key':key,'id':'former-group-file'}])
        self.write('class_state.json',{former_key:{'attendance':{'別の生徒':'出席'}}})
        payload=dict(sourceKey=rows[0]['_sourceKey'],date=date,slot='⑤',room='青')
        code,plan=self.request('lesson_group_move_api.php?'+urllib.parse.urlencode(payload));self.assertEqual(code,200,plan)
        code,result=self.post('lesson_group_move_api.php',dict(payload,version=plan['version'],requestId=secrets.token_hex(16)))
        self.assertEqual(code,200,result)
        saved=self.read('lesson_records.json')
        self.assertEqual(saved[former_key]['memo'],'前の授業')
        self.assertEqual(saved[key]['memo'],'今回の授業')
        self.assertEqual(saved[group['key']]['memo'],'共通カルテ')
        self.assertEqual(self.read('student_attachments.json')[0]['key'],former_key)
        self.assertEqual(self.read('class_state.json')[former_key]['attendance'],{'別の生徒':'出席'})
        self.assertNotIn(key,self.read('lesson_key_aliases.json'))

    def test_keep_matching_record_identity_is_never_offered(self):
        origin={**f.row(4),'_追加ID':'origin'}
        destination={**f.row(5),'_追加ID':'old'}
        self.write('added_lessons.json',[origin,destination])
        payload=dict(action='update',sourceKey='ADD:origin',row={**destination,'_追加ID':'origin'})
        before=self.snapshot();code,j=self.post('lesson_add_api.php',payload)
        self.assertEqual(code,409,j);self.assertNotIn('overlapToken',j)
        code,j=self.post('lesson_add_api.php',dict(payload,keepPlacement=j['replacementToken']))
        self.assertEqual(code,409,j);self.assertEqual(before,self.snapshot())

    def test_keep_different_lessons_in_same_room_preserves_both_records(self):
        origin={**f.row(4),'_追加ID':'origin'}
        destination={**f.row(5),'_追加ID':'blocker','クラス':'別クラス'}
        moved={**f.row(5),'_追加ID':'origin'}
        self.write('added_lessons.json',[origin,destination])
        self.write('lesson_records.json',{f.key(origin):{'memo':'移動元'},f.key(destination):{'memo':'既存の授業'}})
        self.write('class_state.json',{f.key(destination):{'attendance':{'検証':'出席'}}})
        payload=dict(action='update',sourceKey='ADD:origin',row=moved)
        before=self.snapshot();code,j=self.post('lesson_add_api.php',payload)
        self.assertEqual(code,409,j);self.assertIn('replacementToken',j)
        code,k=self.post('lesson_add_api.php',dict(payload,keepPlacement='stale'))
        self.assertEqual(code,409,k);self.assertEqual(before,self.snapshot())
        code,k=self.post('lesson_add_api.php',dict(payload,keepPlacement=j['overlapToken']))
        self.assertEqual(code,200,k)
        self.assertNotIn('ADD:blocker',self.read('edited_lessons.json'))
        self.assertEqual(self.read('lesson_records.json')[f.key(destination)]['memo'],'既存の授業')
        self.assertEqual(self.read('lesson_records.json')[f.key(moved)]['memo'],'移動元')
        self.assertEqual(self.read('class_state.json')[f.key(destination)]['attendance'],{'検証':'出席'})
        self.assertEqual(self.read('lesson_move_archive.json'),{})

    def test_december_overlap_can_keep_both_lessons(self):
        date='2026-12-26'
        first=dict(f.row(1),日付=date,クラス='1年S',_追加ID='year1')
        second=dict(f.row(2),日付=date,クラス='2年S',_追加ID='year2')
        self.write('added_lessons.json',[first,second])
        records={f.key(first):{'memo':'1年のカルテ'},f.key(second):{'memo':'2年のカルテ'}}
        self.write('lesson_records.json',records)
        before=self.snapshot()
        payload=dict(action='update',sourceKey='ADD:year1',row=dict(first,終了='15:25'))
        code,conflict=self.post('lesson_add_api.php',payload)
        self.assertEqual(code,409,conflict)
        self.assertIn('2年S',conflict['error'])
        self.assertEqual(self.snapshot(),before)
        code,saved=self.post('lesson_add_api.php',dict(payload,keepPlacement=conflict['overlapToken']))
        self.assertEqual(code,200,saved)
        self.assertEqual((saved['row']['開始'],saved['row']['終了']),('14:20','15:25'))
        self.assertNotIn('ADD:year2',self.read('edited_lessons.json'))
        self.assertEqual(self.read('added_lessons.json'),[first,second])
        self.assertEqual(self.read('lesson_records.json'),records)

    def test_resize_checks_only_extension_and_requires_fresh_confirmation(self):
        origin={**f.row(),'_追加ID':'origin'}
        shared={**origin,'_追加ID':'shared','クラス':'元から同席','開始':'18:30','終了':'19:10'}
        blocker={**f.row(7),'_追加ID':'blocker','クラス':'新たな重複'}
        later={**blocker,'_追加ID':'later','クラス':'終了直後','開始':'19:30','終了':'20:00'}
        self.write('added_lessons.json',[origin,shared,blocker,later])
        payload=dict(sourceKey='ADD:origin',edge='end',time='19:30',expectedStart='18:30',expectedEnd='19:10')
        before=self.snapshot();code,j=self.post('lesson_resize_api.php',payload)
        self.assertEqual(code,409,j);self.assertIn('新たな重複',j['error']);self.assertNotIn('元から同席',j['error'])
        self.assertNotIn('終了直後',j['error']);self.assertEqual(before,self.snapshot())
        blocker['クラス']='決定直前に変更'
        self.write('added_lessons.json',[origin,shared,blocker,later]);before=self.snapshot()
        code,k=self.post('lesson_resize_api.php',dict(payload,replacePlacement=j['replacementToken']))
        self.assertEqual(code,409,k);self.assertIn('決定直前に変更',k['error']);self.assertEqual(before,self.snapshot())
        code,j=self.post('lesson_resize_api.php',dict(payload,replacePlacement=k['replacementToken']))
        self.assertEqual(code,200,j);self.assertEqual(j['end'],'19:30')
        edits=self.read('edited_lessons.json');self.assertEqual(set(edits),{'ADD:origin','ADD:blocker'})

    def test_edit_linked_class_subject_kind_and_boundary_times_keeps_records(self):
        group,rows=self.prepare_group(False)
        old_key=f.key(rows[0])
        records=self.read('lesson_records.json')
        records[old_key]={'memo':'個別カルテ','className':'以前'}
        self.write('lesson_records.json',records)
        self.write('class_state.json',{old_key:{'attendance':{'検証':'出席'}}})
        self.write('student_attachments.json',[{'key':old_key,'id':'fixture-file'}])
        query=dict(sourceKey=rows[0]['_sourceKey'],date=rows[0]['日付'],slot='⑤',room=rows[0]['教室'])
        code,plan=self.request('lesson_group_move_api.php?'+urllib.parse.urlencode(query))
        self.assertEqual(code,200,plan);self.assertIn('className',plan['options'])
        p=dict(query,version=plan['version'],requestId=secrets.token_hex(16),className='変更クラス',
               lessonType='補習',subject='数学',startTime='16:55',endTime='18:25')
        before=self.snapshot()
        for update in [dict(startTime='18:25'),dict(endTime='18:99'),dict(className='A|B'),dict(lessonType='')]:
            code,j=self.post('lesson_group_move_api.php',{**p,**update})
            self.assertEqual(code,400,j);self.assertEqual(before,self.snapshot())
        code,j=self.post('lesson_group_move_api.php',p)
        self.assertEqual(code,200,j);self.assertEqual(j['group']['id'],group['id'])
        self.assertEqual(j['group']['className'],'変更クラス');self.assertEqual(j['group']['slots'],'⑤⑥')
        changes=self.read('edited_lessons.json');new_key=f.key(changes[rows[0]['_sourceKey']])
        self.assertEqual([changes[r['_sourceKey']]['科目'] for r in rows],['数学','数学'])
        self.assertEqual(changes[rows[0]['_sourceKey']]['開始'],'16:55')
        self.assertEqual(changes[rows[1]['_sourceKey']]['終了'],'18:25')
        updated_records=self.read('lesson_records.json')
        self.assertEqual(updated_records[group['key']]['memo'],'共通カルテ')
        self.assertEqual(updated_records[group['key']]['subject'],'数学')
        self.assertEqual(updated_records[new_key]['memo'],'個別カルテ')
        self.assertEqual(self.read('class_state.json')[new_key]['attendance'],{'検証':'出席'})
        self.assertEqual(self.read('student_attachments.json')[0]['key'],new_key)
        before=self.snapshot();code,replay=self.post('lesson_group_move_api.php',p)
        self.assertEqual(code,200,replay);self.assertTrue(replay['replayed']);self.assertEqual(before,self.snapshot())

    def test_linked_boundary_reflows_same_day_instead_of_rejecting(self):
        group,rows=self.prepare_group(False)
        original=self.read('lesson_records.json')
        key=f.key(rows[0])
        self.write('class_state.json',{key:{'attendance':{'検証':'出席'}}})
        self.write('student_attachments.json',[{'key':key,'id':'fixture-file'}])
        query=dict(sourceKey=rows[0]['_sourceKey'],date=rows[0]['日付'],slot='⑤',room=rows[0]['教室'])
        code,plan=self.request('lesson_group_move_api.php?'+urllib.parse.urlencode(query));self.assertEqual(code,200,plan)
        p=dict(query,version=plan['version'],requestId=secrets.token_hex(16),startTime='17:40',endTime='18:40')
        code,j=self.post('lesson_group_move_api.php',p);self.assertEqual(code,200,j)
        self.assertEqual((j['group']['start'],j['group']['end'],j['group']['slots']),('17:40','18:40','⑤⑥'))
        changed=self.read('edited_lessons.json')
        self.assertEqual([(changed[r['_sourceKey']]['開始'],changed[r['_sourceKey']]['終了']) for r in rows],[('17:40','18:05'),('18:15','18:40')])
        self.assertEqual(j['group']['sources'],group['sources'])
        self.assertEqual(self.read('lesson_records.json')[group['key']]['memo'],original[group['key']]['memo'])
        self.assertEqual(self.read('class_state.json')[key]['attendance'],{'検証':'出席'})
        self.assertEqual(self.read('student_attachments.json')[0]['key'],key)
        after=self.snapshot();code,j=self.post('lesson_group_move_api.php',p);self.assertEqual(code,200,j);self.assertTrue(j['replayed']);self.assertEqual(after,self.snapshot())

    def test_reflow_checks_actual_time_conflict_and_allows_keep_after_warning(self):
        group,rows=self.prepare_group(False)
        blocker={**f.row(6),'_追加ID':'late','クラス':'別の授業','開始':'18:30','終了':'19:10'}
        self.write('added_lessons.json',rows+[blocker])
        query=dict(sourceKey=rows[0]['_sourceKey'],date=rows[0]['日付'],slot='⑤',room=rows[0]['教室'])
        code,plan=self.request('lesson_group_move_api.php?'+urllib.parse.urlencode(query));self.assertEqual(code,200,plan)
        p=dict(query,version=plan['version'],requestId=secrets.token_hex(16),startTime='17:40',endTime='18:40')
        before=self.snapshot();code,j=self.post('lesson_group_move_api.php',p);self.assertEqual(code,409,j);self.assertTrue(j['placementConflict']);self.assertIn('別の授業',j['error']);self.assertEqual(before,self.snapshot())
        code,j=self.post('lesson_group_move_api.php',dict(p,keepPlacement=j['overlapToken']));self.assertEqual(code,200,j)
        self.assertEqual((j['group']['start'],j['group']['end']),('17:40','18:40'))
        self.assertNotIn('ADD:late',self.read('edited_lessons.json'))

    def test_short_valid_linked_range_preserves_every_member(self):
        group,rows=self.prepare_group(False)
        query=dict(sourceKey=rows[0]['_sourceKey'],date=rows[0]['日付'],slot='⑤',room=rows[0]['教室'])
        code,plan=self.request('lesson_group_move_api.php?'+urllib.parse.urlencode(query));self.assertEqual(code,200,plan)
        p=dict(query,version=plan['version'],requestId=secrets.token_hex(16),startTime='18:00',endTime='18:01')
        before=self.snapshot();code,j=self.post('lesson_group_move_api.php',p);self.assertEqual(code,400,j);self.assertEqual(before,self.snapshot())
        code,j=self.post('lesson_group_move_api.php',dict(p,endTime='18:02'));self.assertEqual(code,200,j)
        changed=self.read('edited_lessons.json')
        self.assertEqual([(changed[r['_sourceKey']]['開始'],changed[r['_sourceKey']]['終了']) for r in rows],[('18:00','18:01'),('18:01','18:02')])

    def test_group_move_ignores_old_slot_label_when_times_only_touch(self):
        group,rows=self.prepare_group(False)
        blocker={**f.row(5),'_追加ID':'late','クラス':'別時間','日付':'2026-10-01','開始':'18:20','終了':'18:30'}
        self.write('added_lessons.json',rows+[blocker])
        p=dict(sourceKey=rows[0]['_sourceKey'],date='2026-10-01',slot='⑤',room='青')
        code,j=self.request('lesson_group_move_api.php?'+urllib.parse.urlencode(p));self.assertEqual(code,200,j)
        code,j=self.post('lesson_group_move_api.php',dict(p,version=j['version'],requestId=secrets.token_hex(16)))
        self.assertEqual(code,200,j);self.assertNotIn('ADD:late',self.read('edited_lessons.json'))

    def test_group_move_can_replace_and_archive_orphan_without_overwriting(self):
        group,rows=self.prepare_group(False)
        blocker={**f.row(4),'_追加ID':'occupied','日付':'2026-10-01'}
        self.write('added_lessons.json',rows+[blocker])
        self.write('class_state.json',{f.key(blocker):{'attendance':{'別の生徒':'出席'}},f.key({**rows[1],'日付':'2026-10-01'}):{'ready':False,'invitedStudents':[]}})
        p=dict(sourceKey=rows[0]['_sourceKey'],date='2026-10-01',slot='⑤',room='青')
        code,j=self.request('lesson_group_move_api.php?'+urllib.parse.urlencode(p));self.assertEqual(code,200,j)
        p.update(version=j['version'],requestId=secrets.token_hex(16))
        before=self.snapshot();code,j=self.post('lesson_group_move_api.php',p)
        self.assertEqual(code,409,j);self.assertEqual(before,self.snapshot())
        code,j=self.post('lesson_group_move_api.php',dict(p,replacePlacement=j['replacementToken']))
        self.assertEqual(code,200,j);self.assertEqual(j['group']['date'],p['date'])
        self.assertTrue(self.read('edited_lessons.json')['ADD:occupied']['_deleted'])
        self.assertTrue(any(r.get('attendance') for r in self.read('class_state.json').values()))

    def test_lengthen_replaces_different_lesson_but_preserves_its_records(self):
        group,rows=self.prepare_group(False)
        blocker={**f.row(6),'_追加ID':'occupied','クラス':'別授業'}
        self.write('added_lessons.json',rows+[blocker])
        records=self.read('lesson_records.json');records[f.key(blocker)]={'memo':'別授業を残す'};self.write('lesson_records.json',records)
        code,plan=self.plan(group);self.assertEqual(code,200,plan)
        before=self.snapshot();code,j=self.lengthen(group,plan)
        self.assertEqual(code,409,j);self.assertTrue(j['placementConflict']);self.assertEqual(before,self.snapshot())
        code,j=self.lengthen(group,plan,replacePlacement=j['replacementToken'])
        self.assertEqual(code,200,j);self.assertEqual(j['group']['slots'],'⑤⑥⑦')
        self.assertEqual(self.read('lesson_records.json')[f.key(blocker)]['memo'],'別授業を残す')
        self.assertTrue(self.read('edited_lessons.json')['ADD:occupied']['_deleted'])

    def test_lengthen_replaces_same_key_if_other_room_and_keeps_records_separate(self):
        group,rows=self.prepare_group(False)
        blocker={**f.row(6),'_追加ID':'same','教室':'黄'}
        self.write('added_lessons.json',rows+[blocker])
        self.write('class_state.json',{f.key(blocker):{'publicNote':'旧連絡','attendance':{'別':'出席'}}})
        self.write('student_attachments.json',[{'key':f.key(blocker),'id':'old'}])
        code,plan=self.plan(group);self.assertEqual(code,200,plan);self.assertEqual(plan['mode'],'replace')
        before=self.snapshot();code,j=self.lengthen(group,plan)
        self.assertEqual(code,409,j);self.assertIn('黄',j['error']);self.assertEqual(before,self.snapshot())
        code,j=self.lengthen(group,plan,replacePlacement=j['replacementToken'])
        self.assertEqual(code,200,j);self.assertEqual(j['group']['slots'],'⑤⑥⑦')
        archive=next(iter(self.read('lesson_move_archive.json')))
        states=self.read('class_state.json');self.assertEqual(states[archive]['publicNote'],'旧連絡')
        self.assertEqual(states[f.key(blocker)]['attendance'],[])
        self.assertEqual(self.read('student_attachments.json')[0]['key'],archive)

    def test_lengthen_never_partially_deletes_another_linked_class(self):
        group,rows=self.prepare_group(False)
        other=[{**f.row(i),'_追加ID':'other-'+str(i),'クラス':'別連結'} for i in (6,7)]
        group2={**group,'id':'b'*24,'key':'GROUP:'+'b'*24,'sources':['ADD:other-6','ADD:other-7'],'snapshot':other}
        self.write('lesson_groups.json',{group['id']:group,group2['id']:group2})
        self.write('added_lessons.json',rows+other)
        code,plan=self.plan(group);self.assertEqual(code,200,plan)
        before=self.snapshot();code,j=self.lengthen(group,plan)
        self.assertEqual(code,409,j);self.assertIn('連結中',j['error']);self.assertNotIn('replacementToken',j)
        self.assertEqual(before,self.snapshot())
        code,k=self.lengthen(group,plan,keepPlacement=j['overlapToken'])
        self.assertEqual(code,200,k);self.assertEqual(k['group']['slots'],'⑤⑥⑦')
        self.assertEqual(self.read('lesson_groups.json')[group2['id']],group2)
        self.assertNotIn('ADD:other-6',self.read('edited_lessons.json'))
