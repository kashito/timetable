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
 if(old?.key===key&&old.shell.isConnected&&old.panel.isConnected&&!old.shell.hidden)return;
 const state=sessions.get(key)||{drafts:new Map(),subjects:[],suggestions:[],active:'',loaded:false};
 sessions.set(key,state);
 const shell=node('section','','lesson-subject-tabs');shell.setAttribute('aria-label','授業内の科目タブ');
 const head=node('div','','lesson-subject-head'),list=node('div','','lesson-subject-tablist');
 list.setAttribute('role','tablist');list.setAttribute('aria-label','授業内の科目');
 const actions=node('div','','lesson-subject-actions'),form=node('div','','lesson-subject-form');
 const status=node('p','','lesson-subject-status');status.setAttribute('role','status');
 const panel=node('div','','lesson-subject-panel');panel.setAttribute('role','tabpanel');let seq=0;
 const content=mode==='single'?scope.querySelector('#opsBody'):mode==='generator'?scope.querySelector('.modal-content-scroll'):scope;
 if(!content||!window.LessonDetailLayout?.card)return;
 if(old){old.shell.remove();old.panel.remove();scope.classList.remove('subject-tab-open');}
 const view={key,shell,panel};mounts.set(scope,view);
 if(mode==='group')scope.prepend(shell);else anchor.after(shell);
 shell.append(head,form,status);head.append(list,actions);content.append(panel);
 let working=false,formMode='',active=state.active;
 const alive=()=>mounts.get(scope)===view&&shell.isConnected&&!shell.hidden;
 function say(text,error=false){status.textContent=text;status.classList.toggle('error',error);}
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
   if(!alive()||loadId!==seq)return;
   state.loaded=true;state.subjects=data.subjects||[];state.suggestions=data.suggestions||[];
   if(subject)accepts(subject,data);
   if(active&&!state.subjects.includes(active)&&!state.drafts.get(active)?.dirty)active=state.active='';
   say('');render();
  }catch(e){
   if(!alive()||loadId!==seq)return;
   say(e.message,true);render();
   status.append(' ',button('再読み込み',()=>load(active,true)));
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
   for(const label of [...new Set([...names,'英語','数学','国語','理科','社会'])].filter(x=>!state.subjects.includes(x)).slice(0,10)){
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
 }
 function render(){
  if(!alive())return;
  const names=['',...new Set([...state.subjects,...(active?[active]:[])])];
  const focused=panel.contains(document.activeElement)?document.activeElement:null;
  const focusedField=focused?.dataset.subjectField,cursor=focusedField?[focused.selectionStart,focused.selectionEnd]:null;
  list.replaceChildren();actions.replaceChildren();panel.replaceChildren();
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
   if(!active)for(const name of state.suggestions.filter(x=>!state.subjects.includes(x)).slice(0,5)){
    const shortcut=button(name+'を開く',()=>add(name));shortcut.classList.add('lesson-subject-suggest');actions.append(shortcut);
   }
   if(active&&state.subjects.includes(active)&&state.subjects.length>1)actions.append(button('タブを合併',()=>{if(working)return;formMode=formMode==='merge'?'':'merge';renderForm();form.querySelector('select')?.focus();}));
  }
  renderForm();
  scope.classList.toggle('subject-tab-open',!!active);
  panel.hidden=!active;
  if(!active)return;
  const draft=fields(active),label=active;
  const columns=node('div','','group-detail-columns');
  const main=node('div','','group-main-column');
  const reference=node('aside','','group-reference-column');
  reference.setAttribute('aria-label','この科目の参考情報');
  const make=window.LessonDetailLayout.card;
  const karte=make('karte','カルテ（この授業の記録）',3,'授業で取り組んだ内容、生徒の様子、次回の指導への引き継ぎを記録します。');
  const teachers=make('teachers','先生への連絡',5,'この科目を担当する先生への連絡・相談を書きます。');
  const mark=node('span',draft.dirty?'未保存':'','lesson-subject-help');mark.setAttribute('role','status');
  for(const [field,titleText,section] of [['memo','カルテ本文',karte],['message','先生への連絡を入力',teachers]]){
   const wrap=node('label',titleText,'lesson-detail-field-label'),box=node('textarea');
   box.dataset.subjectField=field;box.rows=field==='memo'?6:4;box.maxLength=field==='memo'?12000:6000;box.value=draft[field]||'';
   box.id='lesson-subject-'+mode+'-'+field;wrap.htmlFor=box.id;
   box.oninput=()=>{draft[field]=box.value;draft.dirty=true;state.drafts.set(label,draft);mark.textContent='未保存';};
   if(!state.drafts.has(label))box.disabled=true;section.append(wrap,box);
  }
  if(draft.latest){
   const comparison=node('details','','lesson-subject-history');comparison.open=true;
   comparison.append(node('summary','別の画面で保存された内容（入力中の内容は上の欄に残っています）'),
    node('p','カルテ：'+(draft.latest.memo||'（空欄）')),node('p','先生への連絡：'+(draft.latest.message||'（空欄）')));
   teachers.append(comparison);
  }
  const history=node('section','','ws-panel lesson-detail-card lesson-subject-history');
  history.append(node('h3','この科目の前回までの記録','lesson-detail-heading'));
  const historyRows=draft.history||[];
  if(!historyRows.length)history.append(node('p','まだ同じ科目の記録はありません。','lesson-detail-description'));
  for(const prior of historyRows){
   const article=node('article','','lesson-subject-history-item');
   article.append(node('strong',prior.date+(prior.slot?' '+prior.slot:'')+(prior.by?'　'+prior.by:'')+(prior.legacy?'（以前のカルテ）':prior.previousStructure?'（連結変更前の記録）':'')));
   if(prior.memo)article.append(node('p','カルテ：'+prior.memo));
   if(prior.message)article.append(node('p','先生への連絡：'+prior.message));
   history.append(article);
  }
  const saveBtn=button('このタブを保存',()=>save(label));saveBtn.classList.add('primary');
  if(!state.drafts.has(label))saveBtn.disabled=true;
  if(draft.updatedAt)mark.textContent=draft.dirty?'未保存':'最終保存：'+draft.updatedAt.slice(0,16).replace('T',' ')+(draft.by?'　'+draft.by:'');
  const bar=node('div','','group-savebar lesson-subject-savebar');bar.append(saveBtn,mark);
  main.append(karte,teachers);reference.append(history);columns.append(main,reference);
  panel.setAttribute('aria-label',label+'の記録');panel.append(columns,bar);
  if(focusedField){
   const next=panel.querySelector('[data-subject-field="'+focusedField+'"]');
   next?.focus({preventScroll:true});if(cursor)next?.setSelectionRange(...cursor);
  }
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
 async function save(label){
  if(working)return;const draft=state.drafts.get(label);if(!draft)return;
  if(!draft.dirty){say('保存する変更はありません。');return;}
  const sent={action:'save',subject:label,revision:draft.revision,memo:draft.memo,message:draft.message};
  working=true;say('保存中…');
  try{
   const data=await api(key,sent);
   const changed=draft.memo!==sent.memo||draft.message!==sent.message;
   state.drafts.set(label,{...draft,...data.entry,...(changed?{memo:draft.memo,message:draft.message}:{}),dirty:changed,latest:null});
   if(alive()){say(changed?'送信した内容を保存しました。続けて入力した内容は未保存です。':'「'+label+'」を保存しました。');if(active===label)render();}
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
   const [from,to]=await Promise.all([api(key,null,source),api(key,null,target)]);
   if(fields(source).dirty||fields(target).dirty)throw new Error('合併する両方のタブを先に保存してください。');
   const data=await api(key,{action:'merge',subject:target,source,revision:to.entry.revision,sourceRevision:from.entry.revision,confirmed:true});
   state.subjects=state.subjects.filter(x=>x!==source);state.drafts.delete(source);
   state.drafts.set(target,{...data.entry,history:to.history,dirty:false});
   if(alive()){choose(target);say('「'+target+'」にまとめました。');}
  }catch(e){if(alive())say(e.message,true);}
  finally{working=false;}
 }
 render();load(active,true);
}
function clear(scope){
 const current=mounts.get(scope);if(!current)return;current.shell.hidden=true;current.panel.hidden=true;
 scope.classList.remove('subject-tab-open');
}
window.LessonSubjectTabs={mount,clear};
})();
