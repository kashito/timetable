(()=>{
const esc=Workspace.esc,token=()=>crypto.randomUUID(),slots=[...'①②③④⑤⑥⑦⑧⑨⑩⑪'],returnStateKey='timetable.scheduleReturnView.v1';let active=false;
function dialog(title){let d=document.getElementById('groupScheduleDialog');if(!d){d=document.createElement('dialog');d.id='groupScheduleDialog';d.className='ws-dialog';document.body.appendChild(d);}d.innerHTML=`<div class="ws-dialog-inner"><div class="ws-dialog-head"><h2>${esc(title)}</h2><button class="ws-button" data-cancel>キャンセル</button></div><div class="ws-dialog-body" data-body></div><div class="ws-dialog-foot"><span class="ws-message" role="status" data-message>読み込み中…</span><button class="ws-button primary" data-save disabled>保存</button></div></div>`;return d;}
function scheduleUrl(value){
 if(typeof value!=='string'||!/^(?:schedule_generator\.(?:html|php)|teacher2026summer(?:_vertical)?\.html)(?:\?[^#]*)?$/.test(value))return '';
 const u=new URL(value,location.href);u.pathname=u.pathname.replace(/schedule_generator\.php$/,'schedule_generator.html');
 for(const key of ['openSource','openKey','attendance','task','returnTo'])u.searchParams.delete(key);
 return u.pathname.split('/').pop()+u.search;
}
function origin(){
 const current=scheduleUrl(location.pathname.split('/').pop()+location.search);if(current)return current;
 const explicit=scheduleUrl(new URLSearchParams(location.search).get('returnTo'));if(explicit)return explicit;
 try{const ref=new URL(document.referrer);if(ref.origin===location.origin){const from=scheduleUrl(ref.pathname.split('/').pop()+ref.search);if(from)return from;}}catch(e){}
 try{return scheduleUrl(sessionStorage.getItem('workspace.return'))||'schedule_generator.html';}catch(e){return 'schedule_generator.html';}
}
function currentScheduleTarget(){return scheduleUrl(location.pathname.split('/').pop()+location.search);}
function viewRoot(){return document.getElementById('gridWrap')||document.getElementById('schedule');}
function viewAnchor(root){
 const edge=Math.max(root.getBoundingClientRect().top,parseFloat(getComputedStyle(document.body).getPropertyValue('--workspace-nav-height'))||0,0);
 return [...root.querySelectorAll('.generator-slot[data-date],.teacher-drop-slot[data-date],.day-group[data-date],.event[data-date]')].find(el=>{const r=el.getBoundingClientRect();return r.bottom>edge&&r.top<innerHeight;})||null;
}
function rememberView(target=origin()){
 const page=currentScheduleTarget(),root=viewRoot();if(!page||!root)return null;
 const anchor=viewAnchor(root),state={target:scheduleUrl(target)||page,pageY:window.scrollY,left:root.scrollLeft,createdAt:Date.now(),pending:false};
 if(anchor)state.anchor={date:anchor.dataset.date||'',slot:anchor.dataset.slot||'',room:anchor.dataset.room||'',top:anchor.getBoundingClientRect().top};
 if(document.getElementById('gridWrap')&&window.Generator?.captureDisplay){state.generator=Generator.captureDisplay();const g=window.GeneratorView?.capture();if(g){state.position=g;if(g.anchor)state.anchor={date:g.anchor.date,slot:g.anchor.slot,room:g.anchor.room,top:g.anchor.offset};}}
 try{sessionStorage.setItem(returnStateKey,JSON.stringify(state));}catch(e){}
 return state;
}
function readReturnState(){try{return JSON.parse(sessionStorage.getItem(returnStateKey)||'null');}catch(e){return null;}}
function markReturn(target,kind){
 let state=readReturnState();if(!state||Date.now()-Number(state.createdAt||0)>3600000)state=rememberView(target);
 if(!state)return;state.target=scheduleUrl(target)||state.target;state.pending=true;state.kind=kind;state.createdAt=Date.now();try{sessionStorage.setItem(returnStateKey,JSON.stringify(state));}catch(e){}
}
function restoreRememberedView(){
 const state=readReturnState(),page=currentScheduleTarget(),root=viewRoot();
 if(!state?.pending||!page||!root||Date.now()-Number(state.createdAt||0)>3600000)return false;
 if((scheduleUrl(state.target)||'').split('?')[0]!==page.split('?')[0])return false;
 if(state.kind==='delete'&&state.generator&&page.startsWith('schedule_generator.html'))return false;
 let anchor=null;if(state.anchor)anchor=[...root.querySelectorAll('[data-date]')].find(el=>el.dataset.date===state.anchor.date&&el.dataset.slot===state.anchor.slot&&el.dataset.room===state.anchor.room);
 if(state.anchor&&!anchor){
  if(state.kind!=='delete'||!root.querySelector('.generator-slot'))return false;
  anchor=[...root.querySelectorAll('.generator-slot[data-date]')].find(el=>el.dataset.date===state.anchor.date&&!el.classList.contains('generator-mobile-room-closed'))||null;
 }
 const apply=()=>{window.scrollTo({top:Number(state.pageY)||0,behavior:'instant'});root.scrollLeft=Number(state.left)||0;if(anchor){const delta=anchor.getBoundingClientRect().top-Number(state.anchor.top||0);if(Math.abs(delta)>.5)window.scrollBy({top:delta,behavior:'instant'});}};
 apply();requestAnimationFrame(apply);[100,300,700].forEach(ms=>setTimeout(apply,ms));state.pending=false;try{sessionStorage.setItem(returnStateKey,JSON.stringify(state));}catch(e){}return true;
}
function installReturnRestore(){
 if(!currentScheduleTarget()||generatorDeleteView())return;const tryRestore=()=>restoreRememberedView();
 if(tryRestore())return;const observer=new MutationObserver(()=>{if(tryRestore())observer.disconnect();});observer.observe(document.documentElement,{childList:true,subtree:true});setTimeout(()=>observer.disconnect(),15000);
}
function generatorDeleteView(){
 const state=readReturnState(),page=currentScheduleTarget();
 if(!state?.pending||state.kind!=='delete'||!state.generator||!page?.startsWith('schedule_generator.html')||Date.now()-Number(state.createdAt||0)>3600000)return null;
 if(!scheduleUrl(state.target)?.startsWith('schedule_generator.html'))return null;
 return {generator:state.generator,position:state.position||{top:state.pageY,left:state.left,anchor:state.anchor?{...state.anchor,offset:state.anchor.top}:null}};
}
function finishGeneratorDeleteView(){
 const state=readReturnState();if(!state?.pending||state.kind!=='delete')return;
 state.pending=false;try{sessionStorage.setItem(returnStateKey,JSON.stringify(state));}catch(e){}
}
function returnToSchedule(g,target=origin(),kind){
 const u=new URL(scheduleUrl(target)||origin(),location.href),generator=u.pathname.endsWith('schedule_generator.html'),dateKey=generator?'linkedDate':'date';
 if(!generator||kind!=='delete'){
  if(!u.searchParams.has('date')&&!u.searchParams.has('linkedDate'))u.searchParams.set(dateKey,g.date);
 }
 if(generator&&kind==='delete')u.pathname=u.pathname.replace(/\.html$/,'.php');
 const destination=u.pathname.split('/').pop()+u.search;if(currentScheduleTarget())rememberView(destination);markReturn(destination,kind);location.assign(destination);
}
async function move(sourceKey,target){
 if(active||StaffAuth.user?.role!=='admin')return false;active=true;const d=dialog('連結した授業をまとめて移動'),body=d.querySelector('[data-body]'),msg=d.querySelector('[data-message]'),save=d.querySelector('[data-save]');let busy=false,resolve;const done=new Promise(r=>resolve=r);const close=v=>{if(busy)return;active=false;d.close();resolve(v);};d.querySelector('[data-cancel]').onclick=()=>close(false);d.oncancel=e=>{e.preventDefault();close(false);};d.showModal();
 try{const input={sourceKey,date:Workspace.iso(target.date),slot:target.slot,room:target.room};const plan=await Workspace.api('lesson_group_move_api.php?'+new URLSearchParams(input));
 body.innerHTML=`<p><b>${esc(plan.group.className)}</b> ／ ${esc(plan.group.sources.length)}コマを連結したまま移動します。</p><p>移動前：${esc(plan.group.date)} ${esc(plan.group.slots)} ／ ${esc(plan.group.room)}</p><p>移動先：<b>${esc(input.date)} ${esc(plan.rows.map(r=>r['時間番号']).join(''))}</b> ／ ${esc(plan.rows[0]['教室']||'未設定')}</p><p>${plan.rows.map(r=>`${esc(r['時間番号'])} ${esc(r['開始'])}–${esc(r['終了'])}`).join(' ／ ')}</p><p class="ws-muted">出欠・カルテ・資料・確定・準備状態を引き継ぎます。食事休憩の設定と給与のコマ数も維持します。</p>`;
 save.textContent='連結したまま移動';save.disabled=false;msg.textContent='';const requestId=token();
 save.onclick=async()=>{if(busy)return;busy=true;d.querySelectorAll('button').forEach(b=>b.disabled=true);msg.textContent='移動を保存中…';try{await Workspace.api('lesson_group_move_api.php',{...input,version:plan.version,requestId});busy=false;close(true);}catch(e){msg.textContent=e.message;msg.classList.add('error');busy=false;d.querySelectorAll('button').forEach(b=>b.disabled=false);}};
 }catch(e){msg.textContent=e.message;msg.classList.add('error');}
 return done;
}
async function edit(group){
 if(active||StaffAuth.user?.role!=='admin')return false;active=true;
 const d=dialog('授業を変更'),body=d.querySelector('[data-body]'),msg=d.querySelector('[data-message]'),save=d.querySelector('[data-save]');let busy=false,resolve;const done=new Promise(r=>resolve=r),close=value=>{if(!busy){active=false;d.close();resolve(value);}};
 d.querySelector('[data-cancel]').onclick=()=>close(false);d.oncancel=e=>{e.preventDefault();close(false);};d.showModal();
 try{const sourceKey=group.sources[0],input={sourceKey,date:group.date,slot:group.slots[0],room:group.room},plan=await Workspace.api('lesson_group_move_api.php?'+new URLSearchParams(input));
  const currentRoom=String(group.room??''),rooms=[...new Set(['','青','黄','白','PC','ガラス','緑','自宅可','自由','その他',currentRoom])];
  let customRoomValue='__CUSTOM__';while(rooms.includes(customRoomValue))customRoomValue+='_';
  const payrollValues=[...new Set(plan.rows.map(r=>String(r['給与区分']||'')))],payrollCurrent=payrollValues.length===1?(payrollValues[0]||'名前から判定'):'混在（コマごとに異なります）';
  const payrollField=`<label>給与区分<select name="payrollCategory" aria-describedby="groupPayrollScope"><option value="__KEEP__">変更しない（現在：${esc(payrollCurrent)}）</option>${['','演習','小学生','中学生','高校生','その他'].map(c=>`<option value="${esc(c)}">${esc(c||'名前から判定')}</option>`).join('')}</select></label><p class="ws-muted" id="groupPayrollScope">現在：${plan.rows.map(r=>esc(r['時間番号'])+' '+esc(r['給与区分']||'名前から判定')).join(' ／ ')}。給与区分を選んで保存すると、この連結内の全${group.sources.length}コマに適用します。同名授業の別日のコマには適用しません。「変更しない」は各コマの設定を維持します。</p>`;
  const first=plan.rows[0],last=plan.rows.at(-1),initialStart=first['開始'],initialEnd=last['終了'];
  const textField=(label,name,value,required=false,values=plan.options?.[name]||[])=>`<label>${label}<input name="${name}" maxlength="300" ${required?'required':''} value="${esc(value||'')}" list="groupChoices-${name}"><datalist id="groupChoices-${name}">${values.map(v=>'<option value="'+esc(v)+'"></option>').join('')}</datalist></label>`;
  // A datalist filters by the current text, hiding standard rooms for legacy names such as "未設定".
  // Keep that stored value separate from the empty-room option until another room is explicitly chosen.
  const roomField=`<div class="group-room-choice"><label>教室<select name="room" aria-label="教室">${rooms.map(r=>`<option value="${esc(r)}" ${r===currentRoom?'selected':''}>${esc(r==='未設定'?'未設定（現在の登録名）':r||'未設定')}</option>`).join('')}<option value="${esc(customRoomValue)}">その他（自由入力）</option></select></label><div id="groupRoomCustomEntry" hidden><label>教室名を入力<input id="groupRoomCustom" maxlength="300" autocomplete="off" value="${esc(currentRoom)}"></label></div></div>`;
  const currentClass=String(first['クラス']||group.className||'').trim();
  const classes=[...new Set([currentClass,...(plan.options?.className||[])].map(v=>String(v||'').trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ja'));
  const classField=`<div class="group-class-choice"><label>クラス<select name="className" aria-label="クラス">${classes.map(c=>`<option value="${esc(c)}" ${c===currentClass?'selected':''}>${esc(c)}</option>`).join('')}<option value="">その他（自由入力）</option></select></label><label id="groupClassCustomLabel" hidden>クラス名を入力<input id="groupClassCustom" maxlength="300" autocomplete="off"></label></div>`;
  const typeField=textField('種別','lessonType',first['種別']||'授業',true,[...new Set(['授業','演習','補習','テスト',...(plan.options?.lessonType||[])])]);
  const subjectField=textField('科目','subject',first['科目']||'');
  body.innerHTML=`<form class="group-edit-form" id="groupScheduleForm"><p><b>${esc(group.className)}</b> ／ 連結した全${group.sources.length}コマを一括で変更します。</p><label>日付<input name="date" type="date" required value="${esc(group.date)}"></label><label>時間番号（先頭）<select name="slot">${slots.map(s=>`<option ${s===group.slots[0]?'selected':''}>${s}</option>`).join('')}</select></label>${roomField}${classField}${typeField}${payrollField}<label>担当講師<select name="teacher"><option value="">未設定（管理者）</option>${plan.teachers.map(t=>`<option value="${esc(t)}" ${t===group.teacher?'selected':''}>${esc(t)}</option>`).join('')}</select></label>${subjectField}<label>開始<input name="startTime" type="time" required value="${esc(initialStart)}"></label><label>終了<input name="endTime" type="time" required value="${esc(initialEnd)}"></label><p class="ws-muted">開始・終了は連結全体の時間です。必要に応じて各コマの時刻を調整して指定範囲に収めます。時間番号だけを変えた場合は従来の授業時間のまま移動します。出欠・カルテ・資料は保持します。</p></form>`;
  save.textContent='変更を保存';save.disabled=false;msg.textContent='';let requestId=token();const form=body.querySelector('form'),classSelect=form.elements.className,customClass=form.querySelector('#groupClassCustom'),customLabel=form.querySelector('#groupClassCustomLabel');
  const roomSelect=form.elements.room,customRoom=form.querySelector('#groupRoomCustom'),customRoomEntry=form.querySelector('#groupRoomCustomEntry');
  const syncRoomEntry=()=>{const custom=roomSelect.value===customRoomValue;customRoomEntry.hidden=!custom;customRoom.required=custom;};
  syncRoomEntry();roomSelect.addEventListener('change',()=>{syncRoomEntry();if(!customRoomEntry.hidden)customRoom.focus();});
  const syncClassEntry=()=>{const custom=classSelect.value==='';customLabel.hidden=!custom;customClass.required=custom;};
  syncClassEntry();classSelect.addEventListener('change',()=>{syncClassEntry();if(!customLabel.hidden)customClass.focus();});
  form.onchange=()=>{requestId=token();msg.textContent='';};form.onsubmit=e=>{e.preventDefault();save.click();};
  save.onclick=async()=>{if(busy||!form.reportValidity())return;const fields=Object.fromEntries(new FormData(form)),payload={sourceKey,...fields,version:plan.version,requestId};
   if(fields.room===customRoomValue){payload.room=customRoom.value.trim();if(!payload.room){msg.textContent='教室名を入力するか「未設定」を選んでください。';customRoom.focus();return;}}
   if(fields.className==='')payload.className=customClass.value.trim();
   if(!payload.className){msg.textContent='クラス名を入力してください。';customClass.focus();return;}
   if(payload.payrollCategory==='__KEEP__')delete payload.payrollCategory;
   for(const [field,original] of Object.entries({className:currentClass,lessonType:first['種別']||'授業',subject:first['科目']||''}))if(payload[field]===original)delete payload[field];
   if(payload.startTime===initialStart&&payload.endTime===initialEnd){delete payload.startTime;delete payload.endTime;}
   busy=true;d.querySelectorAll('button,input,select').forEach(b=>b.disabled=true);msg.textContent='保存中…';
   try{await Workspace.api('lesson_group_move_api.php',payload);busy=false;close(true);}
   catch(e){msg.textContent=e.message;msg.classList.add('error');}finally{busy=false;d.querySelectorAll('button,input,select').forEach(b=>b.disabled=false);}
  };
 }catch(e){msg.textContent=e.message;msg.classList.add('error');}
 return done;
}
async function extend(id){
 const returnTarget=origin();
 if(active||StaffAuth.user?.role!=='admin')return;active=true;const d=dialog('コマを追加して連結'),body=d.querySelector('[data-body]'),msg=d.querySelector('[data-message]'),save=d.querySelector('[data-save]');let busy=false;const close=()=>{if(!busy){active=false;d.close();}};d.querySelector('[data-cancel]').onclick=close;d.oncancel=e=>{e.preventDefault();close();};d.showModal();
 try{const plan=await Workspace.api('lesson_group_extend_api.php?id='+encodeURIComponent(id));const choices=[...plan.members.map(row=>({row,existing:true})),...plan.candidates].sort((a,b)=>slots.indexOf(a.row['時間番号'])-slots.indexOf(b.row['時間番号']));
 body.innerHTML=`<p><b>${esc(plan.group.className)}</b> ／ ${esc(plan.group.date)}</p><p>現在の連結の前後に、間が空かないようコマを追加してください。</p><p class="ws-muted">共通カルテは残し、追加コマの本文・宿題を追記します。出欠はコマごとの状態を維持し、元の返信・資料も確認できます。</p>`+choices.map(c=>`<article class="ws-card link-lesson-option"><label class="link-lesson-select"><span class="ws-check"><input type="checkbox" data-extend-source="${esc(c.row._sourceKey)}" ${c.existing?'checked disabled':''}><b>${esc(c.row['時間番号'])} ${esc(c.row['開始'])}–${esc(c.row['終了'])}${c.existing?'（連結済み）':''}</b></span></label></article>`).join('');
 save.textContent='選んだコマを追加して連結';let requestId=token();body.onchange=()=>{requestId=token();save.disabled=!body.querySelector('[data-extend-source]:checked:not(:disabled)');};msg.textContent=plan.candidates.length?'':'追加できる同じ授業がありません。先に前後のコマを配置してください。';
 save.onclick=async()=>{if(busy)return;const sources=[...body.querySelectorAll('[data-extend-source]:checked:not(:disabled)')].map(e=>e.dataset.extendSource);if(!sources.length)return;busy=true;save.disabled=true;msg.textContent='連結を保存中…';try{const j=await Workspace.api('lesson_group_extend_api.php',{id,version:plan.version,sources,requestId});returnToSchedule(j.group,returnTarget);}catch(e){msg.textContent=e.message;msg.classList.add('error');busy=false;save.disabled=false;}};
 }catch(e){msg.textContent=e.message;msg.classList.add('error');}
}
async function lengthen(id){
 const returnTarget=origin();
 if(active||StaffAuth.user?.role!=='admin')return;
 active=true;const d=dialog('後ろへ1コマ延長'),body=d.querySelector('[data-body]'),msg=d.querySelector('[data-message]'),save=d.querySelector('[data-save]');let busy=false;
 const close=()=>{if(!busy){active=false;d.close();}};
 d.querySelector('[data-cancel]').onclick=close;d.oncancel=e=>{e.preventDefault();close();};d.showModal();
 try{
  const plan=await Workspace.api('lesson_group_lengthen_api.php?id='+encodeURIComponent(id)),g=plan.group,r=plan.row,existing=plan.mode==='join',preserve=existing||plan.mode==='recover';
  body.innerHTML=`<p><b>${esc(g.className)}</b> ／ ${esc(g.date)}</p><p><b>${esc(g.slots)} → ${esc(plan.slots)}</b></p><p>${existing?'配置済みの':'次の'} <b>${esc(r['時間番号'])} ${esc(r['開始'])}–${esc(r['終了'])}</b> ${existing?'を連結に取り込み、授業を延長します。':'を新しく作り、連結した授業を延長します。'}</p><p>担当：${esc(g.teacher)} ／ 教室：${esc(g.room||'未設定')}</p><p>終了：${esc(g.end)} → <b>${esc(r['終了'])}</b><br>この連結授業の給与：${esc(g.sources.length)}コマ分 → <b>${esc(g.sources.length+1)}コマ分</b></p><p class="ws-muted">${preserve?'同じ授業の出欠・確定・準備状態を引き継ぎます。カルテ・宿題は共通記録へ追記し、元の返信・資料も残します。授業を二重には作成しません。':'カルテ・宿題は引き続き共通です。追加するコマは未確定・未準備・出欠未記録になります。'}</p>`;
  if(plan.mode==='recover')body.insertAdjacentHTML('beforeend','<p class="ws-panel"><strong>空いたコマに以前の記録が残っています。</strong><br>記録を消さずに連結へ追加します。以前の出欠・準備・確定・資料を引き継ぎ、カルテ・宿題は共通記録へ追記します。</p>');
  body.insertAdjacentHTML('beforeend',`<label class="ws-form">延長後の食事休憩<select id="lengthenMealBreak"><option value="0" ${g.mealBreak?'':'selected'}>なし</option><option value="1" ${g.mealBreak?'selected':''}>あり（途中で食事休憩が入ります）</option></select><small>「あり」にすると、生徒・講師の予定表に食事休憩の案内を表示します。</small></label>`);
  save.textContent='1コマ延長する';save.disabled=false;msg.textContent='';let requestId=token();const meal=body.querySelector('#lengthenMealBreak');meal.onchange=()=>{requestId=token();};
  save.onclick=async()=>{
   if(busy)return;busy=true;d.querySelectorAll('button,input,select').forEach(b=>b.disabled=true);msg.textContent='延長を保存中…';
   try{const result=await Workspace.api('lesson_group_lengthen_api.php',{id,version:plan.version,requestId,mealBreak:meal.value==='1'});returnToSchedule(result.group,returnTarget);}
   catch(e){busy=false;msg.textContent=e.message;msg.classList.add('error');d.querySelectorAll('button,input,select').forEach(b=>b.disabled=false);}
  };
 }catch(e){msg.textContent=e.message;msg.classList.add('error');}
}
async function shorten(id){
 if(active||StaffAuth.user?.role!=='admin')return;active=true;
 const returnTarget=origin(),d=dialog('端の1コマを連結から外す'),body=d.querySelector('[data-body]'),save=d.querySelector('[data-save]'),msg=d.querySelector('[data-message]');let busy=false;
 const close=()=>{if(!busy){active=false;d.close();}};d.querySelector('[data-cancel]').onclick=close;d.oncancel=e=>{e.preventDefault();close();};d.showModal();
 try{
  const plan=await Workspace.api('lesson_group_shorten_api.php?id='+encodeURIComponent(id));
  body.innerHTML=`<p><b>${esc(plan.group.className)}</b> ／ ${esc(plan.group.date)} ／ ${esc(plan.group.slots)}</p><p>連結の端から外すコマを選んでください。外したコマは削除されず、個別の授業に戻ります。</p><div class="link-lesson-list">${plan.choices.map((choice,i)=>`<label class="ws-card link-lesson-option"><span class="link-lesson-select"><input type="radio" name="shortenSource" value="${esc(choice.source)}" ${i===plan.choices.length-1?'checked':''}><b>${esc(choice.slot)} ${esc(choice.start)}–${esc(choice.end)}</b><span>を連結から外す</span></span></label>`).join('')}</div><p class="ws-muted">共通カルテ・出欠・給与の記録は保持されます。</p>`;
  save.textContent='選んだコマを外す';save.disabled=false;msg.textContent='';let requestId=token();body.onchange=()=>{requestId=token();};
  save.onclick=async()=>{if(busy)return;const source=body.querySelector('[name="shortenSource"]:checked')?.value;if(!source)return;busy=true;save.disabled=true;msg.textContent='短縮を保存中…';try{const result=await Workspace.api('lesson_group_shorten_api.php',{id,version:plan.version,source,requestId});returnToSchedule(result.group,returnTarget);}catch(e){msg.textContent=e.message;msg.classList.add('error');busy=false;save.disabled=false;}};
 }catch(e){msg.textContent=e.message;msg.classList.add('error');save.hidden=true;}
}
window.GroupScheduleActions={move,edit,extend,lengthen,shorten,origin,returnToSchedule,rememberView,restoreRememberedView,generatorDeleteView,finishGeneratorDeleteView};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',installReturnRestore,{once:true});else installReturnRestore();
})();
