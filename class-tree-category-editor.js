(()=>{
'use strict';
const picker=window.ClassTreePicker, dialog=document.getElementById('classTreeDialog');if(!picker||!dialog)return;
const list=document.getElementById('classTreeList'), search=document.getElementById('classTreeSearch');
const toolbar=document.createElement('div'), form=document.createElement('div');
toolbar.className='class-tree-editbar';toolbar.hidden=true;
toolbar.innerHTML='<button type="button" id="classTreeEdit">分類を編集</button><span role="status" id="classTreeEditStatus"></span>';
form.className='class-tree-move';form.hidden=true;
form.innerHTML='<strong id="classTreeMoveTitle"></strong><label>分類<input id="classTreeMoveRoot" maxlength="40" list="classTreeRootChoices" autocomplete="off"></label><datalist id="classTreeRootChoices"></datalist><label>学年・小分類（任意）<input id="classTreeMoveSub" maxlength="40" list="classTreeSubChoices" autocomplete="off"></label><datalist id="classTreeSubChoices"></datalist><div><button type="button" id="classTreeMoveSave">移動を保存</button><button type="button" id="classTreeMoveReset">自動分類に戻す</button><button type="button" id="classTreeMoveCancel">キャンセル</button></div>';
list.before(toolbar,form);
const el=id=>document.getElementById(id), edit=el('classTreeEdit'), root=el('classTreeMoveRoot'), sub=el('classTreeMoveSub');
let paths=Object.create(null), editing=false, busy=false, dragging='', selected='', requestNumber=0;
const admin=()=>window.StaffAuth?.user?.role==='admin';
const say=text=>{el('classTreeEditStatus').textContent=text;};
const choices=(id,values)=>el(id).replaceChildren(...[...new Set(values)].map(v=>new Option(v,v)));
function closeMove(){selected='';form.hidden=true;}
async function request(payload){
 const response=await fetch('class_tree_api.php',payload?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)}:{cache:'no-store'});
 const json=await response.json().catch(()=>null);
 if(!response.ok||json?.ok!==true||!json.paths||Array.isArray(json.paths))throw Error(json?.error||'分類を確認できませんでした。');
 return json.paths;
}
function decorate(){
 if(!editing)return;
 for(const choice of list.querySelectorAll('[data-class-value]')){
  const name=choice.dataset.classValue, row=document.createElement('div'), button=document.createElement('button');
  row.className='class-tree-row';choice.before(row);row.append(choice,button);choice.draggable=true;
  button.className='class-tree-move-button';button.type='button';button.textContent='移動';button.dataset.categoryMove=name;
  button.setAttribute('aria-label',name+'の分類を変更');
 }
}
function updateSubChoices(){
 const key=root.value.trim(),max=key==='小学生'?6:key==='中学生'||key==='高校生'?3:0;
 choices('classTreeSubChoices',[...Array.from({length:max},(_,i)=>(i+1)+'年生'),...picker.names().map(picker.groupPath).filter(p=>p[0]===key&&p[1]).map(p=>p[1])]);
}
function pickMove(name){
 if(!picker.names().includes(name))return;
 selected=name;const [category,smaller]=picker.groupPath(name);form.hidden=false;
 el('classTreeMoveTitle').textContent=name+' の分類を変更';
 choices('classTreeRootChoices',[...picker.rootsDefault,...picker.names().map(name=>picker.groupPath(name)[0])]);
 root.value=category;sub.value=smaller||'';updateSubChoices();el('classTreeMoveReset').hidden=!Object.hasOwn(paths,name);root.focus();
}
async function persist(name,path){
 if(!editing||!admin()||busy||!picker.names().includes(name))return;
 if(path?.some(x=>!x||new TextEncoder().encode(x).length>120)){say('分類名は40文字程度までで入力してください。');return;}
 if(path&&JSON.stringify(path)===JSON.stringify(picker.groupPath(name))){closeMove();return;}
 busy=true;edit.disabled=true;form.querySelectorAll('button,input').forEach(e=>{e.disabled=true;});say('保存中…');
 try{
  paths=await request({name,path});const next=picker.groupPath(name);picker.openCategory(next);
  closeMove();search.value='';picker.render();say('「'+name+'」を「'+next.join(' › ')+'」に移動しました。');
  [...list.querySelectorAll('[data-category-move]')].find(b=>b.dataset.categoryMove===name)?.focus({preventScroll:true});
 }catch(e){say(e.message||'分類を保存できませんでした。');}
 finally{busy=false;edit.disabled=false;form.querySelectorAll('button,input').forEach(e=>{e.disabled=false;});}
}
async function open(){
 editing=false;closeMove();say('');edit.textContent='分類を編集';toolbar.hidden=!admin();edit.disabled=true;dialog.classList.remove('is-editing');picker.render();
 const current=++requestNumber;
 try{
  const result=await request();
  if(current!==requestNumber||!dialog.open)return;
  paths=result;picker.names().map(picker.groupPath).forEach(picker.openCategory);picker.render();edit.disabled=false;
 }catch(_){if(current===requestNumber&&admin())say('分類を取得できませんでした。画面を開き直して再試行してください。');}
}
edit.onclick=()=>{
 if(busy||!admin())return;
 editing=!editing;dialog.classList.toggle('is-editing',editing);edit.textContent=editing?'編集を終了':'分類を編集';closeMove();
 say(editing?'クラスを移動先の見出しにドラッグするか、「移動」を押してください。':'');picker.render();
};
root.oninput=updateSubChoices;
el('classTreeMoveSave').onclick=()=>{const category=root.value.trim(),smaller=sub.value.trim();if(!category){say('分類名を入力してください。');root.focus();return;}void persist(selected,smaller?[category,smaller]:[category]);};
el('classTreeMoveReset').onclick=()=>void persist(selected,null);
el('classTreeMoveCancel').onclick=()=>{const name=selected;closeMove();[...list.querySelectorAll('[data-category-move]')].find(b=>b.dataset.categoryMove===name)?.focus();};
list.addEventListener('click',e=>{const button=e.target.closest('[data-class-value],[data-category-move]');if(editing&&!busy&&button)pickMove(button.dataset.categoryMove||button.dataset.classValue);});
const targetOf=e=>e.target.closest('summary')?.closest('details[data-class-branch]');
const clearDrop=()=>list.querySelector('.class-tree-drop-target')?.classList.remove('class-tree-drop-target');
list.addEventListener('dragstart',e=>{const b=e.target.closest('[data-class-value]');if(!editing||busy||!b)return;dragging=b.dataset.classValue;e.dataTransfer.setData('text/plain',dragging);e.dataTransfer.effectAllowed='move';});
list.addEventListener('dragover',e=>{const t=targetOf(e);if(!editing||!dragging||busy||!t)return;e.preventDefault();e.dataTransfer.dropEffect='move';if(!t.classList.contains('class-tree-drop-target')){clearDrop();t.classList.add('class-tree-drop-target');}});
list.addEventListener('dragleave',e=>{const end=e.target.closest('summary');if(end&&!end.contains(e.relatedTarget))clearDrop();});
list.addEventListener('drop',e=>{const t=targetOf(e);if(!editing||!dragging||busy||!t)return;e.preventDefault();const name=dragging;dragging='';clearDrop();void persist(name,JSON.parse(t.dataset.classBranch));});
list.addEventListener('dragend',()=>{dragging='';clearDrop();});
window.ClassTreeCategoryEditor={open,decorate,editing:()=>editing,path:name=>Object.hasOwn(paths,name)?paths[name]:null};
})();
