(()=>{
'use strict';
// Percentages reflect completed application steps, not estimated network bytes.
const running=new WeakMap();
function begin(root,button,mode){
 if(running.has(root))return null;
 const loading=mode!=='save',label=mode==='delete'?'削除中…':loading?'読み込み中…':'保存中…';
 const original=button?{text:button.textContent,disabled:button.disabled}:null;
 const priorInert=root.inert,priorBusy=root.getAttribute('aria-busy');
 const overlay=document.createElement('div');overlay.className='lesson-operation-overlay';
 const panel=document.createElement('div');panel.className='lesson-operation-panel';
 const title=document.createElement('button');title.type='button';title.disabled=true;title.className='lesson-operation-label';title.textContent=label;
 const bar=document.createElement('progress');bar.max=100;bar.setAttribute('aria-label',mode==='delete'?'削除状況':loading?'読み込み状況':'保存進捗');
 const detail=document.createElement('div');detail.className='lesson-operation-detail';detail.setAttribute('role','status');
 panel.append(title,bar,detail);overlay.append(panel);document.body.append(overlay);
 root.inert=true;root.setAttribute('aria-busy','true');
 const intercept=event=>{
  // A save may be waiting for the response from this modal before it can continue.
  if(overlay.contains(event.target)||event.target.closest?.('dialog[data-staff-conflict-confirmation]:modal'))return;
  event.preventDefault();event.stopImmediatePropagation();
 };
 for(const type of ['keydown','click','pointerdown','submit'])document.addEventListener(type,intercept,true);
 if(button){button.disabled=true;button.textContent=label;}
 let finished=false;
 const update=(percent,stage)=>{
  if(finished)return;
  if(!loading){bar.value=percent;title.textContent='保存中… '+percent+'%';if(button)button.textContent=title.textContent;}
  detail.textContent=stage||'';
 };
 const finish=()=>{
  if(finished)return;finished=true;overlay.remove();root.inert=priorInert;
  for(const type of ['keydown','click','pointerdown','submit'])document.removeEventListener(type,intercept,true);
  if(priorBusy===null)root.removeAttribute('aria-busy');else root.setAttribute('aria-busy',priorBusy);
  if(button&&original){button.textContent=original.text;button.disabled=original.disabled;}
  running.delete(root);
 };
 const operation={update,finish};running.set(root,operation);if(!loading)update(0,'保存の準備');return operation;
}
window.LessonOperationProgress={begin,busy:root=>running.has(root)};
})();
