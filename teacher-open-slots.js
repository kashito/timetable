(()=>{'use strict';const host=document.getElementById('grid')||document.getElementById('schedule');if(!host)return;
const times={'①':'13:30–14:10','②':'14:20–15:00','③':'15:10–15:50','④':'16:00–16:40','⑤':'16:50–17:30','⑥':'17:40–18:20','⑦':'18:30–19:10','⑧':'19:20–20:00','⑨':'20:10–20:50','⑩':'21:00–21:40','⑪':'21:50–22:30'},esc=Workspace.esc;
let days={},loading=false,reloadPending=false,error='',queued=false,layoutChanged=false,request=0,scope='self';const open=new Set(),people=new Map();
function dates(){return [...new Set([...host.querySelectorAll('[data-info-date]')].map(el=>el.dataset.infoDate))];}
// The API already excludes unsubmitted and assigned periods for the viewer.
function availableSummary(rows){
 const order=Object.keys(times), slotsByTeacher=new Map(), counts=new Map();
 for(const row of rows){
  if(!slotsByTeacher.has(row.teacher))slotsByTeacher.set(row.teacher,new Set());
  for(const slot of row.slots)if(Object.hasOwn(times,slot))slotsByTeacher.get(row.teacher).add(slot);
 }
 for(const set of slotsByTeacher.values()){
  const slots=order.filter(slot=>set.has(slot)).join('');
  if(slots)counts.set(slots,(counts.get(slots)||0)+1);
 }
 const groups=[...counts].sort(([a],[b])=>{
  for(let i=0;i<Math.min(a.length,b.length);i++){
   const diff=order.indexOf(a[i])-order.indexOf(b[i]);if(diff)return diff;
  }
  return b.length-a.length;
 });
 const items=groups.map(([slots,count])=>'<span class="teacher-open-count" aria-label="'+count+'名：'+esc([...slots].join(' '))+'">'+count+esc(slots)+'</span>');
 return '勤務OK・未割当 '+(items.length?items.join(' '):'なし');
}
function render(){if(!StaffAuth.user)return;for(const parent of host.querySelectorAll('[data-info-date]')){const date=parent.dataset.infoDate;let box=parent.querySelector('.teacher-open-shifts');if(!box){box=document.createElement('details');box.className='teacher-open-shifts';box.dataset.openShiftDate=date;box.addEventListener('toggle',event=>{if(event.target===box){box.open?open.add(date):open.delete(date);}else if(event.target.matches('.teacher-open-person'))people.set(date+'|'+event.target.dataset.teacher,event.target.open);},true);parent.append(box);parent.classList.add('has-open-shifts');}const rows=days[date]||[],summary=error?'勤務OK・未割当：確認できません':!Object.hasOwn(days,date)?'勤務OK・未割当：確認中…':availableSummary(rows),html='<summary>'+summary+'</summary>'+(error?'<p role="status">勤務予定を再確認してください。<button type="button" data-open-shift-reload>再読み込み</button></p>':!Object.hasOwn(days,date)?'':'<small>'+(scope==='self'?'自分の勤務予定のみ。':'')+'勤務提出が確認できたコマのみ。未確認は含みません。</small>'+(rows.length?'<ul>'+rows.map(row=>'<li><details class="teacher-open-person" data-teacher="'+esc(row.teacher)+'" '+((people.get(date+'|'+row.teacher)??(rows.length===1||!matchMedia('(max-width:640px)').matches))?'open':'')+'><summary><strong>'+esc(row.teacher)+'先生</strong><span class="teacher-open-slot-keys">'+esc(row.slots.join(''))+'</span></summary><div>'+row.slots.map(slot=>'<span class="teacher-open-slot"><b>'+esc(slot)+'</b> '+esc(times[slot])+'</span>').join('')+'</div></details></li>').join('')+'</ul>':'<p>確認済みの空きコマはありません。</p>'));
 if(box._openSlotsHTML!==html){const wasOpen=box.open;box._openSlotsHTML=html;box.innerHTML=html;box.open=wasOpen||open.has(date);}}}
function enqueue(){if(queued)return;queued=true;requestAnimationFrame(()=>{queued=false;const changed=layoutChanged;layoutChanged=false;render();if(changed||(!loading&&!error&&dates().some(date=>!Object.hasOwn(days,date))))load();});}
async function load(){if(!StaffAuth.user)return;if(loading){reloadPending=true;return;}const selected=dates();if(!selected.length)return;loading=true;error='';const ticket=++request;try{const result={};for(let i=0;i<selected.length;i+=31){const r=await fetch('teacher_open_slots_api.php?dates='+encodeURIComponent(selected.slice(i,i+31).join(',')),{cache:'no-store'}),j=await r.json();if(!r.ok||!j.ok)throw Error(j.error||'勤務予定を確認できません');scope=j.scope;Object.assign(result,j.days);}if(ticket===request)days=result;}catch(e){if(ticket===request){days={};error=e.message;}}finally{loading=false;render();if(reloadPending){reloadPending=false;load();return;}if(!error&&dates().some(date=>!Object.hasOwn(days,date)))enqueue();}}
host.addEventListener('click',e=>{if(e.target.closest('[data-open-shift-reload]')){e.stopPropagation();load();}});new MutationObserver(records=>{if(records.some(record=>[...record.addedNodes].some(node=>node.nodeType===1&&(node.matches('[data-info-date]')||node.querySelector('[data-info-date]')))))layoutChanged=true;enqueue();}).observe(host,{childList:true,subtree:true});
StaffAuth.ready.then(()=>{render();load();});window.addEventListener('focus',load);window.addEventListener('storage',e=>{if(e.key==='teacher-open-slots-saved')load();});document.addEventListener('teacher-open-slots-saved',load);setInterval(()=>{if(!document.hidden)load();},60000);
})();
