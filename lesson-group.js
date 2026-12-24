(()=>{
const $=id=>document.getElementById(id),esc=Workspace.esc,id=new URLSearchParams(location.search).get('id');let data=null,busy=false,saving=false,dirty=false,changeRevision=0;
function status(){const el=$('groupDirtyStatus');if(el)el.textContent=dirty?'未保存の変更があります':data?.group.active?'保存済み':'確認中';}
let autoTimer=0;
function scheduleAuto(delay=650){clearTimeout(autoTimer);autoTimer=setTimeout(()=>{autoTimer=0;if(autoFlight){scheduleAuto();return;}void autoSave();},delay);}
function changed(delay){dirty=true;changeRevision++;status();requiredFields();if(delay!==undefined)scheduleAuto(delay);}
const message=(s,error=false)=>{$('groupMessage').textContent=s;$('groupMessage').classList.toggle('error',error);status();};
function savedAt(value){const el=$('groupLastSaved'),date=value?new Date(value):null;el.textContent=date&&Number.isFinite(date.getTime())?'最終保存：'+new Intl.DateTimeFormat('ja-JP',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit'}).format(date):'最終保存：未保存';}
function renderNextLesson(){const el=$('groupNextLesson');if(!el||!window.NextLessonCountdown)return;const view=window.NextLessonCountdown.format(data?.nextLesson,new Date());el.innerHTML='<strong>'+esc(view.when)+'</strong><span>'+esc(view.remaining)+'</span>';}
function requiredFields(){
 if(!data?.group.active){$('groupRequiredSummary').hidden=true;document.querySelectorAll('.group-field-help').forEach(el=>el.hidden=true);document.querySelectorAll('.group-field-missing').forEach(el=>{el.classList.remove('group-field-missing');el.setAttribute('aria-invalid','false');});return [];}
 const end=new Date(data.group.date+'T'+data.group.end+':00'),due=Number.isFinite(end.getTime())&&end<=new Date(),missing=[];
 const mark=(field,text,id)=>{let hint=document.getElementById(id);if(!hint){hint=document.createElement('p');hint.id=id;hint.className='group-field-help';field.insertAdjacentElement('afterend',hint);}hint.textContent=text;hint.hidden=!text;field.classList.toggle('group-field-missing',!!text);field.setAttribute('aria-invalid',text&&due?'true':'false');field.setAttribute('aria-describedby',id);};
 for(const [id,title,tip] of [['groupMemo','カルテ','授業で取り組んだ内容や生徒の様子を記入してください。'],['groupHomework','宿題','宿題を記入してください。出さない日は「宿題なしを入力」を押してください。']]){const field=$(id),empty=!field.value.trim();mark(field,empty?(due?'未記入：':'授業後に記録：')+tip:'',id+'Help');if(empty)missing.push({id,title});}
 document.querySelectorAll('[data-group-attendance]').forEach((field,i)=>{const name=field.dataset.groupAttendance,value=field.value;const slots=data.members.filter(m=>{const stored=value||m.state.attendance?.[name]||(Workspace.exempt(name,data.group.className,data.group.date,m.state)?'免除':'---');return !['出席','遅刻','欠席','早退','免除','その他','不明','未定'].includes(stored);}).map(m=>m.row['時間番号']);field.id='groupAttendanceField'+i;const message=slots.length?(due?'出欠未登録：':'授業後に出欠を登録：')+slots.join('')+'の出欠を選んでください。':'';mark(field,message,'groupAttendanceHelp'+i);field.closest('.group-att-row').classList.toggle('has-required-gap',!!message);if(slots.length)missing.push({id:field.id,title:name+'の出欠（'+slots.join('')+'）'});});
 missing.sort((a,b)=>$(a.id).compareDocumentPosition($(b.id))&Node.DOCUMENT_POSITION_FOLLOWING?-1:1);
 const box=$('groupRequiredSummary');box.hidden=!missing.length;box.innerHTML=missing.length?'<strong>'+(due?'未記入の箇所':'授業後に記録する箇所')+' '+missing.length+'件</strong><p>出欠・宿題・カルテは入力後に自動保存します。</p><div>'+missing.map(m=>'<button type="button" class="group-required-jump" data-required-target="'+esc(m.id)+'">'+esc(m.title)+'へ</button>').join('')+'</div>':'';
 return missing;
}

function lock(on){busy=on;document.querySelectorAll('#groupContent button,#groupContent input,#groupContent select,#groupContent textarea,#groupSave,#groupReload,#groupDelete,#groupParkLesson').forEach(e=>e.disabled=on||!data?.group.active);$('groupReload').disabled=on;}
let fileRequest=0;
async function files(){
 const request=++fileRequest,snapshot=data;
 const current=()=>request===fileRequest&&snapshot===data;
 $('groupFileCount').textContent='読み込み中…';
 $('groupFiles').textContent='添付資料を読み込んでいます。';
 let attachments;
 try{attachments=await StudentAttachments.loadAll();}
 catch(error){
  if(current()){$('groupFileCount').textContent='取得失敗';$('groupFiles').textContent='添付資料を読み込めませんでした。再読み込みしてください。';}
  console.warn('添付資料の読み込みに失敗',error);
  return;
 }
 if(!current())return;
 const keys=new Set([snapshot.group.key,...snapshot.members.map(m=>m.key)]);
 const all=Object.entries(attachments).filter(([key])=>keys.has(key)).flatMap(([,v])=>v);
 const unique=[...new Map(all.map(f=>[f.id,f])).values()];
 $('groupFileCount').textContent=unique.length+'件';
 $('groupFiles').innerHTML=unique.map(f=>`<p><a href="${StudentAttachments.rawUrl(f)}">${esc(f.name)}</a> <small>${esc(f.senderName||'')}</small></p>`).join('')||'<p class="ws-muted">添付資料はありません。</p>';
}
function render(){window.RecordingTools?.repairGroup();const g=data.group;if($('groupParkLesson'))$('groupParkLesson').hidden=!g.active||StaffAuth.user?.role!=='admin'||!GroupScheduleActions.origin().startsWith('schedule_generator');document.body.dataset.groupRoom=g.room||'';savedAt(data.record.updatedAt);const addPeriods=$('groupAddPeriods');if(addPeriods)addPeriods.hidden=!g.active||StaffAuth.user?.role!=='admin';$('groupRepeat').hidden=$('groupEditSchedule').hidden=!g.active||StaffAuth.user?.role!=='admin';$('groupTests').href='test_results.html?new=1&key='+encodeURIComponent(g.key);const back=document.querySelector('.workspace-page>a.ws-button');if(back){document.querySelector('.group-page-actions').append(back);const dest=GroupScheduleActions.origin();if(StaffAuth.user?.role==='admin'||!dest.startsWith('schedule_generator'))back.href=dest;back.onclick=e=>{e.preventDefault();GroupScheduleActions.returnToSchedule(g,dest);};back.textContent='← 時間割に戻る';}$('groupHeading').textContent=g.className;$('groupSummary').textContent=g.date+' · '+g.slots+' 連結授業'+(g.active?'':'（連結解除済み・履歴）');$('groupFacts').innerHTML=[['時間',g.start+'–'+g.end],['担当',g.teacher||'未設定（管理者）'],['教室',g.room||'未設定'],['コマ数',g.sources.length+'コマ分'],['給与区分',(()=>{const values=[...new Set(data.members.map(m=>String(m.row['給与区分']||'')))];return values.length===1?(values[0]||'名前から判定'):'混在（'+data.members.map(m=>m.row['時間番号']+' '+(m.row['給与区分']||'名前から判定')).join(' ／ ')+')';})()]].map(([label,value])=>'<div><small>'+label+'</small><strong>'+esc(value)+'</strong></div>').join('')+(g.mealBreak?'<p class="group-meal">途中で食事休憩が入ります</p>':'');const notes=[...new Set(data.members.map(m=>String(m.state.publicNote??m.row['備考']??'').trim()).filter(Boolean))],publicMessage=notes.join('\n\n'),publicPreview=$('groupPublicMessagePreview');$('groupPublicNote').value=publicMessage;$('groupPublicNote').dataset.initial=publicMessage;publicPreview.hidden=!publicMessage;publicPreview.querySelector('span').textContent=publicMessage;$('groupMemo').value=data.record.memo||'';$('groupHomework').value=data.record.homework||'';$('groupDueHomework').value=data.record.dueHomework||'';window.HomeworkItemEditor?.bind($('groupHomework'),data.record,'next');window.HomeworkItemEditor?.bind($('groupDueHomework'),data.record,'due');renderNextLesson();$('groupClassSchedule').href=Workspace.classLink(g.className);const subject=g.lessonKeys?.map(key=>String(key).split('|')).find(parts=>parts.length===6&&parts[5])?.[5]||data.record.subject||'';$('groupRecords').href='lesson_records.html?class='+encodeURIComponent(g.className)+(subject?'&subject='+encodeURIComponent(subject):'');$('groupDelete').hidden=$('groupUnlink').hidden=$('groupLengthen').hidden=$('groupExtend').hidden=!g.active||StaffAuth.user?.role!=='admin';
 $('groupShorten').hidden=!g.active||StaffAuth.user?.role!=='admin'||g.sources.length<3;$('groupInvitationPicker').innerHTML=LessonInvitations.markup(data.availableStudents||[],data.regularStudents||[],data.invitedStudents||[]);LessonInvitations.bind($('groupInvitationPicker'));$('groupAttendance').innerHTML=data.students.map(name=>{const invited=(data.invitedStudents||[]).includes(name),values=data.members.map(m=>m.state.attendance?.[name]|| (!invited&&Workspace.exempt(name,g.className,g.date,m.state)?'免除':'---'));const minutes=data.members.map((m,i)=>AttendanceMinutes.timed(values[i])?m.state.attendanceMinutes?.[name]??null:null);
 const common=values.every(v=>v===values[0])?values[0]:'',sameMinutes=minutes.every(v=>v===minutes[0]),initialMinutes=common&&sameMinutes?minutes[0]:null;return `<div class="group-att-row"><strong>${esc(name)}</strong><span class="ws-muted">${common&&sameMinutes?('現在：'+esc(AttendanceMinutes.descriptive(common,initialMinutes))):data.members.map((m,i)=>esc(m.row['時間番号'])+'：'+esc(AttendanceMinutes.descriptive(values[i],minutes[i]))).join(' / ')}</span><select aria-label="${esc(name)}の出欠" data-group-attendance="${esc(name)}" data-current-exempt="${values.includes('免除')}" data-initial-value="${esc(common)}" data-initial-minutes="${esc(initialMinutes??'')}"><option value="">コマごとに異なる（変更しない）</option>${['---','出席','遅刻','欠席','早退','免除','その他','不明','未定'].map(v=>`<option value="${v}" ${v===common?'selected':''}>${v}</option>`).join('')}</select>${AttendanceMinutes.markup(common,initialMinutes)}</div>`;}).join('')||'<p>参加生徒はありません。</p>';
 const missingNames=data.students.filter(name=>data.members.some(m=>{const value=m.state.attendance?.[name];return !['出席','遅刻','欠席','早退','免除','その他','不明','未定'].includes(value)&&!Workspace.exempt(name,g.className,g.date,m.state);}));$('groupProgress').innerHTML=[['groupAttendanceSection','出欠',missingNames.length?'未登録 '+missingNames.length+'名':data.members.some(m=>data.students.some(name=>m.state.attendance?.[name]==='未定'))?'未定あり':'記録済み',!!missingNames.length],['groupRecordSection','カルテ',data.record.memo?.trim()==='未定'?'未定':data.record.memo?.trim()?'記入済み':'未記入',!data.record.memo?.trim()],['groupRecordSection','宿題',data.record.homework?.trim()==='未定'?'未定':data.record.homework?.trim()?'記入済み':'未記入',!data.record.homework?.trim()]].map(([anchor,label,state,missing])=>`<a href="#${anchor}" class="${missing?'is-missing':'is-complete'}"><b>${label}</b><span>${state}</span></a>`).join('');window.RecordingTools?.context(g.key,$('groupRecordSection'),true);$('groupReplyCount').textContent=(data.record.replies||[]).length+'件';
 $('groupOriginals').innerHTML=data.members.map(member=>{const m={...member,record:member.sourceRecord||member.record};return `<article class="ws-card"><strong>${esc(m.row['時間番号'])} ${esc(m.row['開始'])}–${esc(m.row['終了'])}</strong><div class="group-original">${esc(m.record.memo||'カルテ未入力')}</div>${m.record.homework?'<p>当時の次回までの宿題：'+esc(m.record.homework)+'</p>':''}${m.record.dueHomework?'<p>当時のこの授業までの宿題：'+esc(m.record.dueHomework)+'</p>':''}<small>${esc(m.record.author||m.record.teacher||'')}</small><div>${(m.record.replies||[]).map(r=>`<p>${esc(r.author)}：${esc(r.text)}</p>`).join('')}</div><p class="ws-muted">よみました：${esc(Object.keys(m.record.reads||{}).join('、')||'なし')}</p></article>`;}).join('');
 const history=Object.values(data.record.recordHistory||{});if(history.length)$('groupOriginals').innerHTML+='<details><summary>統合・解除前の共通記録 '+history.length+'件</summary>'+history.map(r=>'<article class="ws-card"><strong>'+esc(r.slot||'')+'</strong><div class="group-original">'+esc(r.memo||'')+'</div><p>次回までの宿題：'+esc(r.homework||'')+'</p><p>この授業までの宿題：'+esc(r.dueHomework||'')+'</p><small>'+esc(r.updatedAt||'')+'</small></article>').join('')+'</details>';
 $('groupReplies').innerHTML=(data.record.replies||[]).map(r=>`<article class="ws-card"><b>${esc(r.author)}</b><p>${esc(r.text)}</p></article>`).join('')+'<p class="ws-muted">よみました：'+esc(Object.keys(data.record.reads||{}).join('、')||'なし')+'</p>';$('groupReady').value='';$('groupContent').hidden=false;if(g.active)window.LessonSubjectTabs?.mount($('groupContent'),$('groupRecords'),g.key,'group');else window.LessonSubjectTabs?.clear($('groupContent'));SharedNotes.mount($('groupSharedMemo'),g.className);dirty=false;
 const scRoot=$('scGroupContacts');scRoot.innerHTML='';delete scRoot._scInbox;if(g.active&&window.StaffContacts)StaffContacts.mount(scRoot,{keys:data.members.map(m=>m.key),beforeConfirm:()=>{if(dirty)throw Error('編集中のカルテや出欠を先に「まとめて保存」してから確定してください。');lock(true);},onConfirmed:async()=>{busy=false;await load();},onFinally:()=>lock(false)});
 requiredFields();
}
async function load(){
 if(busy||saving&&dirty)return false;
 if(dirty&&!confirm('未保存の変更を取り消して再読み込みしますか？'))return false;
 clearTimeout(autoTimer);autoTimer=0;
 const main=document.querySelector('main');
 const operation=LessonOperationProgress.busy(main)?null:LessonOperationProgress.begin(main,$('groupSave'),'load');
 lock(true);message('読み込み中…');
 try{
  const [,detail]=await Promise.all([Workspace.refresh(),Workspace.api('lesson_group_api.php?action=detail&id='+encodeURIComponent(id||''))]);
  data=detail;render();
  void files();
  message(data.group.active?'':'連結中の記録を履歴として表示しています。');
  return true;
 }catch(e){data=null;message(e.message,true);return false;}finally{operation?.finish();lock(false);}
}
function draft(){const attendance=Object.create(null),attendanceMinutes=Object.create(null);document.querySelectorAll('[data-group-attendance]').forEach(s=>{
 const minutes=AttendanceMinutes.read(s);
 if(s.value!==''&&(s.value!==s.dataset.initialValue||AttendanceMinutes.value(s)!==s.dataset.initialMinutes)){
  attendance[s.dataset.groupAttendance]=s.value;
  if(AttendanceMinutes.timed(s.value))attendanceMinutes[s.dataset.groupAttendance]=minutes;
 }
 });const ready=$('groupReady').value,publicNote=$('groupPublicNote').value,hasNote=publicNote!==$('groupPublicNote').dataset.initial,invitedStudents=LessonInvitations.selected($('groupInvitationPicker'));return {attendance,attendanceMinutes,ready,publicNote,hasNote,payload:{action:'save',id,version:data.version,memo:$('groupMemo').value,homework:$('groupHomework').value,dueHomework:$('groupDueHomework').value,homeworkTaskRefs:window.HomeworkItemEditor?.refs({next:$('groupHomework'),due:$('groupDueHomework')}),attendance,attendanceMinutes,invitedStudents,...(hasNote?{publicNote}:{}),...(ready?{ready:ready==='yes'}:{})}};}
async function save(close=false){
 if(!data?.group.active||saving||busy)return false;
 const operation=LessonOperationProgress.begin(document.querySelector('main'),$('groupSave'),'save');if(!operation)return false;
 clearTimeout(autoTimer);autoTimer=0;
 try{
  if(autoFlight&&!await autoFlight)return false;
  if(!data?.group.active||saving||busy)return false;
  const current=draft();saving=true;lock(true);message('保存中…');operation.update(10,'保存の準備完了');
  if(!await SharedNotes.post(data.group.className,$('groupSharedMemo')))return false;
  operation.update(35,'共有メモの保存完了');
  await Workspace.api('lesson_group_api.php',current.payload);
  operation.update(90,'授業・出欠・カルテ・宿題の保存完了');
  dirty=false;message('連結した授業の内容を保存しました。');
  if(close){operation.update(100,'保存完了');GroupScheduleActions.returnToSchedule(data.group,GroupScheduleActions.origin(),'save');}
  else {busy=false;if(!await load()){message('保存は完了しましたが、再読み込みに失敗しました。「再読み込み」で確認してください。',true);return false;}}
  operation.update(100,'保存完了');return true;
 }catch(e){message(e.message,true);return false;}finally{operation.finish();saving=false;lock(false);}
}
let autoFlight=null;
function autoSave(){if(autoFlight)return autoFlight;if(saving){scheduleAuto();return Promise.resolve(false);}autoFlight=persistAuto().finally(()=>{autoFlight=null;});return autoFlight;}
async function persistAuto(){if(!dirty||busy||!data?.group.active)return false;const revision=changeRevision;let current;try{current=draft();}catch(e){message(e.message,true);return false;}delete current.payload.publicNote;delete current.payload.ready;delete current.payload.invitedStudents;
saving=true;$('groupSave').disabled=true;message('自動保存中…');try{const result=await Workspace.api('lesson_group_api.php',current.payload);if(result.version){data.version=result.version;data.record.updatedAt=result.updatedAt;for(const member of data.members)for(const [name,status] of Object.entries(current.attendance)){member.state.attendance=member.state.attendance||{};member.state.attendanceMinutes=member.state.attendanceMinutes||{};if(status==='---')delete member.state.attendance[name];else member.state.attendance[name]=status;const minutes=current.attendanceMinutes[name];if(minutes==null)delete member.state.attendanceMinutes[name];else member.state.attendanceMinutes[name]=minutes;}}else{data=await Workspace.api('lesson_group_api.php?action=detail&id='+encodeURIComponent(id||''));}document.querySelectorAll('[data-group-attendance]').forEach(field=>{if(Object.hasOwn(current.attendance,field.dataset.groupAttendance)){field.dataset.initialValue=current.attendance[field.dataset.groupAttendance];field.dataset.initialMinutes=String(current.attendanceMinutes[field.dataset.groupAttendance]??'');}});if(changeRevision===revision)dirty=current.hasNote||!!current.ready||JSON.stringify([...LessonInvitations.selected($('groupInvitationPicker'))].sort())!==JSON.stringify([...(data.invitedStudents||[])].sort());savedAt(data.record.updatedAt);requiredFields();message(dirty?'出欠・宿題・カルテを自動保存しました。未保存の入力があります。':'自動保存しました。');return true;}catch(e){message('自動保存できませんでした。入力は画面に残しています。'+e.message,true);return false;}finally{saving=false;$('groupSave').disabled=!data?.group.active;status();}}
$('groupMemo')._saveKarte=async()=>{
 if(autoFlight&&!await autoFlight)return false;
 if(!data?.group.active||busy||saving)return false;
 clearTimeout(autoTimer);autoTimer=0;
 return !dirty||await autoSave();
};
$('groupSharedMemoPost').onclick=async()=>{try{await SharedNotes.post(data.group.className,$('groupSharedMemo'));$('groupSharedMemoMessage').textContent='発言者と日時を記録しました。';}catch(e){$('groupSharedMemoMessage').textContent=e.message;}};
$('groupRequiredSummary').onclick=e=>{const id=e.target.closest('[data-required-target]')?.dataset.requiredTarget;if(id){const field=$(id),target=field._homeworkItems?.root||field;target.scrollIntoView({block:'center',behavior:'smooth'});if(field._homeworkItems)HomeworkItemEditor.focus(field);else field.focus({preventScroll:true});}};
$('groupSave').onclick=()=>save(true);$('groupReload').onclick=load;const autoFields='#groupMemo,#groupHomework,#groupDueHomework,[data-group-attendance],[data-att-minutes]';document.addEventListener('compositionend',e=>{if(e.target.matches('#groupMemo,.homework-item-text')&&e.target.closest('#groupContent'))changed(650);});document.addEventListener('input',e=>{if(e.target.id==='groupPublicNote'){const value=e.target.value.trim(),preview=$('groupPublicMessagePreview');preview.hidden=!value;preview.querySelector('span').textContent=value;}if(e.target.closest('#groupContent')&&!e.target.closest('.shared-notes-list,.shared-notes-toolbar,.sc-inbox,.homework-item-editor')&&!['groupReplyText','groupFileInput','groupSharedMemo'].includes(e.target.id))changed(!e.isComposing&&e.target.matches(autoFields)?650:undefined);});document.addEventListener('change',e=>{if(e.target.closest('#groupContent')&&!e.target.closest('.shared-notes-list,.shared-notes-toolbar,.sc-inbox,.homework-item-editor')&&!['groupReplyText','groupFileInput','groupSharedMemo'].includes(e.target.id))changed(e.target.matches(autoFields)?(e.target.matches('select')?0:650):undefined);});window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue='';}});setInterval(renderNextLesson,60000);
$('groupAllPresent').onclick=()=>{document.querySelectorAll('[data-group-attendance]').forEach(s=>{s.value='出席';AttendanceMinutes.sync(s);});changed(0);message('全員を出席にしました。自動保存します。');};
$('groupRepeat').onclick=async()=>{
 if(dirty){message('編集中の内容を先に「まとめて保存」してください。',true);return;}
 if(!data?.group.active||busy)return;
 const result=await LessonRepeat.show(data.group.sources[0]);
 if(result)message(result.dates.length+'日へ連結した'+result.count+'コマを配置しました。');
};
$('groupEditSchedule').onclick=async()=>{if(dirty){message('編集中のカルテや出欠を先に「まとめて保存」してください。',true);return;}if(!data?.group.active||busy)return;const group=data.group;if(await GroupScheduleActions.edit(group)&&await load())message('授業を変更しました。');};
$('groupLengthen').onclick=()=>{if(dirty){message('編集中のカルテや出欠を先に「まとめて保存」してください。',true);return;}GroupScheduleActions.lengthen(id);};
$('groupExtend').onclick=()=>{if(dirty){message('編集中のカルテや出欠を先に「まとめて保存」してください。',true);return;}GroupScheduleActions.extend(id);};
$('groupShorten').onclick=()=>{if(dirty){message('編集中のカルテや出欠を先に「まとめて保存」してください。',true);return;}GroupScheduleActions.shorten(id);};
if($('groupParkLesson'))$('groupParkLesson').onclick=async()=>{
 if(!data?.group.active||busy||saving)return;
 if(dirty){message('編集中の内容を先に「まとめて保存」してください。',true);return;}
 const group=data.group;
 if(!confirm(group.className+' の '+group.slots+' を連結したまま振替リストへ移しますか？'))return;
 lock(true);message('振替リストに移動中…');
 try{
  await LessonTransferList.park(data.members[0].row);
  const destination=GroupScheduleActions.origin();
  GroupScheduleActions.returnToSchedule(group,destination,'delete');
 }catch(e){message(e.message,true);lock(false);}
};
$('groupDelete').onclick=async()=>{if(!data?.group.active||busy||saving)return;if(!confirm(data.group.date+' '+data.group.slots+' '+data.group.className+' の全'+data.group.sources.length+'コマの予定を削除しますか？出欠・カルテ・返信は保持します。未保存の入力は保存されません。'))return;const operation=LessonOperationProgress.begin(document.querySelector('main'),$('groupDelete'),'delete');if(!operation)return;clearTimeout(autoTimer);autoTimer=0;lock(true);try{await Workspace.api('lesson_group_api.php',{action:'delete',id,version:data.version});GroupScheduleActions.returnToSchedule(data.group,GroupScheduleActions.origin(),'delete');}catch(e){message(e.message,true);}finally{operation.finish();lock(false);}};
$('groupUnlink').onclick=async()=>{if(dirty&&!await save())return;if(!confirm('連結をすべて解除しますか？各コマは削除されず、個別の授業に戻ります。共通カルテも履歴に残ります。'))return;lock(true);try{const group=data.group;await Workspace.api('lesson_group_api.php',{action:'unlink',id,version:data.version});dirty=false;busy=false;GroupScheduleActions.returnToSchedule(group);}catch(e){message(e.message,true);lock(false);}};
for(const [button,action] of [['groupReply','reply'],['groupRead','read']])$(button).onclick=async()=>{if(dirty&&!await save())return;lock(true);try{await Workspace.api('lesson_record_api.php',{action,eventKey:data.group.key,text:$('groupReplyText').value});$('groupReplyText').value='';busy=false;await load();}catch(e){message(e.message,true);}finally{lock(false);}};
$('groupFileUpload').onclick=async()=>{lock(true);try{for(const file of $('groupFileInput').files)await StudentAttachments.upload(data.group.key,file);$('groupFileInput').value='';await files();message('資料を保存しました。');}catch(e){message(e.message,true);}finally{lock(false);}};
StaffAuth.ready.then(load).catch(e=>message(e.message,true));
})();
