(()=>{
const $=id=>document.getElementById(id),esc=Workspace.esc;let classes=[],version='';
function message(text,error=false){$('classManageMessage').textContent=text;$('classManageMessage').classList.toggle('error',error);}
let countRange=null;
const periodFrom=$('classPeriodFrom'),periodTo=$('classPeriodTo'),periodStatus=$('classPeriodStatus');
const periodStorageKey='timetable.classManagement.period';
function currentMonth(){
 const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 const [year,month]=today.split('-').map(Number),prefix=today.slice(0,7);
 const last=new Date(Date.UTC(year,month,0)).getUTCDate();
 return [prefix+'-01',prefix+'-'+String(last).padStart(2,'0')];
}
function rememberedPeriod(){
 try{
  const saved=JSON.parse(localStorage.getItem(periodStorageKey));
  if(Array.isArray(saved)&&saved.length===2){
   const [from,to]=saved;
   if(from===''&&to==='')return saved;
   const validDate=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
   if(validDate(from)&&validDate(to)&&from<=to)return saved;
  }
 }catch{}
 return currentMonth();
}
function plannedCount(c){
 if(!countRange)return c.lessons;
 if(!c.lessonDays||typeof c.lessonDays!=='object')return '—';
 return Object.entries(c.lessonDays).reduce((sum,[date,count])=>date>=countRange[0]&&date<=countRange[1]?sum+count:sum,0);
}
function selectPeriod(remember=true){
 const from=periodFrom.value,to=periodTo.value;
 const orderError=from&&to&&from>to,formatError=[periodFrom,periodTo].some(i=>i.validity.badInput);
 const missing=(!from)!==(!to);
 const error=formatError?'有効な日付を入力してください。':missing?'開始日と終了日の両方を入力してください。':orderError?'終了日は開始日以降を指定してください。':'';
 periodFrom.setAttribute('aria-invalid',String(Boolean(formatError||orderError||(missing&&!from))));
 periodTo.setAttribute('aria-invalid',String(Boolean(formatError||orderError||(missing&&!to))));
 periodStatus.classList.toggle('error',Boolean(error));
 if(error){
  periodStatus.textContent=error+' 表示中のコマ数は変更していません。';
  return;
 }
 countRange=from&&to?[from,to]:null;
 if(remember){try{localStorage.setItem(periodStorageKey,JSON.stringify([from,to]));}catch{}}
 periodStatus.textContent=countRange?from.replaceAll('-','/')+' ～ '+to.replaceAll('-','/')+' の登録コマを集計（開始日・終了日を含む）':'全期間の登録コマを集計';
 render();
}
function setPeriod(from='',to='',remember=true){periodFrom.value=from;periodTo.value=to;selectPeriod(remember);}
function render(){const q=$('classManageSearch').value.trim(),show=$('classManageHidden').checked;
 const visible=classes.filter(c=>(show||!c.hidden)&&c.name.includes(q))
  .map(c=>({c,count:plannedCount(c)}))
  .sort((a,b)=>(Number.isFinite(b.count)?b.count:-1)-(Number.isFinite(a.count)?a.count:-1)||a.c.name.localeCompare(b.c.name,'ja'));
 $('classManageList').innerHTML=visible.map(({c,count})=>`<article class="directory-row${c.hidden?' is-hidden':''}${count>0?' has-planned-lessons':''}"><div class="directory-info"><p class="directory-name">${esc(c.name)}${c.hidden?'<span class="directory-badge">選択肢で非表示</span>':''}</p><span class="ws-muted">参加生徒 ${new Set(Workspace.roster(c.name,Workspace.today()).map(r=>r['生徒名'])).size}人 / 授業予定 <span class="class-planned-count">${count}</span>コマ</span></div><div class="directory-actions"><a class="ws-button" href="${Workspace.classLink(c.name)}">予定一覧</a><button class="ws-button" data-manage-class="${esc(c.name)}">参加生徒</button><button class="ws-button" data-class-action="rename" data-class-name="${esc(c.name)}">名前を変更</button><button class="ws-button" data-class-action="clone" data-class-name="${esc(c.name)}">複製して編集</button><button class="ws-button" data-class-action="visibility" data-class-name="${esc(c.name)}" aria-label="${esc(c.name)}を${c.hidden?'再表示':'非表示'}">${c.hidden?'再表示':'非表示'}</button><button class="ws-button" data-class-action="delete" data-class-name="${esc(c.name)}" aria-label="${esc(c.name)}を削除">削除</button></div></article>`).join('')||'<p class="directory-empty">該当するクラスはいません。</p>';
}
async function classApi(payload){
 const response=await fetch('class_manage_api.php',payload?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)}:{cache:'no-store'});
 const data=await response.json().catch(()=>null);
 if(!data||typeof data!=='object'){
  throw new Error(response.status===401?'管理者としてログインし直してください。':'クラス管理の応答を読み取れませんでした。時間をおいて再読み込みしてください。');
 }
 if(!response.ok||!data.ok)throw new Error(data.error||'クラス管理を更新できませんでした。');
 return data;
}
async function reload(){try{await Workspace.refresh();}catch(e){if(e instanceof SyntaxError)throw new Error('参加生徒の情報を読み込めませんでした。時間をおいて再読み込みしてください。');throw e;}const j=await classApi();classes=(j.classes||[]).sort((a,b)=>a.name.localeCompare(b.name,'ja'));version=j.version;render();}
async function edit(action,source){
 try{await reload();}catch(e){message(e.message,true);return;}
 const draftVersion=version,d=$('classEditDialog'),create=action==='create',clone=action==='clone',members=create||clone;let date=Workspace.today(),selected=new Set(create?[]:Workspace.roster(source,date).map(r=>r['生徒名'])),busy=false;
 const names=[...new Set(Workspace.students.map(r=>r['生徒名']).filter(n=>n&&!Workspace.hiddenStudent(n)))].sort((a,b)=>a.localeCompare(b,'ja'));
 d.innerHTML=`<div class="ws-dialog-inner"><div class="ws-dialog-head"><h2>${create?'新しいクラスを作成':clone?'複製して編集・追加':'クラス名を変更'}</h2><button class="ws-button" id="classEditCancel">キャンセル</button></div><div class="ws-dialog-body">${create?'':'<p>元のクラス：<b>'+esc(source)+'</b></p>'}<label class="ws-form">${members?'追加する':'新しい'}クラス名<input type="text" id="classEditName" value="${esc(create?'':clone?source+'（コピー）':source)}" maxlength="100"></label>${members?`<label class="ws-form">参加開始日<input id="classEditDate" type="date" value="${date}"></label><p class="ws-muted">${create?'参加生徒を選んでください。生徒を選ばずにクラスだけ作成することもできます。':date+'現在の参加生徒をコピーしました。チェックを外したり、生徒を追加してから保存できます。'}</p><div class="ws-controls"><input type="search" id="classEditSearch" aria-label="生徒名で検索" placeholder="生徒名で検索"></div><div id="classEditRoster" class="directory-roster"></div><div class="ws-controls"><input id="classEditNewMember" type="text" placeholder="新しい生徒名" aria-label="新しい生徒名"><button class="ws-button" id="classEditAddMember">候補に追加</button></div><p class="ws-muted">${create?'授業予定は、作成後にコマ生成から配置してください。':'授業予定・出席・カルテ・準備済み・固定状態は複製しません。'}</p>`:'<p class="ws-panel">このクラスのすべての授業予定と、過去の出席・カルテも新しいクラス名で表示します。記録の内容と授業日時は引き継ぎます。</p>'}</div><div class="ws-dialog-foot"><span id="classEditMessage" class="ws-message" role="status"></span><button id="classEditSave" class="ws-button primary">${create?'クラスを作成':clone?'編集した内容でクラスを追加':'クラス名を変更して保存'}</button></div></div>`;
 function roster(){if(!members)return;const q=$('classEditSearch').value;$('classEditRoster').innerHTML=names.filter(n=>n.includes(q)).map(n=>`<label class="ws-check"><input type="checkbox" data-draft-member="${esc(n)}" ${selected.has(n)?'checked':''}><span>${esc(n)}</span></label>`).join('')||'<p class="ws-muted">候補がありません。生徒名を追加できます。</p>';}
 $('classEditCancel').onclick=()=>{if(!busy)d.close();};d.oncancel=e=>{if(busy)e.preventDefault();};
 if(members){$('classEditSearch').oninput=roster;$('classEditRoster').onchange=e=>{const n=e.target.dataset.draftMember;if(n)e.target.checked?selected.add(n):selected.delete(n);};$('classEditDate').onchange=e=>date=e.target.value;$('classEditAddMember').onclick=()=>{const n=$('classEditNewMember').value.trim();if(!n)return;if(Workspace.hiddenStudent(n)){$('classEditMessage').textContent='この生徒は非表示です。生徒管理で表示に戻してから追加してください。';return;}if(!names.includes(n))names.push(n);selected.add(n);$('classEditNewMember').value='';$('classEditSearch').value='';roster();};roster();}
 $('classEditSave').onclick=async()=>{
  if(busy)return;const name=$('classEditName').value.trim();if(!name||name===source){$('classEditMessage').textContent=create?'クラス名を入力してください。':'元のクラスとは異なる名前を入力してください。';return;}
  busy=true;d.querySelectorAll('button,input').forEach(el=>el.disabled=true);$('classEditMessage').textContent='保存中…';
  try{await classApi({action,sourceClass:source,name,version:draftVersion,...(members?{date,names:[...selected]}:{})});d.close();await reload();message(members?`${name}を追加しました。コマ生成で授業を配置できます。`:`${source}を${name}に変更しました。`);}
  catch(e){$('classEditMessage').textContent=e.message;$('classEditMessage').classList.add('error');}
  finally{busy=false;d.querySelectorAll('button,input').forEach(el=>el.disabled=false);}
 };
 d.showModal();$('classEditName').focus();$('classEditName').select();
}
function manage(action,c){
 const d=$('classEditDialog'),deleting=action==='delete',hide=!c.hidden,draftVersion=version;
 const heading=deleting?'クラスを削除':hide?'クラスを非表示':'クラスを再表示';
 const reason=deleting?c.deleteReason:'';
 const note=reason?reason+' 一覧を整理するには「非表示」を使ってください。':
  deleting?'このクラスを一覧とコマ生成の候補から削除します。':'既存の授業予定・出欠・カルテは変わりません。'+(hide?'クラス管理の「非表示のクラスも表示」から再表示できます。':'コマ生成のクラス選択肢にも戻ります。');
 d.innerHTML=`<div class="ws-dialog-inner"><div class="ws-dialog-head"><h2>${heading}</h2></div><div class="ws-dialog-body"><p><b>${esc(c.name)}</b></p><p>${esc(note)}</p></div><div class="ws-dialog-foot"><span class="ws-message" id="classActionStatus" role="status"></span><button class="ws-button" id="classActionCancel">${reason?'閉じる':'キャンセル'}</button>${reason?'':`<button class="ws-button ${deleting?'':'primary'}" id="classActionSave">${deleting?'削除する':hide?'非表示にする':'再表示する'}</button>`}</div></div>`;
 let busy=false;
 $('classActionCancel').onclick=()=>{if(!busy)d.close();};
 d.oncancel=e=>{if(busy)e.preventDefault();};
 if(!reason)$('classActionSave').onclick=async()=>{
  if(busy)return;busy=true;d.querySelectorAll('button').forEach(el=>el.disabled=true);
  $('classActionStatus').textContent='保存中…';
  try{
   await classApi({action,sourceClass:c.name,version:draftVersion,...(deleting?{confirmed:true}:{hidden:hide})});
   d.close();
   try{await reload();message(`${c.name}を${deleting?'削除':hide?'非表示に':'再表示'}しました。`);}
   catch{message('変更は保存しました。一覧を再読み込みしてください。',true);}
  }catch(e){$('classActionStatus').textContent=e.message;$('classActionStatus').classList.add('error');}
  finally{busy=false;d.querySelectorAll('button').forEach(el=>el.disabled=false);}
 };
 d.showModal();$('classActionCancel').focus();
}
periodFrom.addEventListener('change',()=>selectPeriod());
periodTo.addEventListener('change',()=>selectPeriod());
$('classPeriodMonth').onclick=()=>setPeriod(...currentMonth());
$('classPeriodAll').onclick=()=>setPeriod();
setPeriod(...rememberedPeriod(),false);
$('classManageCreate').onclick=()=>edit('create','');
$('classManageSearch').oninput=render;$('classManageHidden').onchange=render;$('classManageReload').onclick=()=>reload().then(()=>message('')).catch(e=>message(e.message,true));
$('classManageList').onclick=e=>{const b=e.target.closest('[data-class-action]');if(!b)return;const {classAction:action,className:name}=b.dataset;const c=classes.find(row=>row.name===name);if(!c)return;if(action==='visibility'||action==='delete')manage(action,c);else edit(action,name);};
document.addEventListener('roster-updated',()=>reload().catch(e=>message(e.message,true)));
StaffAuth.ready.then(async j=>{if(j.user?.role!=='admin'){message('クラス管理は管理者が操作します。',true);return;}$('classManagePanel').hidden=false;await reload();}).catch(e=>message(e.message,true));
})();
