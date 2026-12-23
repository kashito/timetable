(()=>{'use strict';
const sessions=new Map(), mounts=new WeakMap();
const pendingDrafts=()=>[...sessions.values()].some(s=>[...s.drafts.values()].some(d=>d.dirty));
window.addEventListener('beforeunload',e=>{if(pendingDrafts()){e.preventDefault();e.returnValue='';}});
const node=(tag,label,cls)=>{const x=document.createElement(tag);if(label)x.textContent=label;if(cls)x.className=cls;return x;};
const button=(label,handler)=>{const b=node('button',label,'ws-button');b.type='button';b.onclick=handler;return b;};
async function api(key,fields=null,subject=''){
 const url='lesson_subject_api.php'+(fields?'':'?'+new URLSearchParams({key,...(subject?{subject}:{})}));
 const response=await fetch(url,fields?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({key,...fields})}:{cache:'no-store'});
 const data=await response.json().catch(()=>null);
 if(!response.ok||!data?.ok){const e=new Error(data?.error||'科目タブを読み込めませんでした。もう一度お試しください。');e.status=response.status;throw e;}
 return data;
}
function mount(scope,anchor,key,mode){
 if(!scope||!anchor||!key)return;
 let old=mounts.get(scope);
 if(old?.key===key&&old.shell.isConnected&&!old.shell.hidden)return;
 const state=sessions.get(key)||{drafts:new Map(),subjects:[],suggestions:[],archived:[],unavailable:[],active:'',loaded:false};
 sessions.set(key,state);
 const shell=node('section','','lesson-subject-tabs');shell.setAttribute('aria-label','授業内の科目タブ');
 const head=node('div','','lesson-subject-head'),list=node('div','','lesson-subject-tablist');
 list.setAttribute('role','tablist');list.setAttribute('aria-label','授業内の科目');
 const actions=node('div','','lesson-subject-actions'),form=node('div','','lesson-subject-form');
 const status=node('p','','lesson-subject-status');status.setAttribute('role','status');
 const inputs={
  single:{memo:'#lessonRecordMemo',message:'#teacherMemo'},
  group:{memo:'#groupMemo',message:'#groupSharedMemo'},
  generator:{memo:'#generatorRecordMemo',message:'#fTeacherSharedMemo'}
 }[mode];
 if(!inputs)return;
 old?.dispose();old?.shell.remove();
 const view={key,shell,dispose};mounts.set(scope,view);
 if(mode==='group')scope.prepend(shell);else anchor.after(shell);
 shell.append(head,form,status);head.append(list,actions);
 let working=false,formMode='',active=state.active,seq=0,replay=false;
 const slots=new Map();
 let noteList=null,noteView=null,noteToolbar=null,noteSignature=null;
 let karteRows=[],karteLoaded=false,karteLoading=false,karteBox=null,karteSignature='',commonMemo=null;
 const dialog=node('dialog','','lesson-subject-history-dialog');shell.append(dialog);
 const alive=()=>mounts.get(scope)===view&&shell.isConnected&&!shell.hidden;
 const observer=new MutationObserver(bindFields);
 observer.observe(scope,{subtree:true,childList:true});
 const clickRoot=mode==='group'?scope.parentElement:scope;
 clickRoot.addEventListener('click',route,true);
 function say(text,error=false){status.textContent=text;status.classList.toggle('error',error);}
 function resetSlot(slot){
  slot.copy.remove();slot.original.classList.remove('lesson-subject-common-input');
  slot.label?.setAttribute('for',slot.original.id);
 }
 function dispose(){
  observer.disconnect();clickRoot.removeEventListener('click',route,true);
  slots.forEach(resetSlot);slots.clear();scope.classList.remove('subject-tab-open');
  restoreNotes();karteBox?.remove();commonMemo?.classList.remove('lesson-karte-classified');
  delete scope.dataset.lessonSubjectKey;delete scope.dataset.lessonSubjectActive;delete scope.dataset.lessonSubjectOptions;
  scope.dispatchEvent(new CustomEvent('lesson-subject-changed',{bubbles:true,detail:{key:'',active:'',subjects:[]}}));
  if(dialog.open)dialog.close();
 }
 function restoreNotes(){
  noteList?.classList.remove('lesson-subject-common-input');
  noteView?.remove();noteToolbar?.removeAttribute('inert');
  noteView=noteList=noteToolbar=noteSignature=null;
 }
 function paintNotes(){
  if(!active){restoreNotes();return;}
  const section=slots.get('message')?.original.closest('.lesson-detail-teachers');
  const list=section?.querySelector('.shared-notes-list:not(.lesson-subject-note-list)');
  if(!list)return;
  if(noteList!==list){restoreNotes();noteList=list;noteView=node('div','','shared-notes-list lesson-subject-note-list');list.after(noteView);}
  const draft=fields(active),rows=(draft.history||[]).filter(row=>row.message);
  const signature=JSON.stringify(rows);if(signature===noteSignature)return;noteSignature=signature;
  noteView.replaceChildren(...rows.map(row=>{const article=node('article','','shared-note');article.append(node('div',row.message,'shared-note-text'),node('div',[row.by,row.date].filter(Boolean).join(' ／ '),'shared-note-meta'));return article;}));
  noteView.hidden=!rows.length;
 }
 function publishTab(){
  const values=JSON.stringify(state.subjects);
  if(scope.dataset.lessonSubjectKey===key&&scope.dataset.lessonSubjectActive===active&&scope.dataset.lessonSubjectOptions===values)return;
  scope.dataset.lessonSubjectKey=key;scope.dataset.lessonSubjectActive=active;scope.dataset.lessonSubjectOptions=values;
  scope.dispatchEvent(new CustomEvent('lesson-subject-changed',{bubbles:true,detail:{key,active,subjects:state.subjects.slice()}}));
 }
 async function requestKarte(body){
  const res=await fetch('lesson_karte_classification_api.php'+(body?'':'?'+new URLSearchParams({key})),body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({key,...body})}:{cache:'no-store'});
  const data=await res.json().catch(()=>null);if(!res.ok||!data?.ok)throw Error(data?.error||'カルテの分類を読み込めません。');return data.rows||[];
 }
 async function loadKarte(){
  if(karteLoading)return;karteLoading=true;
  try{karteRows=await requestKarte();karteLoaded=true;}catch(e){say(e.message,true);}
  finally{karteLoading=false;if(alive())paintKarte();}
 }
 function paintKarte(){
  if(!alive()||!karteLoaded)return;
  const original=scope.querySelector(inputs.memo);if(!original)return;
  if(commonMemo!==original){commonMemo?.classList.remove('lesson-karte-classified');commonMemo=original;}
  const current=karteRows.find(row=>row.current),visible=karteRows.filter(row=>(row.subject||'')===active);
  original.classList.toggle('lesson-karte-classified',!!current?.subject);
  if(!karteBox||!karteBox.isConnected){karteBox=node('div','','lesson-karte-classification');original.after(karteBox);karteSignature='';}
  const signature=JSON.stringify([active,state.subjects,visible,current?.subject,karteLoading]);if(signature===karteSignature)return;karteSignature=signature;
  karteBox.replaceChildren();
  if(!active&&current?.subject)karteBox.append(node('p','今回の既存カルテは「'+current.subject+'」へ分類済みです。','ws-muted'));
  if(!state.subjects.length)return;
  const details=node('details');details.append(node('summary','既存カルテを分類（'+visible.length+'件）'));
  const buildRow=row=>{
   const article=node('article','','lesson-subject-history-item');
   article.append(node('strong',[row.current?'今回':row.date,row.slot,row.by].filter(Boolean).join(' ／ ')));
   article.append(node('p',row.memo));
   const select=node('select');select.setAttribute('aria-label','カルテの分類先');
   for(const label of ['',...new Set(state.subjects)])select.append(new Option(label||'共通',label));
   select.value=row.subject||'';
   const move=button('移動',async()=>{
    if(karteLoading||select.value===(row.subject||''))return;
    if(row.current&&original.value.trim()!==row.memo.trim()){say('入力中のカルテを先に保存し、詳細画面を開き直してください。',true);return;}
    if(fields(active).dirty){say('入力中のカルテを先に保存してください。',true);return;}
    karteLoading=true;move.disabled=true;
    try{karteRows=await requestKarte({recordKey:row.key,subject:select.value,from:row.subject||'',revision:row.revision});say('カルテの分類を保存しました。');await load(active);}
    catch(e){say(e.message,true);}finally{karteLoading=false;karteSignature='';if(alive())paintKarte();}
   });article.append(select,move);return article;
  };
  // Current classified record is visible in its assigned tab only.
  if(active&&current?.subject===active)karteBox.append(buildRow(current));
  for(const row of visible)if(!(active&&row.current))details.append(buildRow(row));
  if(visible.length)karteBox.append(details);
 }
 function bindFields(){
  if(!alive())return;
  paintKarte();
  if(!active)return;
  for(const [field,selector] of Object.entries(inputs)){
   const original=scope.querySelector(selector),prior=slots.get(field);
   if(!original)continue;
   if(prior?.original===original&&prior.copy.isConnected){
    if(prior.copy.nextElementSibling!==original)original.before(prior.copy);
    continue;
   }
   if(prior)resetSlot(prior);
   // Keep the original node and value for common autosave and concurrent requests.
   const copy=original.cloneNode(false);
   copy.classList.remove('recording-pending');copy.classList.add('lesson-subject-field');
   copy.removeAttribute('data-tbd-button');copy.dataset.subjectField=field;
   copy.removeAttribute('aria-label');copy.id='lesson-subject-input-'+original.id;
   copy.maxLength=field==='memo'?12000:6000;
   const label=original.parentElement.querySelector('label[for="'+original.id+'"]');
   copy.addEventListener('input',e=>{
    e.stopPropagation();
    if(!active||!state.drafts.has(active))return;
    const draft=fields(active);draft[field]=copy.value;draft.dirty=true;
    if(field==='memo')fitMemo(copy);
   });
   copy.addEventListener('focus',()=>{if(field==='memo')fitMemo(copy);});
   original.classList.add('lesson-subject-common-input');original.before(copy);
   slots.set(field,{original,copy,label});paintField(field);
  }
  paintNotes();
 }
 function fitMemo(copy){if(mode==='group')return;copy.style.height='auto';copy.style.height=Math.max(156,copy.scrollHeight)+'px';}
 function paintField(field){
  const slot=slots.get(field);if(!slot)return;
  slot.label?.setAttribute('for',active?slot.copy.id:slot.original.id);
  if(!active)return;
  const value=fields(active)[field]||'';
  if(slot.copy.value!==value)slot.copy.value=value;
  slot.copy.disabled=!state.drafts.has(active);
 }
 function renderHistory(){
  if(dialog.open)dialog.close();
  const close=button('閉じる',()=>dialog.close());
  dialog.replaceChildren(node('h3',active+'のカルテ履歴'),close);
  const items=fields(active).history||[];
  if(!items.length)dialog.append(node('p','同じ科目の過去の記録はありません。'));
  for(const item of items){
   const row=node('article','','lesson-subject-history-item');
   row.append(node('strong',item.date+(item.slot?' '+item.slot:'')+(item.by?'　'+item.by:'')));
   if(item.memo)row.append(node('p','カルテ：'+item.memo));
   if(item.message)row.append(node('p','先生への連絡：'+item.message));
   dialog.append(row);
  }
  const latest=fields(active).latest;
  if(latest)dialog.append(node('h4','別の画面で保存された内容'),node('p','カルテ：'+latest.memo),node('p','先生への連絡：'+latest.message));
  dialog.showModal();
 }
 function route(event){
  if(!alive()||replay)return;
  const control=event.target.closest('button,a');if(!control||shell.contains(control)||!scope.contains(control)&&!(mode==='group'&&control.id==='groupSave'))return;
  const isHistory=control.matches('a[href*="lesson_records.html"]');
  const isCurrent=control.matches('.lesson-current-karte');
  const isRecord=control.matches('.recording-save')&&control.closest('.lesson-detail-karte');
  const isPending=control.matches('.recording-tbd')&&control.closest('.lesson-detail-karte');
  const isTeacher=control.matches('#teacherMemoSave,#groupSharedMemoPost,#saveTeacherSharedMemo');
  const closes=control.matches('#opsSave,#groupSave,#saveAdd');
  if(closes&&[...state.drafts].some(([label,draft])=>label!==active&&draft.dirty)){
   event.preventDefault();event.stopImmediatePropagation();
   say('ほかのタブに未保存の入力があります。そのタブを保存してから、まとめて保存してください。',true);
   return;
  }
  if(!active)return;
  const both=closes||control.matches('#generatorRecordSave');
  if(!isHistory&&!isCurrent&&!isRecord&&!isPending&&!isTeacher&&!(both&&fields(active).dirty))return;
  event.preventDefault();event.stopImmediatePropagation();
  if(isHistory){renderHistory();return;}
  const memo=slots.get('memo')?.copy;
  if(isCurrent){memo?.scrollIntoView({block:'center'});memo?.focus({preventScroll:true});return;}
  if(isPending){
   if(!memo||memo.disabled)return;
   if(memo.value.trim()&&memo.value.trim()!=='未定'&&!confirm('入力中の内容を「未定」に置き換えますか？'))return;
   memo.value='未定';memo.dispatchEvent(new Event('input'));return;
  }
  const label=active;
  const operationRoot=mode==='group'?scope.closest('main'):scope;
  const operation=window.LessonOperationProgress?.begin(operationRoot,control,'save');
  if(window.LessonOperationProgress&&!operation)return;
  operation?.update(0,'科目タブを保存中');
  void save(label).then(ok=>{
   if(ok&&!both)operation?.update(100,'保存完了');
   operation?.finish();
   if(!both||!ok||!alive()||active!==label||fields(label).dirty||!control.isConnected)return;
   replay=true;try{control.click();}finally{replay=false;}
  }).finally(()=>operation?.finish());
 }
 function fields(label){
  const values=state.drafts.get(label);
  return values||{memo:'',message:'',revision:'',dirty:false,history:[]};
 }
 function accepts(label,data){
  const oldDraft=state.drafts.get(label);
  if(oldDraft?.dirty){
   if(oldDraft.revision!==data.entry.revision){oldDraft.latest=data.entry;}else{delete oldDraft.latest;}
   oldDraft.history=data.history||oldDraft.history;
  }else state.drafts.set(label,{...data.entry,history:data.history||[],dirty:false});
 }
 async function load(subject='',full=false){
  const loadId=++seq;
  if(full)say('科目タブを読み込み中…');
  try{
   const data=await api(key,null,subject);
   if(!alive()||loadId!==seq)return false;
   state.loaded=true;state.subjects=data.subjects||[];state.suggestions=data.suggestions||[];state.archived=data.archived||[];state.unavailable=data.unavailable||[];
   if(subject)accepts(subject,data);
   if(active&&!state.subjects.includes(active)&&!state.drafts.get(active)?.dirty)active=state.active='';
   say('');render();if(dialog.open&&subject===active)renderHistory();return true;
  }catch(e){
   if(!alive()||loadId!==seq)return;
   say(e.message,true);render();
   status.append(' ',button('再読み込み',()=>load(active,true)));return false;
  }
 }
 function choose(label){
  active=state.active=label;formMode='';say('');render();
  if(label){if(!state.drafts.has(label))say('科目の記録を読み込み中…');load(label);}
 }
 function renderForm(){
  form.hidden=!formMode;form.replaceChildren();
  if(formMode==='add'){
   const names=state.suggestions.filter(x=>!state.subjects.includes(x));
   const row=node('div','','lesson-subject-actions');
   for(const label of [...new Set([...names,'英語','数学','国語','理科','社会'])].filter(x=>!state.subjects.includes(x)&&!state.unavailable.includes(x)).slice(0,10)){
    row.append(button(label,()=>add(label)));
   }
   const field=node('input');field.type='text';field.maxLength=30;field.placeholder='科目・テーマ名';field.setAttribute('aria-label','科目・テーマ名');
   field.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();add(field.value);}};
   const label=node('p','候補から選ぶか、自由な名前で追加できます。','lesson-subject-status');
   form.append(label,row,field,button('タブを追加',()=>add(field.value)),button('キャンセル',()=>{formMode='';render();}));
  }
  if(formMode==='merge'){
   const select=node('select');select.setAttribute('aria-label','合併先のタブ');
   select.append(new Option('合併先を選ぶ',''));
   for(const other of state.subjects.filter(x=>x!==active))select.append(new Option(other,other));
   form.append(node('p','「'+active+'」をどのタブにまとめますか？','lesson-subject-status'),select,
    button('内容を確認して合併',()=>merge(select.value)),button('キャンセル',()=>{formMode='';render();}));
  }
  if(formMode==='rename'){
   const field=node('input');field.type='text';field.maxLength=30;field.value=active;field.setAttribute('aria-label','新しいタブ名');
   const rename=()=>manageTab('rename',active,field.value.trim());
   field.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();rename();}};
   form.append(node('p','このクラスの全授業でタブ名を変更します。','lesson-subject-status'),field,button('名前を保存',rename),button('キャンセル',()=>{formMode='';render();}));
  }
  if(formMode==='archive'){
   form.append(node('p','削除したタブの記録は、再表示すると確認できます。','lesson-subject-status'));
   for(const label of state.archived){const row=node('div','','lesson-subject-actions');row.append(node('span',label),button('再表示',()=>manageTab('restore',label)));form.append(row);}
  }
 }
 function render(){
  if(!alive())return;
  const names=['',...new Set([...state.subjects,...(active?[active]:[])])];
  const hadTabFocus=list.contains(document.activeElement);
  list.replaceChildren();actions.replaceChildren();
  names.forEach((label,i)=>{
   const b=button(label||'共通',()=>{choose(label);list.querySelector('[aria-selected=true]')?.focus();});
   b.setAttribute('role','tab');b.setAttribute('aria-selected',String(label===active));b.tabIndex=label===active?0:-1;
   b.onkeydown=e=>{
    const next=e.key==='ArrowRight'?(i+1)%names.length:e.key==='ArrowLeft'?(i+names.length-1)%names.length:e.key==='Home'?0:e.key==='End'?names.length-1:-1;
    if(next>=0){e.preventDefault();choose(names[next]);list.querySelector('[aria-selected=true]')?.focus();}
   };
   list.append(b);
  });
  if(state.loaded){
   actions.append(button('＋ タブを追加',()=>{if(working)return;formMode=formMode==='add'?'':'add';renderForm();form.querySelector('input')?.focus();}));
   for(const name of state.suggestions.filter(x=>!state.subjects.includes(x)).slice(0,5)){
    const shortcut=button(name+'を開く',()=>add(name));shortcut.classList.add('lesson-subject-suggest');actions.append(shortcut);
   }
   if(state.subjects.length>1){const mergeButton=button('タブを合併',()=>{if(working)return;formMode=formMode==='merge'?'':'merge';renderForm();form.querySelector('select')?.focus();});mergeButton.disabled=!active;actions.append(mergeButton);}
   if(window.StaffAuth?.user?.role==='admin'){
    if(active){actions.append(button('タブ名を編集',()=>{if(working)return;formMode=formMode==='rename'?'':'rename';renderForm();form.querySelector('input')?.select();}),button('タブを削除',()=>manageTab('delete',active)));}
    if(state.archived.length)actions.append(button('削除済みタブ',()=>{if(working)return;formMode=formMode==='archive'?'':'archive';renderForm();}));
   }
  }
  renderForm();
  scope.classList.toggle('subject-tab-open',!!active);publishTab();
  scope.querySelectorAll('a[href*="lesson_records.html"]').forEach(a=>{const u=new URL(a.href,location.href);if(!active)u.searchParams.set('subjectTab','common');else u.searchParams.delete('subjectTab');if(u.href!==a.href)a.setAttribute("href",u.pathname.split("/").pop()+u.search+u.hash);});
  bindFields();for(const field of slots.keys())paintField(field);if(!active)restoreNotes();
  if(hadTabFocus)list.querySelector('[aria-selected=true]')?.focus({preventScroll:true});
 }
 async function add(raw){
  if(working)return;const label=raw.trim();
  if(!label){say('科目・テーマ名を入力してください。',true);return;}
  if(state.subjects.includes(label)){choose(label);return;}
  working=true;say('追加中…');
  try{
   const data=await api(key,{action:'add',subject:label});state.subjects.push(label);state.drafts.set(label,{...data.entry,dirty:false});
   if(alive())choose(label);
  }catch(e){if(alive())say(e.message,true);}
  finally{working=false;}
 }
 async function manageTab(action,label,newLabel=''){
  if(working||!label)return;
  if(pendingDrafts()){say('未保存の科目の記録を先に保存してください。',true);return;}
  if(action==='rename'&&(!newLabel||newLabel===label)){say('変更する新しい名前を入力してください。',true);return;}
  if(action==='delete'&&!confirm('「'+label+'」をこのクラスの全授業から非表示にしますか？\n既存の記録は保存され、削除済みタブから再表示できます。'))return;
  if(action==='rename'&&!confirm('このクラスの全授業の「'+label+'」を「'+newLabel+'」に変更しますか？'))return;
  working=true;say('タブの設定を保存中…');
  try{
   await api(key,{action,subject:label,newLabel,confirmed:true});
   state.drafts.delete(label);state.active=active=action==='rename'?newLabel:action==='restore'?label:'';formMode='';
   for(const session of sessions.values()){session.loaded=false;}
   if(alive()){
    const loaded=await load(active,true);await loadKarte();
    scope.dispatchEvent(new CustomEvent('lesson-subject-settings-changed',{bubbles:true,detail:{key}}));
    if(loaded)say(action==='delete'?'タブを削除しました。':action==='restore'?'タブを再表示しました。':'タブ名を変更しました。');
   }
  }catch(e){if(alive())say(e.message,true);}
  finally{working=false;}
 }
 async function save(label){
  if(working)return false;const draft=state.drafts.get(label);if(!draft)return false;
  if(!draft.dirty)return true;
  const sent={action:'save',subject:label,revision:draft.revision,memo:draft.memo,message:draft.message};
  working=true;say('保存中…');
  try{
   const data=await api(key,sent);
   const changed=draft.memo!==sent.memo||draft.message!==sent.message;
   state.drafts.set(label,{...draft,...data.entry,...(changed?{memo:draft.memo,message:draft.message}:{}),dirty:changed,latest:null});
   if(alive()){say(changed?'送信した内容を保存しました。続けて入力した内容は未保存です。':'「'+label+'」を保存しました。');if(active===label)render();}
   return true;
  }catch(e){
   if(alive())say(e.message,true);
   if(e.status===409&&alive()&&active===label){
    try{const data=await api(key,null,label);accepts(label,data);if(alive()&&active===label)render();}catch{}
   }
  }finally{working=false;}
 }
 async function merge(target){
  if(working)return;
  const source=active;
  if(!target||target===source){say('合併先のタブを選んでください。',true);return;}
  if(fields(source).dirty||fields(target).dirty){say('合併する両方のタブを先に保存してください。',true);return;}
  if(!confirm('「'+source+'」を「'+target+'」にまとめますか？\nカルテと連絡は元のタブ名付きで残ります。ほかの日や「共通」は変更しません。'))return;
  working=true;say('合併中…');
  try{
   let [from,to]=await Promise.all([api(key,null,source),api(key,null,target)]);
   if(!from.entry.revision){await api(key,{action:'add',subject:source});from=await api(key,null,source);}
   if(!to.entry.revision){await api(key,{action:'add',subject:target});to=await api(key,null,target);}
   if(fields(source).dirty||fields(target).dirty)throw new Error('合併する両方のタブを先に保存してください。');
   const data=await api(key,{action:'merge',subject:target,source,revision:to.entry.revision,sourceRevision:from.entry.revision,confirmed:true});
   state.subjects=state.subjects.filter(x=>x!==source);state.drafts.delete(source);
   state.drafts.set(target,{...data.entry,history:to.history,dirty:false});
   if(alive()){choose(target);say('「'+target+'」にまとめました。');}
  }catch(e){if(alive())say(e.message,true);}
  finally{working=false;}
 }
 render();load(active,true);loadKarte();
}
function clear(scope){
 const current=mounts.get(scope);if(!current)return;current.shell.hidden=true;current.dispose();
 scope.classList.remove('subject-tab-open');
}
window.LessonSubjectTabs={mount,clear};
})();
