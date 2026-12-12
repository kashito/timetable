(()=>{
'use strict';
const host=document.getElementById('schedule')||document.getElementById('grid');if(!host||!window.Workspace)return;
const due=host.dataset.homeworkSummaryMode==='due', rendered=new WeakMap();
let records={},loading=false,reload=false,queued=false;
const text=value=>String(value||'').trim();
const filter=id=>document.getElementById(id)?.value||'';
function cardClass(card){return text(card.dataset.class||card.querySelector('.event-title,.lesson>strong,strong')?.textContent)||'クラス未設定';}
function entries(date){
 const cards=[...host.querySelectorAll(`[data-date="${CSS.escape(date)}"][data-key]`)].filter(card=>card.matches('.event,.lesson'));
 if(due){
  const classes=new Set(cards.map(cardClass)), classFilter=document.getElementById('classFilter'), selectedClass=classFilter?.value||'';
  const availableClasses=new Set(Array.from(classFilter?.options||[],option=>option.value).filter(Boolean));
  const constrained=['teacherFilter','generatorRoomFilter','generatorStudentFilter'].some(filter);
  return (records[date]||[]).filter(item=>(!selectedClass||selectedClass===item.className)&&(classes.has(item.className)||item.explicit&&!constrained&&availableClasses.has(item.className)))
   .map(item=>({cls:item.className||'クラス未設定',line:item.text,time:item.dueTime,assignedBy:Array.isArray(item.assignedBy)?item.assignedBy.map(text).filter(Boolean):[]}));
 }
 const found=new Map();
 for(const card of cards){const homework=text(records[card.dataset.key||'']?.homework);if(!homework)continue;
  const cls=cardClass(card);for(const line of homework.replace(/\r/g,'').split('\n').map(text).filter(Boolean))found.set(cls+'\0'+line,{cls,line});
 }
 return [...found.values()];
}
function decorate(){
 host.querySelectorAll('[data-homework-date]').forEach(container=>{
  const items=entries(container.dataset.homeworkDate),signature=JSON.stringify(items);
  if(rendered.get(container)===signature)return;
  rendered.set(container,signature);container.replaceChildren();
  if(items.length){const label=document.createElement('strong');label.className='whole-day-homework-label';label.textContent=due?'📚 この日までの宿題':'📚 宿題';container.append(label);}
  for(const {cls,line,time,assignedBy} of items){
   const item=document.createElement('span');item.className='whole-day-homework-item';const name=document.createElement('b');name.textContent=cls;
   item.append(name,document.createTextNode('：'+line+(time?'（'+time+'まで）':'')+(assignedBy?.length?'（'+assignedBy.join('・')+'）':'')));container.append(item);
  }
  container.hidden=!items.length;container.closest('.teacher-day-info')?.classList.toggle('has-homework',!!items.length);
 });
}
function enqueue(){if(queued)return;queued=true;requestAnimationFrame(()=>{queued=false;decorate();});}
async function load(){
 if(loading){reload=true;return;}loading=true;
 try{
  const endpoint=due?'lesson_record_api.php?action=generator_due_homework':'lesson_record_api.php?action=homework';
  const result=await Workspace.api(endpoint+'&v='+Date.now());records=(due?result.days:result.records)||{};decorate();
 }catch(error){console.warn('宿題一覧を読み込めませんでした',error);}
 finally{loading=false;if(reload){reload=false;load();}}
}
new MutationObserver(enqueue).observe(host,{childList:true,subtree:true});
document.addEventListener('lesson-recording-saved',load);window.addEventListener('focus',load);
if(due)document.addEventListener('generator-schedule-changed',()=>StaffAuth.ready.then(load));
StaffAuth.ready.then(load);
})();
