(()=>{
const $=id=>document.getElementById(id),slots=['①','②','③','④','⑤','⑥','⑦','⑧','⑨','⑩','⑪'];
const times=['13:30–14:10','14:20–15:00','15:10–15:50','16:00–16:40','16:50–17:30','17:40–18:20','18:30–19:10','19:20–20:00','20:10–20:50','21:00–21:40','21:50–22:30'];
const arrivalTimes=['13:20','14:10','15:00','15:50','16:40','17:30','18:20','19:10','20:00','20:50','21:40'];
const iso=v=>{const m=String(v??'').trim().match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/);return m?m[1]+'-'+m[2].padStart(2,'0')+'-'+m[3].padStart(2,'0'):'';};
const submitted=e=>Array.isArray(e?.slots)&&e.slots.every(s=>slots.includes(s))&&(e.allDay||e.slots.length>0||e.availabilitySubmitted===true);
let days=[],matrix={},saved=new Map(),touched=new Set(),view=null,busy=false,canChoose=false;
const current=()=>({teacher:$('availabilityTeacher').value,date:$('availabilityStart').value,days:$('availabilityDays').value});
function setBusy(value){
 busy=value;
 $('availabilityTeacher').disabled=value||!canChoose;
 for(const id of ['availabilityStart','availabilityDays','availabilityLoad','availabilityMode','allUnavailable','allAvailable','availabilityNote'])$(id).disabled=value;
 $('availabilitySave').disabled=value||!touched.size;
 $('availabilityGrid').querySelectorAll('input,button').forEach(el=>el.disabled=value);
}
function label(date){
 const set=matrix[date];
 const status=set.size===11?'終日NG':set.size?'一部NG':'全コマOK';
 return !saved.has(date)&&!touched.has(date)?'未定':status+(touched.has(date)?'（未保存）':'');
}
function draw(){
 const mode=$('availabilityMode').value,grid=$('availabilityGrid'),left=grid.scrollLeft;
 $('availabilityHelp').textContent=(mode==='ok'?'チェックしたコマだけ勤務OKです。':'チェックしたコマがNGです。')+' 未定の日は、コマか日ごとのOK・NGを選んでください。操作した日だけ保存します。';
 grid.innerHTML=`<table class="ws-table ng-matrix ${mode==='ok'?'ok-mode':''}"><thead><tr><th scope="col" class="shift-date-col">日ごとの操作 / 日付</th>${slots.map((s,i)=>`<th scope="col">${s}<small class="ng-slot-time">${times[i]}</small><small class="ng-slot-arrival">（${arrivalTimes[i]}入）</small></th>`).join('')}</tr></thead><tbody>`+days.map(date=>{
  const known=saved.has(date)||touched.has(date);
  return `<tr data-shift-date="${date}" class="${date===Workspace.today()?'today':''} ${known?'':'shift-undecided'}"><th scope="row" class="shift-date-col"><div class="shift-date-cell"><div class="shift-day-actions"><button type="button" class="ws-button" data-day="${date}" data-day-mode="ok" aria-label="${date} 全コマOK">全コマOK</button><button type="button" class="ws-button" data-day="${date}" data-day-mode="ng" aria-label="${date} 終日NG">終日NG</button></div><div class="shift-date-info">${date.slice(5)}（${['日','月','火','水','木','金','土'][new Date(date+'T00:00:00').getDay()]}）<small class="shift-date-status">${label(date)}</small>${saved.has(date)?ShiftUpdatedAt.markup(saved.get(date).updatedAt):''}</div></div></th>${slots.map(s=>`<td><label><input type="checkbox" aria-label="${date} ${s} ${times[slots.indexOf(s)]} ${arrivalTimes[slots.indexOf(s)]}入 ${mode.toUpperCase()}" data-date="${date}" data-slot="${s}" ${known&&(mode==='ng'?matrix[date].has(s):!matrix[date].has(s))?'checked':''}></label></td>`).join('')}</tr>`;
 }).join('')+'</tbody></table>';
 grid.scrollLeft=left;
 setBusy(busy);
}
function renderEntries(entries){
 const first=new Date(view.date+'T00:00:00');days=[];matrix={};saved=new Map();
 for(const entry of entries)if(entry.teacher===view.teacher&&submitted(entry))saved.set(iso(entry.date),entry);
 for(let i=0;i<Number(view.days);i++){
  const d=new Date(first);d.setDate(d.getDate()+i);const date=d.toLocaleDateString('sv-SE');days.push(date);
  const e=saved.get(date);matrix[date]=new Set(e?.allDay?slots:e?.slots||[]);
 }
 touched.clear();draw();
}
function restoreView(){if(!view)return;const teacher=$('availabilityTeacher'), date=$('availabilityStart'),daysSelect=$('availabilityDays');teacher.value=view.teacher;date.value=view.date;daysSelect.value=view.days;}
async function load(){
 if(busy)return;
 if(touched.size&&!confirm('未保存の変更を取り消して、期間を読み直しますか？')){restoreView();return;}
 const next=current(),d=new Date(next.date+'T00:00:00');
 if(!next.teacher||isNaN(d)){restoreView();$('availabilityMessage').textContent='先生と開始日を指定してください。';return;}
 setBusy(true);
 try{const j=await Workspace.api('teacher_ng_api.php');view=next;renderEntries(j.entries||[]);$('availabilityMessage').textContent='';}
 catch(e){restoreView();$('availabilityMessage').textContent=e.message;}
 finally{setBusy(false);}
}
StaffAuth.ready.then(async j=>{
 await Workspace.ready;const me=j.user;if(!me)return;
 canChoose=me.role==='admin';let names=[me.name];
 if(canChoose){const [data,ng]=await Promise.all([Workspace.api('data_api.php'),Workspace.api('teacher_ng_api.php')]);names=[...new Set([me.name,...data.schedule.map(r=>r['担当講師']).filter(Boolean),...(ng.entries||[]).map(r=>r.teacher).filter(Boolean)])];}
 $('availabilityTeacher').innerHTML=names.map(n=>`<option>${Workspace.esc(n)}</option>`).join('');$('availabilityTeacher').disabled=!canChoose;
 const params=new URLSearchParams(location.search),date=params.get('date')||'',teacher=params.get('teacher'),parsed=new Date(date+'T00:00:00');
 if(canChoose&&names.includes(teacher))$('availabilityTeacher').value=teacher;
 $('availabilityStart').value=iso(date)===date&&!isNaN(parsed)&&parsed.toLocaleDateString('sv-SE')===date?date:Workspace.today();
 await load();
}).catch(e=>$('availabilityMessage').textContent=e.message);
$('availabilityLoad').onclick=load;$('availabilityTeacher').onchange=load;$('availabilityMode').onchange=draw;
$('availabilityGrid').onchange=e=>{
 const {date,slot}=e.target.dataset;if(busy||!date||!matrix[date])return;
 const okMode=$('availabilityMode').value==='ok';
 // For a new day in OK mode begin with no approved periods, not implicit all-OK.
 if(!saved.has(date)&&!touched.has(date)&&okMode)matrix[date]=new Set(slots);
 const ng=okMode?!e.target.checked:e.target.checked;
 ng?matrix[date].add(slot):matrix[date].delete(slot);touched.add(date);draw();
 $('availabilityGrid').querySelector(`input[data-date="${date}"][data-slot="${slot}"]`)?.focus({preventScroll:true});
};
function setDays(dates,ng){if(busy)return;for(const date of dates){matrix[date]=new Set(ng?slots:[]);touched.add(date);}draw();}
$('availabilityGrid').onclick=e=>{const b=e.target.closest('[data-day]');if(!b)return;setDays([b.dataset.day],b.dataset.dayMode==='ng');};
$('allUnavailable').onclick=()=>setDays(days,true);$('allAvailable').onclick=()=>setDays(days,false);
$('availabilitySave').onclick=async()=>{
 if(busy||!touched.size||!view)return;
 setBusy(true);
 try{
  const note=$('availabilityNote').value;
  const changed=days.filter(date=>touched.has(date)).map(date=>({date,slots:[...matrix[date]],note:note||saved.get(date)?.note||''}));
  const j=await Workspace.api('teacher_ng_api.php',{action:'grid',teacher:view.teacher,days:changed});
  renderEntries(j.entries||[]);$('availabilityNote').value='';
  $('availabilityMessage').textContent=changed.length+'日分を保存しました。'+(j.notified?'シフト変更を管理者へ通知しました。':'');
 }catch(e){$('availabilityMessage').textContent=e.message;}
 finally{setBusy(false);}
};
window.addEventListener('beforeunload',e=>{if(touched.size){e.preventDefault();e.returnValue='';}});
setBusy(false);
})();
