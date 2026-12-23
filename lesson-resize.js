(()=>{
 let activeResize=null;
 const verticalGenerator=card=>!!card.closest('#gridWrap')&&window.Generator?.verticalLayout?.()===true;
 const SLOT_TIMES={
  '①':['13:30','14:10'],'②':['14:20','15:00'],'③':['15:10','15:50'],'④':['16:00','16:40'],
  '⑤':['16:50','17:30'],'⑥':['17:40','18:20'],'⑦':['18:30','19:10'],'⑧':['19:20','20:00'],
  '⑨':['20:10','20:50'],'⑩':['21:00','21:40'],'⑪':['21:50','22:30']
 };
 const minutes=value=>{const m=String(value||'').match(/^(\d{1,2}):([0-5]\d)$/);return m&&Number(m[1])<24?Number(m[1])*60+Number(m[2]):NaN};
 const time=value=>String(Math.floor(value/60)).padStart(2,'0')+':'+String(value%60).padStart(2,'0');
 const snap=(value,min,max)=>Math.max(min,Math.min(max,Math.round(value/5)*5));
 function slots(card){try{return JSON.parse(card.dataset.linkedSlots||'null')||[card.dataset.slot]}catch{return [card.dataset.slot]}}
 function matchingCell(card,slot){
  const first=card.closest('.generator-slot');if(!first)return null;
  return [...document.querySelectorAll('.generator-slot')].find(cell=>cell.dataset.date===first.dataset.date&&cell.dataset.room===first.dataset.room&&cell.dataset.slot===slot)||null;
 }
 function rowCells(card){
  const first=card.closest('.generator-slot');if(!first)return [];
  return Object.keys(SLOT_TIMES).map(slot=>matchingCell(card,slot)).filter(Boolean);
 }
 function cellAtX(card,clientX){
  const cells=rowCells(card);if(!cells.length)return null;
  return cells.find(cell=>{const r=innerRect(cell);return clientX>=r.left&&clientX<=r.right})||(clientX<innerRect(cells[0]).left?cells[0]:cells.at(-1));
 }
 function cellForTime(cells,value,edge){
  const m=minutes(value);if(!cells.length||!Number.isFinite(m))return null;
  const exact=cells.find(cell=>{const pair=SLOT_TIMES[cell.dataset.slot];return m>=minutes(pair[0])&&m<=minutes(pair[1])});
  if(exact)return exact;
  return cells.reduce((best,cell)=>{const pair=SLOT_TIMES[cell.dataset.slot],point=edge==='start'?minutes(pair[0]):minutes(pair[1]);return Math.abs(m-point)<best.distance?{cell,distance:Math.abs(m-point)}:best},{cell:cells[0],distance:Infinity}).cell;
 }
 function innerRect(cell){
  const rect=cell.getBoundingClientRect(),css=getComputedStyle(cell);
  const left=rect.left+(parseFloat(css.paddingLeft)||0),right=rect.right-(parseFloat(css.paddingRight)||0);
  return {left,right,width:Math.max(1,right-left)};
 }
 function geometry(card,start=card.dataset.start,end=card.dataset.end,cells=rowCells(card)){
  const first=cellForTime(cells,start,'start'),last=cellForTime(cells,end,'end'),origin=card.closest('.generator-slot');
  if(!first||!last||!origin)return null;
  const a=innerRect(first),b=innerRect(last),o=innerRect(origin),firstNom=SLOT_TIMES[first.dataset.slot],lastNom=SLOT_TIMES[last.dataset.slot];
  const left=a.left+a.width*Math.max(0,Math.min(40,minutes(start)-minutes(firstNom[0])))/40;
  const right=b.left+b.width*Math.max(0,Math.min(40,minutes(end)-minutes(lastNom[0])))/40;
  return {first,last,a,b,o,left,right};
 }
 function paint(card,start,end,cells){
  if(verticalGenerator(card)){card.style.removeProperty('margin-left');card.style.removeProperty('width');return true;}
  const g=geometry(card,start,end,cells);if(!g||g.right<=g.left)return false;
  card.style.setProperty('margin-left',(g.left-g.o.left)+'px','important');
  card.style.setProperty('width',Math.max(24,g.right-g.left)+'px','important');
  return true;
 }
 function layoutGenerator(grid){
  const lanes=new Map(),laneKey=cell=>JSON.stringify([cell.dataset.date,cell.dataset.room]);
  for(const cell of grid.querySelectorAll('.generator-slot')){
   const key=laneKey(cell);if(!lanes.has(key))lanes.set(key,[]);
   lanes.get(key).push(cell);
  }
  for(const card of grid.querySelectorAll('.lesson[data-start][data-end]')){
   if(card.matches('.is-resizing,.is-resize-saving'))continue;
   const cell=card.closest('.generator-slot'),cells=cell&&lanes.get(laneKey(cell));
   if(!cells||paint(card,card.dataset.start,card.dataset.end,cells))continue;
   if(!card.classList.contains('generator-linked-card'))continue;
   const last=cells.find(node=>node.dataset.slot===slots(card).at(-1));
   if(last)card.style.setProperty('width',Math.max(0,innerRect(last).right-innerRect(cell).left)+'px');
  }
 }
 function message(options,value,error=false){
  const el=typeof options.status==='string'?document.querySelector(options.status):options.status;
  if(el){el.textContent=value;el.dataset.error=error?'true':'false';}
 }
 async function post(payload,options){
  const response=await fetch('lesson_resize_api.php',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
  const result=await response.json().catch(()=>({}));
  if(response.ok&&result.ok)return result;
  for(const flag of ['fixedConflict','roomConflict'])if(result[flag]&&!payload['override'+(flag==='fixedConflict'?'Fixed':'Room')]){
   if(!confirm(result.error||'この変更を続けますか？'))throw new Error('変更を取り消しました。');
   payload['override'+(flag==='fixedConflict'?'Fixed':'Room')]=true;return post(payload,options);
  }
  throw new Error(result.error||'時刻を保存できませんでした。');
 }
 function memberStarts(card){const ss=slots(card);let starts=[];try{starts=JSON.parse(card.dataset.resizeMemberStarts||'[]')}catch{}return ss.map((slot,i)=>minutes(starts[i]||(i===ss.length-1?card.dataset.resizeLastStart:'')||SLOT_TIMES[slot]?.[0]));}
 function limits(card,edge){const ss=slots(card),firstEnd=minutes(card.dataset.resizeFirstEnd||SLOT_TIMES[ss[0]]?.[1]);return edge==='start'?{min:minutes(SLOT_TIMES['①'][0]),max:(ss.length>1?firstEnd:minutes(card.dataset.end))-5}:{min:(ss.length>1?memberStarts(card)[1]:minutes(card.dataset.start))+5,max:minutes(SLOT_TIMES['⑪'][1])};}
 function removalPlan(card,edge,target){const ss=slots(card),starts=memberStarts(card);let keep=ss.length;while(edge==='end'&&keep>2&&minutes(target)<=starts[keep-1])keep--;return {expectedSlots:ss,removeSlots:ss.slice(keep)};}
 function confirmRemoval(plan,target){return !plan.removeSlots.length||confirm('終了時刻を '+target+' に短縮し、'+plan.removeSlots.join('')+' の授業予定を取り消しますか？\n残りの '+plan.expectedSlots.slice(0,-plan.removeSlots.length).join('')+' は連結のままです。出欠・カルテ・宿題の記録は保持します。');}
 function unlock(card){if(activeResize===card)activeResize=null;card.classList.remove('is-resize-saving');if('_resizeDraggable' in card){card.draggable=card._resizeDraggable;delete card._resizeDraggable;}for(const control of card.querySelectorAll('.lesson-resize-handle'))control.disabled=false;}
 function addMobileEditor(card,options){
  if(!card.closest('#gridWrap'))return;
  const button=document.createElement('button');button.type='button';button.className='generator-mobile-resize';button.textContent='時刻を変更';
  button.addEventListener('click',event=>{
   event.stopPropagation();
   if(activeResize||!verticalGenerator(card))return;
   const dialog=document.createElement('dialog');dialog.className='generator-time-dialog';dialog.setAttribute('aria-label','授業時刻を変更');
   dialog.innerHTML='<form><strong>授業時刻を変更</strong><label>変更する時刻 <select><option value="start">開始</option><option value="end">終了</option></select></label><label>新しい時刻 <input type="time" required step="300"></label><span role="status"></span><button type="submit" class="primary">時刻を保存</button><button type="button">キャンセル</button></form>';
   const form=dialog.firstElementChild,select=form.querySelector('select'),input=form.querySelector('input'),status=form.querySelector('[role=status]'),submit=form.querySelector('[type=submit]'),cancel=form.querySelector('[type=button]');
   const sync=()=>{const {min,max}=limits(card,select.value);input.min=time(Math.ceil(min/5)*5);input.max=time(Math.floor(max/5)*5);input.value=select.value==='start'?card.dataset.start:card.dataset.end;status.textContent='';};
   sync();select.onchange=sync;cancel.onclick=()=>dialog.close();
   dialog.addEventListener('cancel',e=>{if(activeResize===card)e.preventDefault();});
   dialog.addEventListener('close',()=>{dialog.remove();if(button.isConnected)button.focus();});
   form.onsubmit=async e=>{
    e.preventDefault();if(activeResize)return;
    const edge=select.value,target=input.value,oldStart=card.dataset.start,oldEnd=card.dataset.end;
    if(target===(edge==='start'?oldStart:oldEnd)){dialog.close();return;}
    const plan=removalPlan(card,edge,target);if(!confirmRemoval(plan,target))return;
    activeResize=card;for(const field of [select,input,submit,cancel])field.disabled=true;
    status.textContent='保存中…';
    try{
     const saved=await post({sourceKey:card.dataset.sourceKey,edge,time:target,expectedStart:oldStart,expectedEnd:oldEnd,...plan,requestId:crypto.randomUUID?.()||String(Date.now())+'-resize'},options);
     card.dataset.start=saved.start||oldStart;card.dataset.end=saved.end||oldEnd;
     dialog.close();message(options,'授業の時刻を変更しました。');
     if(typeof options.reload==='function')await options.reload();else location.reload();
    }catch(error){
     if(dialog.open)status.textContent=error.message||String(error);
     else message(options,'時刻は保存されました。時間割を再読み込みしてください。',true);
    }finally{activeResize=null;for(const field of [select,input,submit,cancel])field.disabled=false;}
   };
   document.body.append(dialog);dialog.showModal();
  });
  card.append(button);
 }
 function addHandles(card,options){
  if(card.dataset.linkedPartial==='1'||card.dataset.resizeBound==='1'||!card.dataset.sourceKey||!card.dataset.start||!card.dataset.end)return;
  card.dataset.resizeBound='1';card.classList.add('lesson-resizable');
  for(const edge of ['start','end']){
   const handle=document.createElement('button');handle.type='button';handle.className='lesson-resize-handle lesson-resize-'+edge;handle.dataset.resizeEdge=edge;
   handle.setAttribute('aria-label',edge==='start'?'開始時刻をドラッグして変更':'終了時刻をドラッグして変更');handle.title=handle.getAttribute('aria-label');
   const bubble=document.createElement('span');bubble.className='lesson-resize-time';handle.append(bubble);card.append(handle);
   handle.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();});
   handle.addEventListener('pointerdown',event=>{
    if(activeResize||verticalGenerator(card)){event.preventDefault();event.stopPropagation();return;}
    if(event.button!==0&&event.pointerType==='mouse')return;
    event.preventDefault();event.stopPropagation();
    const ss=slots(card),boundarySlot=edge==='start'?ss[0]:ss.at(-1),oldStart=card.dataset.start,oldEnd=card.dataset.end;
    if(!SLOT_TIMES[boundarySlot])return;
    const {min,max}=limits(card,edge);if(!Number.isFinite(min)||!Number.isFinite(max)||min>max)return;activeResize=card;
    let candidate=edge==='start'?minutes(oldStart):minutes(oldEnd);const oldDraggable=card.draggable;card._resizeDraggable=oldDraggable;card.draggable=false;card.classList.add('is-resizing');
    const update=clientX=>{
     const cell=cellAtX(card,clientX),bounds=cell&&SLOT_TIMES[cell.dataset.slot];if(!cell||!bounds)return;
     const rect=innerRect(cell),raw=minutes(bounds[0])+(Math.max(rect.left,Math.min(rect.right,clientX))-rect.left)/rect.width*40;
     candidate=snap(raw,min,max);
     bubble.textContent=time(candidate);paint(card,edge==='start'?time(candidate):oldStart,edge==='end'?time(candidate):oldEnd);
    };
    update(event.clientX);handle.setPointerCapture?.(event.pointerId);
    const move=e=>{e.preventDefault();update(e.clientX)};
    const finish=async e=>{
     handle.removeEventListener('pointermove',move);handle.removeEventListener('pointerup',finish);handle.removeEventListener('pointercancel',cancel);
     card.classList.remove('is-resizing');
     const next=time(candidate),before=edge==='start'?oldStart:oldEnd;
     if(next===before){paint(card,oldStart,oldEnd);unlock(card);return;}
     const plan=removalPlan(card,edge,next);
     if(plan.removeSlots.length?!confirmRemoval(plan,next):!confirm((edge==='start'?'開始':'終了')+'時刻を '+before+' → '+next+' に変更しますか？')){paint(card,oldStart,oldEnd);unlock(card);return;}
     for(const control of card.querySelectorAll('.lesson-resize-handle'))control.disabled=true;card.classList.add('is-resize-saving');message(options,'授業時刻を保存しています…');
     try{
      const saved=await post({sourceKey:card.dataset.sourceKey,edge,time:next,expectedStart:oldStart,expectedEnd:oldEnd,...plan,requestId:crypto.randomUUID?.()||String(Date.now())+'-resize'},options);
      card.dataset.start=saved.start||oldStart;card.dataset.end=saved.end||oldEnd;paint(card,card.dataset.start,card.dataset.end);
      message(options,(card.dataset.linkedId?'連結授業':'授業')+'の時刻を変更しました。');
      if(typeof options.reload==='function')await options.reload();else location.reload();
     }catch(error){paint(card,oldStart,oldEnd);message(options,error.message||String(error),true);if((error.message||'')!=='変更を取り消しました。')alert(error.message||error);}
     finally{unlock(card);}
    };
    const cancel=()=>{handle.removeEventListener('pointermove',move);handle.removeEventListener('pointerup',finish);handle.removeEventListener('pointercancel',cancel);card.classList.remove('is-resizing');card.draggable=oldDraggable;paint(card,oldStart,oldEnd);unlock(card);};
    handle.addEventListener('pointermove',move);handle.addEventListener('pointerup',finish);handle.addEventListener('pointercancel',cancel);
   });
  }
  addMobileEditor(card,options);
  paint(card,card.dataset.start,card.dataset.end);
 }
 function bind(root=document,options={}){requestAnimationFrame(()=>root.querySelectorAll('.lesson[data-source-key],.event[data-source-key]').forEach(card=>addHandles(card,options)));}
 window.matchMedia?.('(max-width: 700px)').addEventListener?.('change',()=>document.querySelectorAll('#gridWrap .lesson-resizable').forEach(card=>{if(!card.classList.contains('is-resizing'))paint(card,card.dataset.start,card.dataset.end);}));
 window.LessonResize={bind,minutes,time,snap,limits,layoutGenerator};
})();
