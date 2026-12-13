(()=>{
'use strict';
const host=document.getElementById('grid')||document.getElementById('schedule');
if(!host||!window.StaffAuth)return;
const selector='.event[data-date][data-key],.lesson[data-date][data-key],.list-item[data-date][data-key]';
const slots='①②③④⑤⑥⑦⑧⑨⑩⑪';
let timer,revision=0,active=false;
function cards(){return [...host.querySelectorAll(selector)];}
function paint(data){
 for(const card of cards()){
  let keys=[card.dataset.key];
  try{const linked=JSON.parse(card.dataset.linkedKeys||'null');if(Array.isArray(linked))keys=linked;}catch{}
  const used=new Set(keys.flatMap(key=>data.get(key)||[]));
  const match=[...slots].filter(slot=>used.has(slot));
  card.classList.toggle('teacher-ng-conflict',match.length>0);
  let label=card.querySelector(':scope > .teacher-ng-badge');
  if(!match.length){label?.remove();continue;}
  if(!label){label=document.createElement('span');label.className='teacher-ng-badge';card.prepend(label);}
  const text='勤務NG '+match.join('');
  if(label.textContent!==text)label.textContent=text;
  label.title=text;
 }
}
function enqueue(){
 revision++;clearTimeout(timer);timer=setTimeout(refresh,120);
}
async function refresh(){
 if(!StaffAuth.user){paint(new Map());return;}
 if(active)return;
 const ticket=revision,dates=[...new Set(cards().map(card=>card.dataset.date).filter(d=>/^\d{4}-\d{2}-\d{2}$/.test(d)))];
 const data=new Map();
 active=true;
 try{
  for(let i=0;i<dates.length;i+=31){
   const response=await fetch('teacher_ng_conflicts_api.php?dates='+encodeURIComponent(dates.slice(i,i+31).join(',')),{cache:'no-store'});
   if(ticket!==revision)return;
   if(!response.ok)continue;
   const result=await response.json();
   if(result.ok)for(const rows of Object.values(result.days||{}))for(const entry of rows)data.set(entry.key,[...(data.get(entry.key)||[]),...entry.slots]);
  }
 }catch{}finally{
  active=false;
  if(ticket===revision)paint(StaffAuth.user?data:new Map());else enqueue();
 }
}
new MutationObserver(records=>{
 if(records.some(record=>[...record.addedNodes,...record.removedNodes].some(node=>node.nodeType===1&&(node.matches(selector)||node.querySelector(selector)))))enqueue();
}).observe(host,{childList:true,subtree:true});
StaffAuth.ready.then(enqueue);
window.addEventListener('focus',enqueue);
window.addEventListener('storage',event=>{if(event.key==='teacher-open-slots-saved')enqueue();});
document.addEventListener('teacher-open-slots-saved',enqueue);
setInterval(()=>{if(!document.hidden)enqueue();},60000);
})();
