(()=>{
'use strict';
const get=id=>document.getElementById(id);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const text=(entry)=>[entry.date,entry.slots,entry.className,entry.subject,entry.teacher&&entry.teacher+'先生',entry.room&&entry.room+'教室'].filter(Boolean).join(' ／ ');
async function api(url,payload){
 const r=await fetch(url,payload?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)}:{cache:'no-store'});
 const j=await r.json();if(!r.ok||!j.ok)throw new Error(j.error||'振替リストを読み込めませんでした。');
 return j;
}
async function list(){
 const j=await api('lesson_transfer_api.php');
 const count=get('generatorTransferCount');if(count)count.textContent='（'+(j.entries?.length??0)+'件）';
 return Array.isArray(j.entries)?j.entries:[];
}
async function park(row){
 return api('lesson_transfer_api.php',{action:'park',sourceKey:row._sourceKey,sourceDate:row['日付'],sourceSlot:row['時間番号']});
}
async function open(target,onPlaced){
 const d=get('generatorTransferDialog');if(!d||d.open)return;
 const $=s=>d.querySelector(s),message=$('[data-transfer-message]'),items=$('[data-transfer-items]'),place=$('[data-transfer-place]'),close=$('[data-transfer-close]');
 let busy=false,entries=[],selected=null;
 d.querySelector('h2').textContent=target?'振替授業を選ぶ':'振替リスト';
 $('[data-transfer-target]').textContent=target?('配置先：'+target.date+' '+target.slot+' ／ '+(target.room||'教室未設定')):'再配置するには、コマの「＋」から「振替授業を選ぶ」を押してください。';
 place.hidden=!target;place.disabled=true;message.textContent='読み込み中…';items.replaceChildren();
 d.oncancel=e=>{if(busy)e.preventDefault();};close.onclick=()=>{if(!busy)d.close();};
 d.showModal();
 async function refresh(){
  selected=null;place.disabled=true;
  try{
   entries=await list();if(!d.open)return;
   items.innerHTML=entries.map((e,i)=>'<li><label class="transfer-option">'+(target?'<input type="radio" name="transferLesson" value="'+i+'">':'')+'<span>'+esc(text(e))+(e.linked?' <b>連結</b>':'')+'</span></label></li>').join('');
   message.textContent=entries.length?'':'振替待ちの授業はありません。';
  }catch(e){message.textContent=e.message;}
 }
 items.onchange=e=>{
  if(!e.target.matches('input[type=radio]'))return;
  selected=entries[Number(e.target.value)];place.disabled=!selected;
  if(selected?.linked){
   const slots=[...'①②③④⑤⑥⑦⑧⑨⑩⑪'],from=slots.indexOf(selected.slots[0]),to=slots.indexOf(target.slot);
   const result=[...selected.slots].map(s=>slots[slots.indexOf(s)+to-from]||'');
   if(result.some(s=>!s)){message.textContent='連結した全コマが収まる時間を選び直してください。';place.disabled=true;}
   else message.textContent=result.join('')+' に連結したまま配置します。';
  }else message.textContent='';
 };
 place.onclick=async()=>{
  if(busy||!target||!selected)return;
  busy=true;place.disabled=close.disabled=true;items.inert=true;message.textContent='配置中…';
  const input={...target,sourceKey:selected.sourceKey,transferId:selected.id};
  try{
   if(selected.linked){
    const plan=await api('lesson_group_move_api.php?'+new URLSearchParams(input));
    await api('lesson_group_move_api.php',{...input,version:plan.version,requestId:crypto.randomUUID()});
   }else await api('lesson_add_api.php',{...input,action:'restoreTransfer'});
   d.close();
   await onPlaced();
  }catch(e){
   if(d.open){
    if(e.unconfirmedWrite||e instanceof SyntaxError){await refresh();message.textContent='保存結果を確認できませんでした。一覧と配置先を確認してください。';}
    else message.textContent=e.message;
   }
  }finally{busy=false;close.disabled=false;place.disabled=!selected;items.inert=false;}
 };
 await refresh();
}
window.LessonTransferList={api,list,park,open};
})();
