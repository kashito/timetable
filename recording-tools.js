(()=>{'use strict';
const fields='#groupMemo,#groupHomework,#lessonRecordMemo,#lessonHomework,#generatorRecordMemo,#generatorHomework,.editBox .editMemo,.editBox .editHomework',attendance='.attSel,.generator-att-select,[data-group-attendance],[data-att-row]';
const karteActions=new WeakMap();
const statusNames={'欠席':'absent','遅刻':'late','免除':'exempt','不明':'unknown','未定':'pending'};
function makePending(field){
 field.dataset.tbdButton='1';const button=document.createElement('button');button.type='button';button.className='ws-button recording-tbd';button.textContent='未定にする';
 button.onclick=()=>{if(field.disabled)return;if(field.value.trim()&&field.value.trim()!=='未定'&&!confirm('入力中の内容を「未定」に置き換えますか？'))return;field.value='未定';field.dispatchEvent(new Event('input',{bubbles:true}));};
 return button;
}
function decorate(){
 repairGroup();
 const admin=StaffAuth.user?.role==='admin';
 for(const field of document.querySelectorAll(fields)){
  const isKarte=field.matches('#groupMemo,#lessonRecordMemo,#generatorRecordMemo,.editBox .editMemo');
  const existingSave=isKarte&&field.closest('.editBox')?.querySelector('.editSaveBtn');
  if(isKarte&&(field._saveKarte||existingSave)){
   let actions=karteActions.get(field);
   if(!actions?.isConnected){const sibling=field.nextElementSibling,pending=sibling?.classList.contains('recording-tbd')?sibling:null;actions=document.createElement('div');actions.className='recording-actions';field.after(actions);karteActions.set(field,actions);if(pending)actions.append(pending);}
   let save=actions.querySelector('.recording-save,.editSaveBtn');
   if(!save&&existingSave){save=existingSave;actions.append(save);}
   else if(!save){
    save=document.createElement('button');save.type='button';save.className='ws-button recording-save';save.textContent='保存';save.setAttribute('aria-label','この授業のカルテを保存');
    const result=document.createElement('span');result.className='recording-save-result';result.setAttribute('role','status');
    save.onclick=async()=>{
     if(field.disabled||!field.isConnected||save.dataset.saving)return;
     const memo=field.value;save.dataset.saving='1';save.disabled=true;result.textContent='保存中…';
     try{const saved=await field._saveKarte();if(field.isConnected)result.textContent=saved?(field.value.trim()===memo.trim()?'保存しました':'新しい入力があります。保存状況をご確認ください。'):'保存できませんでした。入力は残っています。';}
     catch(_){if(field.isConnected)result.textContent='保存できませんでした。入力は残っています。';}
     finally{delete save.dataset.saving;save.disabled=field.disabled;}
    };
    actions.append(save,result);
   }
   if(!existingSave&&save.disabled!==(field.disabled||!!save.dataset.saving))save.disabled=field.disabled||!!save.dataset.saving;
   if(admin&&!field.dataset.tbdButton)actions.insertBefore(makePending(field),actions.querySelector('.recording-save-result'));
   const pending=actions.querySelector('.recording-tbd');if(pending&&pending.disabled!==field.disabled)pending.disabled=field.disabled;
  }else{
   if(admin&&!field.dataset.tbdButton)field.after(makePending(field));
   const pending=field.nextElementSibling;if(pending?.classList.contains('recording-tbd')&&pending.disabled!==field.disabled)pending.disabled=field.disabled;
  }
  field.classList.toggle('recording-pending',field.value.trim()==='未定');
 }
 for(const field of document.querySelectorAll(attendance)){
  const option=[...field.options].find(o=>o.value==='未定'),disabled=!admin&&field.value!=='未定';if(option&&option.disabled!==disabled)option.disabled=disabled;
  const row=field.closest('.att-row,.generator-att-row,.group-att-row')||(field.matches('[data-att-row]')?field.closest('label'):null);if(row){row.classList.add('recording-attendance-row');row.dataset.attendanceStatus=statusNames[field.value]||'';}
 }
 for(const root of document.querySelectorAll('[data-recording-key]'))context(root.dataset.recordingKey,root);
 const group=document.getElementById('groupRecordSection');if(group&&location.pathname.endsWith('lesson_group.html'))context('GROUP:'+new URLSearchParams(location.search).get('id'),group);
}
function repairGroup(){
 const root=document.getElementById('groupRecordSection'),bar=document.querySelector('.group-savebar'),del=document.getElementById('groupDelete');if(bar&&del&&bar.firstElementChild!==del)bar.prepend(del);
 if(!root)return;const top=document.querySelector('#groupContent > .lesson-detail-shortcuts');let links=top||root.querySelector('.group-record-links');if(!links){links=document.createElement('div');links.className='group-record-links';(root.querySelector('.group-section-title')||root.firstElementChild).after(links);}
 for(const [id,label] of [['groupTests',top?'テストの成績を記入':'成績・テスト結果入力'],['groupRecords',top?'カルテ履歴を見る':'この授業のカルテ一覧']]){const a=document.getElementById(id);if(!a)continue;if(a.parentElement!==links)links.append(a);a.classList.add('ws-button');if(a.textContent!==label)a.textContent=label;if(id==='groupTests'){const href='test_results.html?new=1&key='+encodeURIComponent('GROUP:'+new URLSearchParams(location.search).get('id'));if(a.getAttribute('href')!==href)a.setAttribute('href',href);}}
 const build=document.querySelector('.group-build');if(build&&build.textContent!=='更新版 r56')build.textContent='更新版 r56';
}
function previousMeta(j){if(!j.date)return '前回の授業はありません。';const date=new Date(j.date+'T00:00:00Z'),weekday=['日','月','火','水','木','金','土'][date.getUTCDay()];return j.date+'（'+weekday+'）'+(j.endTime?' '+j.endTime+'終了':'');}
function elapsed(box){const end=Date.parse(box.dataset.endedAt);if(!Number.isFinite(end))return;const now=Date.now()+Number(box.dataset.clockOffset||0),hours=Math.floor(Math.abs(now-end)/3600000);box.textContent=(now>=end?'前回の授業終了：':'前回の授業終了まで ')+Math.floor(hours/24)+'日と'+hours%24+'時間'+(now>=end?'前':'');}
const homeworkTabViews=new WeakMap();
document.addEventListener('lesson-subject-changed',e=>{
 for(const box of e.target.querySelectorAll('.recording-previous')){
  const paint=homeworkTabViews.get(box);if(paint)paint();
 }
});
document.addEventListener('lesson-subject-settings-changed',e=>{
 for(const root of e.target.querySelectorAll('[data-recording-context]'))context(root.dataset.recordingContext,root,true);
});
function previousHomework(box,j,key,current){
 const wasOpen=box.dataset.loadedKey===key&&box.querySelector('.recording-homework-postponed')?.open;
 const items=Array.isArray(j.items)?j.items:[];
 const tabScope=()=>box.closest('[data-lesson-subject-key]');
 const activeTab=()=>tabScope()?.dataset.lessonSubjectActive||'';
 const visible=item=>j.completionScope!=='explanation'||(item.subjectTab||'')===activeTab();
 const shown=items.filter(visible),future=(j.upcoming||[]).filter(visible);
 const futureWasOpen=box.querySelector('.recording-homework-upcoming')?.open;
 if(futureWasOpen)box.dataset.subjectUpcomingOpen=key;
 box.innerHTML='<strong>この授業までの宿題・授業／解説の完了</strong>';
 homeworkTabViews.set(box,()=>{if(current())previousHomework(box,j,key,current);});
 if(!shown.length&&!future.length){box.insertAdjacentHTML('beforeend','<p>引き続き取り組む宿題はありません。</p>');return;}
 const pending=document.createElement('div');pending.className='recording-homework-list';
 const complete=document.createElement('details');complete.innerHTML='<summary>授業・解説が完了した宿題</summary>';
 const postponed=document.createElement('details');postponed.className='recording-homework-postponed';postponed.innerHTML='<summary>先送り課題一覧</summary>';const justPostponed=box.dataset.openPostponedFor===key&&items.some(item=>item.id===box.dataset.openPostponedTask&&item.postponed);
 postponed.open=!!(j.openPostponed||wasOpen||justPostponed);
 if(justPostponed){delete box.dataset.openPostponedFor;delete box.dataset.openPostponedTask;}
 const count=shown.filter(item=>item.postponed).length;
 postponed.querySelector('summary').textContent='先送り課題一覧（'+count+'件）';
 complete.hidden=!shown.some(item=>item.checked&&!item.postponed);
 postponed.hidden=!count;box.append(pending,postponed,complete);
 let busy=false;
 const save=async(item,change,control)=>{
  if(busy)return;busy=true;
  if(change.action==='postpone'){box.dataset.openPostponedFor=key;box.dataset.openPostponedTask=item.id;}
  const controls=[...box.querySelectorAll('input,button,select')].filter(el=>!el.disabled);controls.forEach(e=>e.disabled=true);
  box.querySelector('.recording-homework-error')?.remove();
  try{
   const result=await Workspace.api('homework_explanation_api.php',{taskId:item.id,...change,expectedRevision:item.revision});
   if(!current())return;
   // The visibility decision is made on the server; switch rows immediately
   // once it confirms the write, without waiting for the watcher.
   const next={...j,items:items.map(row=>row.id===item.id?{...row,...result.item,subjectTab:row.subjectTab}:row),openPostponed:postponed.open||change.action==='postpone'};
   previousHomework(box,next,key,current);
   const focus=change.action==='postpone'?box.querySelector('.recording-homework-postponed summary'):box.querySelector('[data-homework-task="'+CSS.escape(item.id)+'"]');
   focus?.focus({preventScroll:true});
  }catch(e){
   if(box.dataset.openPostponedFor===key&&box.dataset.openPostponedTask===item.id){delete box.dataset.openPostponedFor;delete box.dataset.openPostponedTask;}
   if(!current())return;
   if(control.type==='checkbox')control.checked=item.checked;
   const error=document.createElement('small');error.className='recording-homework-error';error.setAttribute('role','alert');error.textContent=e.message;box.append(error);
  }finally{busy=false;controls.forEach(e=>e.disabled=false);}
 };
 function classificationSelect(item){
  if(j.completionScope==='explanation'&&!item.checked&&!item.postponed){
   let tabs=[];try{tabs=JSON.parse(tabScope()?.dataset.lessonSubjectOptions||'[]');}catch{}
   if(tabs.length||item.subjectTab){
    const select=document.createElement('select');select.className='ws-button recording-homework-subject';
    select.setAttribute('aria-label',item.text+'の分類先');select.title='科目タブに分類';
    const prior=item.subjectTab||'';
    select.append(new Option('分類：共通',''),...Array.from(new Set([...tabs,...(prior?[prior]:[])])).filter(Boolean).map(label=>new Option('分類：'+label,label)));
    select.value=prior;
    select.oninput=e=>e.stopPropagation();
    select.onchange=async e=>{
     e.stopPropagation();if(busy){select.value=prior;return;}busy=true;const subject=select.value;
     const enabled=[...box.querySelectorAll('input,button,select')].filter(el=>!el.disabled);enabled.forEach(el=>el.disabled=true);
     try{
      const result=await Workspace.api('homework_subject_api.php',{key,taskId:item.id,subject,expected:prior});
      item.subjectTab=result.subject;if(current())previousHomework(box,j,key,current);
     }catch(error){
      if(current()){select.value=prior;const status=document.createElement('small');status.className='recording-homework-error';status.setAttribute('role','alert');status.textContent=error.message;box.querySelector('.recording-homework-error')?.remove();box.append(status);}
     }finally{busy=false;enabled.forEach(el=>el.disabled=false);}
    };
    return select;
   }
  }
 }
 for(const item of shown){
  const row=document.createElement('div');row.className='recording-homework-row';
  const text=Workspace.esc(item.text)+(item.dueDate?'<small>期限：'+Workspace.esc(item.dueDate+(item.dueTime?' '+item.dueTime+'（日本時間）':''))+'</small>':'');
  const label=document.createElement(item.postponed?'div':'label');label.className='recording-homework-item'+(item.checked?' is-checked':'');
  label.innerHTML=(item.postponed?'':'<input type="checkbox" '+(item.checked?'checked ':'')+'data-homework-task="'+Workspace.esc(item.id)+'" data-homework-canonical="'+Workspace.esc(item.id)+'" aria-label="'+Workspace.esc(item.text)+'の授業・解説が完了">')+'<span>'+text+'</span>';
  for(const description of window.HomeworkProvenance?.labels(item.assignmentSources)||[]){
   const meta=document.createElement('small');meta.className='homework-assignment-meta';meta.textContent=description;label.querySelector('span').append(meta);
  }
  row.append(label);
  const input=label.querySelector('input');
  if(input){input.oninput=event=>event.stopPropagation();input.onchange=event=>{event.stopPropagation();save(item,{checked:input.checked},input);};}
  if(item.postponed||(j.canPostpone&&!item.checked)){
   const b=document.createElement('button');b.type='button';b.className='ws-button recording-homework-move';b.textContent=item.postponed?'復活':'先送り';b.setAttribute('aria-label',item.text+'を'+b.textContent);b.onclick=event=>{event.stopPropagation();save(item,{action:item.postponed?'restore':'postpone'},b);};row.append(b);
  }
  const choose=classificationSelect(item);if(choose)row.append(choose);
  const target=item.postponed?postponed:item.checked?complete:pending;
  target.append(row);
  for(const file of item.attachments||[]){const link=document.createElement('a');link.href='student_file_download.php?id='+encodeURIComponent(file.id);link.textContent='資料：'+file.name;link.target='_blank';link.rel='noopener';row.append(link);}
 }
 if(!shown.some(item=>!item.checked&&!item.postponed))pending.textContent='引き続き取り組む宿題はありません。';
 if(future.length){
  const upcoming=document.createElement('details');upcoming.className='recording-homework-upcoming';
  upcoming.open=box.dataset.subjectUpcomingOpen===key;
  upcoming.ontoggle=()=>{if(upcoming.open)box.dataset.subjectUpcomingOpen=key;else if(upcoming.isConnected)delete box.dataset.subjectUpcomingOpen;};
  const summary=document.createElement('summary');summary.textContent='これからの宿題・タブ分類（'+future.length+'件）';upcoming.append(summary);
  for(const item of future){
   const row=document.createElement('div');row.className='recording-homework-row';
   const title=document.createElement('span');title.textContent=item.text;row.append(title);
   const date=item.dueDate||item.targetDate;
   if(date){const due=document.createElement('small');due.textContent='期限：'+date+(item.dueTime?' '+item.dueTime+'（日本時間）':'');title.append(document.createElement('br'),due);}
   const choose=classificationSelect(item);if(choose)row.append(choose);
   upcoming.append(row);
  }
  box.append(upcoming);
 }
 const note=document.createElement('small');note.textContent=j.canPostpone?'授業・解説を終えた宿題は完了にチェック。「先送り」にした宿題は生徒に表示されず、「復活」で元の期限・資料のまま一覧に戻ります。':'授業・解説を終えた宿題は完了にチェックします。未完了は次回にも繰り越します。';box.append(note);
 const meta=document.createElement('small');meta.className='recording-previous-meta';meta.textContent=previousMeta(j);box.append(meta);if(j.endedAt){const e=document.createElement('small');e.className='recording-elapsed';e.dataset.endedAt=j.endedAt;e.dataset.clockOffset=String(Date.parse(j.serverNow)-Date.now());box.append(e);elapsed(e);}
}
const homeworkLoads=new WeakMap();
async function boundedRead(operation){let timer;try{return await Promise.race([operation(),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('応答が時間内に届きませんでした。再試行してください。')),20000);})]);}finally{clearTimeout(timer);}}
async function readHomework(url){const controller=new AbortController();try{return await boundedRead(async()=>{const r=await fetch(url,{cache:'no-store',signal:controller.signal});let j;try{j=await r.json();}catch(e){throw Error('サーバー応答を読み取れません。');}if(!r.ok||!j?.ok||!Array.isArray(j.items))throw Error(j?.error||'宿題の応答が不正です。');return j;});}finally{controller.abort();}}
async function context(key,root,force=false){
 if(!root)return;const pending=homeworkLoads.get(root);if(pending?.key===key&&!pending.homeworkDone){pending.refresh||=force;return pending.promise;}if(!force&&root.dataset.recordingContext===key)return;const load={key,refresh:false,promise:null};homeworkLoads.set(root,load);load.promise=(async()=>{root.dataset.recordingContext=key;const ticket=String(Number(root.dataset.recordingTicket||0)+1);root.dataset.recordingTicket=ticket;const current=()=>root.dataset.recordingContext===key&&root.dataset.recordingTicket===ticket;
 let box=root.querySelector('.recording-previous');if(!box){box=document.createElement('aside');box.className='recording-previous';root.prepend(box);}if(box.dataset.loadedKey!==key)box.textContent='この授業までの宿題を確認中…';
 const testRoot=root.closest?.('.lesson-detail-records')||root;let tests=testRoot.querySelector('.recording-tests');if(!tests){tests=document.createElement('div');tests.className='recording-tests';const existing=testRoot.querySelector('.group-record-links'),karte=testRoot.querySelector('.lesson-detail-karte');if(existing)existing.after(tests);else if(karte)karte.append(tests);else box.after(tests);}
 tests.innerHTML=(root.querySelector('#groupTests')||root.closest('#teacherOpsModal,#modal,#groupContent')?.querySelector('.lesson-detail-shortcuts:not([hidden])')?'':'<a class="ws-button" href="test_results.html?key='+encodeURIComponent(key)+'&new=1">成績・テスト結果入力</a>')+'<span role="status">テストの未報告を確認中…</span>';
 await Promise.allSettled([
  (async()=>{try{const j=await readHomework('lesson_record_api.php?action=previous_homework&key='+encodeURIComponent(key));if(current()){previousHomework(box,j,key,current);box.dataset.loadedKey=key;load.success=true;}}catch(e){if(current()){if(box.dataset.loadedKey!==key)box.replaceChildren();let error=box.querySelector('.recording-homework-error');if(!error){error=document.createElement('div');error.className='recording-homework-error';box.append(error);}error.replaceChildren(document.createTextNode('宿題を取得できませんでした。'+e.message+' '));const retry=document.createElement('button');retry.type='button';retry.textContent='宿題を再試行';retry.onclick=()=>context(key,root,true);error.append(retry);}}})(),
  (async()=>{try{const j=await boundedRead(()=>Workspace.api('test_results_api.php?key='+encodeURIComponent(key)));if(!current())return;const names=new Set(j.items.flatMap(r=>r.pendingStudents||[])),status=tests.querySelector('[role=status]');status.replaceChildren();if(names.size){const link=document.createElement('a');link.href='test_results.html?pending=1&key='+encodeURIComponent(key);link.className='recording-test-warning';link.textContent='テストが未報告の生徒がいます（'+names.size+'名）→ 結果を入力';status.append(link);}else status.textContent='テストの未報告はありません。';}catch(e){if(current())tests.querySelector('[role=status]').textContent='テストの未報告を確認できませんでした。結果一覧で確認してください。';}})()
 ]);
 })().finally(()=>{if(homeworkLoads.get(root)===load){homeworkLoads.delete(root);if(load.refresh&&load.success&&root.dataset.recordingContext===key)context(key,root,true);}});return load.promise;
}
window.RecordingTools={context,repairGroup};let queued=false;const schedule=()=>{if(queued)return;queued=true;requestAnimationFrame(()=>{queued=false;decorate();});};
const boot=()=>{decorate();new MutationObserver(schedule).observe(document.body,{childList:true,attributes:true,attributeFilter:['disabled'],subtree:true});document.addEventListener('input',schedule);document.addEventListener('change',schedule);};
setInterval(()=>{for(const e of document.querySelectorAll('.recording-elapsed'))elapsed(e);},60000);
document.addEventListener('lesson-recording-saved',()=>{for(const e of document.querySelectorAll('[data-recording-context]'))if(e.offsetParent!==null)context(e.dataset.recordingContext,e,true);});
let watchBusy=false,watchTag='',watchDelay=3000,watchTimer=null;
async function watchHomework(){clearTimeout(watchTimer);if(watchBusy)return;if(document.hidden||![...document.querySelectorAll('[data-recording-context]')].some(root=>root.offsetParent!==null)){watchTimer=setTimeout(watchHomework,15000);return;}watchBusy=true;try{const response=await fetch('homework_revision_api.php',{cache:'no-store',headers:watchTag?{'If-None-Match':watchTag}:{}});if(response.status===304)watchDelay=Math.min(15000,watchDelay*1.5);else{const data=await response.json();if(!response.ok||!data.ok||!data.revision)throw Error('更新確認に失敗');if(data.revision!==watchTag){watchTag=data.revision;watchDelay=3000;for(const root of document.querySelectorAll('[data-recording-context]'))if(root.offsetParent!==null)context(root.dataset.recordingContext,root,true);}}}catch(e){watchDelay=Math.min(60000,watchDelay*2);}finally{watchBusy=false;watchTimer=setTimeout(watchHomework,watchDelay);}}
setTimeout(watchHomework,3000);document.addEventListener('visibilitychange',()=>{if(!document.hidden){watchDelay=3000;watchHomework();}});window.addEventListener('online',()=>{watchDelay=3000;watchHomework();});
window.addEventListener('focus',()=>{for(const e of document.querySelectorAll('[data-recording-context]'))if(e.offsetParent!==null)context(e.dataset.recordingContext,e,true);});
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot);else boot();
})();
