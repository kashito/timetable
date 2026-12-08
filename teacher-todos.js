(()=>{'use strict';
const root=document.getElementById('sharedTodoList');if(!root)return;
const todo=!!document.getElementById('sharedTodoList'),esc=Workspace.esc;
const date=v=>v?new Date(v).toLocaleString('ja-JP',{timeZone:'Asia/Tokyo'}):'記録なし';
const day=v=>v?new Date(v).toLocaleDateString('sv-SE',{timeZone:'Asia/Tokyo'}):'';
let data=null,busy=false,ticket=0,started=false,admin=false,storageKey='', assignees=[], pendingAssignee='';
let editing=null;
const params=new URLSearchParams(location.search);
const $=id=>root.querySelector('#'+id),filterIds=['snFind','snAssignee','snState','snFrom','snUntil','snOrder'];
function remember(){try{sessionStorage.setItem(storageKey,JSON.stringify(Object.fromEntries(filterIds.map(id=>[id,$(id).value]))));}catch(e){}}
function restore(){try{const saved=JSON.parse(sessionStorage.getItem(storageKey)||'{}');for(const id of filterIds)if(typeof saved[id]==='string'){if(id==='snAssignee'&&admin){pendingAssignee=saved[id];continue;}$(id).value=saved[id];if($(id).tagName==='SELECT'&&$(id).selectedIndex<0)$(id).selectedIndex=0;}}catch(e){}}
function selected(){
 const q=$('snFind').value.trim().toLocaleLowerCase(),from=$('snFrom').value,until=$('snUntil').value,assignee=$('snAssignee').value,status=$('snState').value;
 $('snPeriodError').textContent=from&&until&&from>until?'終了日は開始日以降にしてください。':'';
 if(from&&until&&from>until)return [];
 return data.items.filter(r=>(!todo||r.todo)&&(assignee==='all'||(assignee==='unassigned'?!(r.recipientIds||[]).length:(r.recipientIds||[]).includes(assignee)))&&(!q||[r.text,r.className,r.author,...(r.assignees||[]).map(a=>a.name),r.lessonDetail?.subject].join(' ').toLocaleLowerCase().includes(q))&&(!from||day(r.createdAt)>=from)&&(!until||day(r.createdAt)&&day(r.createdAt)<=until)&&(status==='all'||status==='done'&&r.done||status==='open'&&!r.done||status==='unread'&&r.unread)).sort((a,b)=>($('snOrder').value==='asc'?1:-1)*((status==='done'?a.doneAt||a.createdAt||'':a.createdAt||'').localeCompare(status==='done'?b.doneAt||b.createdAt||'':b.createdAt||'')||a.id.localeCompare(b.id)));
}
function lessonLink(r){
 if(!todo)return `<a class="ws-button" href="${esc(Workspace.classLink(r.className))}">この授業の予定</a>`;
 const link=r.lessonDetail;
 if(!link)return `<p class="shared-note-meta">対応する授業日程がありません。</p><a class="ws-button" href="${esc(Workspace.classLink(r.className))}">授業の予定を確認</a>`;
 return `<a class="ws-button primary sn-detail-link" href="${esc(link.url)}">授業詳細へ →<small>${link.relation==='upcoming'?'次回・実施中':'直近'} ${esc(link.date)} ${esc(link.slots)}${link.subject?' · '+esc(link.subject):''}</small></a>`;
}
function notice(r){
 if(!admin||!r.todoNotice)return '';
 const message={accepted:'メール送信受付済み（受信は未確認）',failed:'メール送信失敗',disabled:'メール通知は未設定',unknown:'メール送信結果を確認できませんでした'}[r.todoNotice.status];
 return message?'<p class="shared-note-meta sn-mail-result">'+message+'</p>':'';
}
function configureAssignees(staff){
 const old=pendingAssignee||$('snAssignee').value;pendingAssignee='';
 const map=new Map(staff.map(u=>[u.id,u.name]));for(const r of data.items)for(const a of r.assignees||[])if(!map.has(a.id))map.set(a.id,a.name);
 assignees=[...map].map(([id,name])=>({id,name})).sort((a,b)=>a.name.localeCompare(b.name,'ja'));
 if(data.items.some(r=>!(r.recipientIds||[]).length))assignees.push({id:'unassigned',name:'担当指定なし'});
 const sel=$('snAssignee');sel.innerHTML='<option value="all">全担当</option>'+assignees.map(a=>'<option value="'+esc(a.id)+'">'+esc(a.id===StaffAuth.user.id?a.name+'（自分）':a.name)+'</option>').join('');
 sel.value=old;if(sel.selectedIndex<0)sel.value='all';
}
const matches=(r,id)=>id==='all'||(id==='unassigned'?!(r.recipientIds||[]).length:(r.recipientIds||[]).includes(id));
function draw(){
 if(!data)return;const rows=selected();$('snCount').textContent='表示 '+rows.length+'件';
 const assignee=$('snAssignee').value, count=id=>data.items.filter(r=>r.todo&&matches(r,id));
 const scope=count(assignee), who=admin?$('snAssignee').selectedOptions[0]?.textContent:'自分の担当';
 $('snPending').textContent=who+' · 未完了 '+scope.filter(r=>!r.done).length+'件 ／ 完了 '+scope.filter(r=>r.done).length+'件';
 if(admin){
  const active=document.activeElement?.dataset.snStaff;
  $('snSummary').innerHTML=[{id:'all',name:'全担当'},...assignees].map(a=>{
   const list=count(a.id), done=list.filter(r=>r.done).length;return '<button type="button" data-sn-staff="'+esc(a.id)+'" aria-pressed="'+(a.id===assignee)+'"><strong>'+esc(a.name)+'</strong><small>未完了 '+(list.length-done)+' ／ 完了 '+done+'</small></button>';
  }).join('');
  if(active)Array.from($('snSummary').querySelectorAll('button')).find(b=>b.dataset.snStaff===active)?.focus();
 }
 $('snCards').innerHTML=rows.map(r=>`<article class="shared-note ${r.todo?'is-todo':''} ${r.done?'is-done':''}" data-sn-id="${esc(r.id)}"><div class="sn-card-heading"><h2>${esc(r.className)}</h2><span class="sn-state">${r.done?'完了':r.todo?'TODO':'共有メモ'}</span>${r.unread?'<b class="sn-unread">未読</b>':''}</div><p class="shared-note-text">${SharedNoteView.linkedText(r.text)}</p><p class="shared-note-meta">担当：${esc((r.assignees||[]).map(a=>a.name).join('・')||'以前のメモ（担当指定なし）')}<br>${esc(r.author||'記録なし')} ／ ${esc(date(r.createdAt))}<br>最終編集：${r.editedAt?esc(date(r.editedAt)):'未編集'}</p>${r.done?'<p class="shared-note-completed">'+(r.todo?'完了':'非表示')+'：'+esc(r.doneBy)+' ／ '+esc(date(r.doneAt))+'</p>':''}${notice(r)}<div class="shared-note-actions sn-primary-actions">${lessonLink(r)}${admin&&r.todo?'<button type="button" class="ws-button" data-sn-action="editTodo">編集</button>':''}${r.todo?'<button type="button" class="ws-button" data-sn-action="done" '+(r.canComplete?'':'disabled data-sn-readonly')+'>'+(r.done?'未完了に戻す':'✓ 完了にする')+'</button>':''}</div><details class="sn-other-actions"><summary>確認・コピー・履歴</summary><div class="shared-note-actions">${r.unread?'<button type="button" class="ws-button" data-sn-action="read">確認しました</button>':''}<button type="button" class="ws-button shared-note-copy" data-sn-action="copy">本文をコピー</button></div>${(r.completionHistory||[]).length?'<div class="shared-note-history">'+r.completionHistory.map(h=>'<p>'+esc(h.by)+' ／ '+esc(date(h.at))+' ／ '+(h.done?'完了・非表示':'未完了・再表示')+'</p>').join('')+'</div>':''}</details></article>`).join('')||'<p class="sn-empty">'+(todo&&$('snState').value==='open'?'この条件の未完了TODOはありません。':'条件に合う'+(todo?'TODO':'共有メモ')+'はありません。')+'</p>';
}
async function load(){
 if(!started||busy||editing)return false;const seq=++ticket;$('snMessage').textContent='読み込み中…';
 try{
  const scope=admin?'all':'mine';
  const j=await Workspace.api(todo?'shared_notes_api.php?todos=1&scope='+scope:'shared_notes_api.php?inbox=1');if(seq!==ticket)return false;
  if(!Array.isArray(j.items))throw Error('一覧の応答を確認できませんでした。');
  data=j;if(admin)configureAssignees(j.staff||[]);$('snMessage').textContent='';draw();return true;
 }catch(e){if(seq===ticket)$('snMessage').textContent='読み込めませんでした。再読み込みしてください：'+e.message;return false;}
}
StaffAuth.ready.then(async({user})=>{
 if(!user)return;await Workspace.ready;root.hidden=false;started=true;admin=user.role==='admin';storageKey='shared-todos.filters.v2.'+user.id+'.'+(params.get('scope')==='mine'?'mine':'overview');
 if(admin){document.title='先生別ToDo管理';document.getElementById('snPageTitle').textContent='先生別ToDo管理';document.getElementById('snPageIntro').textContent='先生別に未完了・完了済みのToDoを確認できます。各ToDoの「編集」から本文を変更できます。複数担当のToDoの完了状態は共通です。';}
 root.innerHTML=`${todo?'<p id="snOwner" class="sn-owner">'+esc(user.name)+(admin?'さん · 管理者ビュー':'さんのTODO · 科目・授業をまとめて確認')+'</p>':'<h2>自分宛ての先生共有メモ</h2><p>新しい共有メモを確認できます。<a href="shared_todos.html">TODO一覧へ</a></p>'}<p id="snPending" class="sn-pending" aria-live="polite"></p>${admin?'<div id="snSummary" class="sn-summary" aria-label="先生別のToDo件数"></div>':''}<div class="ws-controls sn-main-controls"><label>検索<input id="snFind" type="search" placeholder="授業・科目・内容"></label><label>状態<select id="snState">${todo?'':'<option value="unread">未読</option>'}<option value="open">未完了</option><option value="done">完了済み</option><option value="all">すべて</option></select></label>${admin?'<label>担当<select id="snAssignee"><option value="all">全担当</option></select></label>':''}<button id="snReload" type="button" class="ws-button">再読み込み</button></div><details class="sn-filters"><summary>絞り込み・並び順</summary><div class="ws-controls"> ${admin?'':'<select id="snAssignee" hidden><option value="'+esc(user.id)+'">自分の担当</option></select>'}<label>投稿日から<input id="snFrom" type="date"></label><label>投稿日まで<input id="snUntil" type="date"></label><label>並び順<select id="snOrder"><option value="asc">古い順</option><option value="desc" ${todo?'':'selected'}>新しい順</option></select></label></div><p id="snPeriodError" role="status"></p></details><p id="snMessage" class="ws-message" role="status"></p><p id="snCount" aria-live="polite"></p>${admin?`<details id="snNoticeBox" class="sn-filters"><summary>完了メールの設定</summary><form id="snNoticeForm" hidden><p>先生が未完了から完了に切り替えたとき、管理者向けに完了時刻と一覧へのリンクだけを送ります。メールが届かなくても、ToDoは完了として保存されます。</p><div class="ws-controls"><label>通知先<input id="snEmail" type="email" maxlength="254" autocomplete="off"></label><label>送信元（任意）<input id="snFromEmail" type="email" maxlength="254" autocomplete="off"></label><button class="ws-button" type="submit">通知先を保存</button></div><p class="ws-muted">通知先を空欄で保存すると通知は停止します。</p></form><p id="snSettingsMessage" class="ws-message" role="status"></p></details>`:''}<div id="snCards" class="sn-cards"></div>${admin?`<dialog id="snEditDialog" class="sn-edit-dialog" aria-labelledby="snEditTitle"><form id="snEditForm"><h2 id="snEditTitle">ToDoを編集</h2><p id="snEditClass" class="shared-note-meta"></p><label for="snEditText">本文</label><textarea id="snEditText" rows="6" required></textarea><p id="snEditMessage" class="ws-message" role="status"></p><div class="shared-note-actions"><button type="button" class="ws-button" id="snEditCancel">キャンセル</button><button type="submit" class="ws-button primary" id="snEditSave">保存</button></div></form></dialog>`:''}`;
 restore();
 if(admin){
  const dialog=$('snEditDialog'),editor=$('snEditText'),editMsg=$('snEditMessage');
  const closeEditor=()=>{editing=null;dialog.close();};
  $('snEditCancel').onclick=closeEditor;
  dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault();});
  dialog.addEventListener('close',()=>{if(!dialog.open)editing=null;});
  $('snEditForm').onsubmit=async e=>{
   e.preventDefault();if(!editing||busy)return;
   const {id,className,version}=editing,text=editor.value.trim();
   if(!text){editMsg.textContent='本文を入力してください。';editor.focus();return;}
   busy=true;++ticket;editor.readOnly=true;$('snEditSave').disabled=$('snEditCancel').disabled=true;
   editMsg.textContent='保存中…';
   try{
    const j=await Workspace.api('shared_notes_api.php',{action:'editTodo',className,id,version,text});
    if(j.note?.id!==id||typeof j.changed!=='boolean')throw Error('保存結果の応答を確認できませんでした。');
    data.items=data.items.map(r=>r.id===id?{...r,...j.note}:r);
    closeEditor();draw();
    Array.from($('snCards').querySelectorAll('[data-sn-id]')).find(card=>card.dataset.snId===id)?.querySelector('[data-sn-action="editTodo"]')?.focus();
    $('snMessage').textContent=j.changed?'ToDoを保存しました。':'変更はありません。';
    if(j.changed)document.dispatchEvent(new CustomEvent('shared-notes-changed',{detail:{source:'teacher-todos'}}));
   }catch(err){editMsg.textContent='保存できませんでした。入力は残っています：'+err.message;}
   finally{busy=false;editor.readOnly=false;$('snEditSave').disabled=$('snEditCancel').disabled=false;}
  };
  if(params.get('scope')==='mine')pendingAssignee=user.id;
  if(params.get('status')==='done'){pendingAssignee='all';$('snState').value='done';$('snFind').value=$('snFrom').value=$('snUntil').value='';}
  $('snSummary').onclick=e=>{const button=e.target.closest('[data-sn-staff]');if(!button)return;$('snAssignee').value=button.dataset.snStaff;remember();draw();};
  const box=$('snNoticeBox'), form=$('snNoticeForm'), msg=$('snSettingsMessage');let loaded=false, saving=false;
  const settingsUrl='shared_notes_api.php?todoNoticeSettings=1';
  box.ontoggle=async()=>{if(!box.open||loaded)return;msg.textContent='読み込み中…';try{const {settings}=await Workspace.api(settingsUrl);$('snEmail').value=settings.email;$('snFromEmail').value=settings.from;form.hidden=false;loaded=true;msg.textContent=settings.email?'メール通知：設定済み':'メール通知：未設定';}catch(e){msg.textContent='通知設定を読み込めませんでした。設定を開き直してください。';}};
  form.onsubmit=async e=>{e.preventDefault();if(saving||!loaded)return;saving=true;try{const {settings}=await Workspace.api(settingsUrl,{email:$('snEmail').value,from:$('snFromEmail').value});msg.textContent=settings.email?'通知先を保存しました。':'メール通知を停止しました。';}catch(e){msg.textContent='通知設定を保存できませんでした：'+e.message;}finally{saving=false;}};
 }
 for(const id of filterIds)$(id).oninput=()=>{remember();draw();};$('snReload').onclick=load;
 $('snCards').onclick=async e=>{
  const button=e.target.closest('[data-sn-action]');if(!button||busy)return;const item=data.items.find(r=>r.id===button.closest('[data-sn-id]').dataset.snId);if(!item)return;
  if(button.dataset.snAction==='editTodo'){
   if(!admin||editing||!item.todo)return;
   editing=item;++ticket;$('snMessage').textContent='';$('snEditClass').textContent=item.className;
   $('snEditText').value=item.text;$('snEditMessage').textContent='';$('snEditDialog').showModal();$('snEditText').focus();return;
  }
  if(button.dataset.snAction==='copy'){try{await SharedNoteView.copy(item.text);$('snMessage').textContent='本文をコピーしました。';}catch(err){$('snMessage').textContent='コピーできませんでした。本文を選択してコピーしてください。';}return;}
  busy=true;++ticket;root.querySelectorAll('button,input,select').forEach(x=>x.disabled=true);$('snMessage').textContent='保存中…';
  try{await Workspace.api('shared_notes_api.php',{action:button.dataset.snAction,className:item.className,id:item.id,version:item.version,done:!item.done});busy=false;const refreshed=await load();if(refreshed)$('snMessage').textContent='保存しました。';document.dispatchEvent(new CustomEvent('shared-notes-changed',{detail:{source:'teacher-todos'}}));Workspace.refreshRequestNotices();}
  catch(err){$('snMessage').textContent='保存結果を確認してください：'+err.message;}
  finally{busy=false;root.querySelectorAll('button,input,select').forEach(x=>x.disabled=x.hasAttribute('data-sn-readonly'));}
 };load();
}).catch(e=>{root.hidden=false;root.textContent='TODOを読み込めませんでした。ページを再読み込みしてください：'+e.message;});
window.addEventListener('pageshow',load);window.addEventListener('focus',load);document.addEventListener('shared-notes-changed',e=>{if(!busy&&e.detail?.source!=='teacher-todos')load();});document.addEventListener('visibilitychange',()=>{if(!document.hidden)load();});setInterval(()=>{if(!document.hidden)load();},60000);
})();
