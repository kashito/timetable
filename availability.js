(()=>{
const $=id=>document.getElementById(id),slots=['①','②','③','④','⑤','⑥','⑦','⑧','⑨','⑩','⑪'];
const times=['13:30–14:10','14:20–15:00','15:10–15:50','16:00–16:40','16:50–17:30','17:40–18:20','18:30–19:10','19:20–20:00','20:10–20:50','21:00–21:40','21:50–22:30'];
const arrivalTimes=['13:20','14:10','15:00','15:50','16:40','17:30','18:20','19:10','20:00','20:50','21:40'];
const iso=v=>{const m=String(v??'').trim().match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/);return m?m[1]+'-'+m[2].padStart(2,'0')+'-'+m[3].padStart(2,'0'):'';};
const submitted=e=>Array.isArray(e?.slots)&&e.slots.every(s=>slots.includes(s))&&(e.allDay||e.slots.length>0||e.availabilitySubmitted===true);
let days=[],matrix={},saved=new Map(),touched=new Map(),view=null,busy=false,canChoose=false;
let saveTimer=0,saveFlight=null,sending=new Map(),saveError='';
const SAVE_DELAY=650;
const current=()=>({teacher:$('availabilityTeacher').value,date:$('availabilityStart').value,days:$('availabilityDays').value});
function setBusy(value){
 busy=value;
 $('availabilityTeacher').disabled=value||!canChoose;
 for(const id of ['availabilityStart','availabilityDays','availabilityLoad','availabilityMode','allUnavailable','allAvailable','availabilityNote'])$(id).disabled=value;
 const retry=$('availabilityRetry');retry.hidden=!saveError;retry.disabled=value||!!saveFlight;
 $('availabilityGrid').querySelectorAll('input,button').forEach(el=>el.disabled=value);
}
function label(date){
 const set=matrix[date];
 const status=set.size===11?'終日NG':set.size?'一部NG':'全コマOK';
 return !saved.has(date)&&!touched.has(date)?'未定':status+(touched.has(date)?(saveError?'（保存できていません）':sending.get(date)===touched.get(date)?'（保存中）':'（保存待ち）'):'');
}
function draw(){
 const mode=$('availabilityMode').value,grid=$('availabilityGrid'),left=grid.scrollLeft;
 const focus=grid.contains(document.activeElement)?document.activeElement.dataset:null;
 $('availabilityHelp').textContent=(mode==='ok'?'チェックしたコマだけ勤務OKです。':'チェックしたコマがNGです。')+' 未定の日は、コマか日ごとのOK・NGを選んでください。変更した日だけ自動保存します。'+(canChoose?' 日付を押すとコマ生成を別タブで開けます。':'');
 grid.innerHTML=`<table class="ws-table ng-matrix ${mode==='ok'?'ok-mode':''}"><thead><tr><th scope="col" class="shift-date-col">日ごとの操作 / 日付</th>${slots.map((s,i)=>`<th scope="col">${s}<small class="ng-slot-time">${times[i]}</small><small class="ng-slot-arrival">（${arrivalTimes[i]}入）</small></th>`).join('')}</tr></thead><tbody>`+days.map(date=>{
  const known=saved.has(date)||touched.has(date);
  const dayLabel=`${date.slice(5)}（${['日','月','火','水','木','金','土'][new Date(date+'T00:00:00').getDay()]}）`;
  const dayLink=canChoose?`<a class="shift-generator-link" data-open-date="${date}" href="schedule_generator.php?date=${date}" target="_blank" rel="noopener" aria-label="${date}のコマ生成を別タブで開く">${dayLabel} ↗</a>`:dayLabel;
  return `<tr data-shift-date="${date}" class="${date===Workspace.today()?'today':''} ${known?'':'shift-undecided'}"><th scope="row" class="shift-date-col"><div class="shift-date-cell"><div class="shift-day-actions"><button type="button" class="ws-button" data-day="${date}" data-day-mode="ok" aria-label="${date} 全コマOK">全コマOK</button><button type="button" class="ws-button" data-day="${date}" data-day-mode="ng" aria-label="${date} 終日NG">終日NG</button></div><div class="shift-date-info">${dayLink}<small class="shift-date-status">${label(date)}</small>${saved.has(date)?ShiftUpdatedAt.markup(saved.get(date).updatedAt):''}</div></div></th>${slots.map(s=>`<td><label><input type="checkbox" aria-label="${date} ${s} ${times[slots.indexOf(s)]} ${arrivalTimes[slots.indexOf(s)]}入 ${mode.toUpperCase()}" data-date="${date}" data-slot="${s}" ${known&&(mode==='ng'?matrix[date].has(s):!matrix[date].has(s))?'checked':''}></label></td>`).join('')}</tr>`;
 }).join('')+'</tbody></table>';
 grid.scrollLeft=left;
 setBusy(busy);
 if(!busy&&focus){
  const controls=grid.querySelectorAll('input[data-date],button[data-day],a[data-open-date]');
  [...controls].find(el=>focus.openDate?el.dataset.openDate===focus.openDate:focus.date?el.dataset.date===focus.date&&el.dataset.slot===focus.slot:focus.day&&el.dataset.day===focus.day&&el.dataset.dayMode===focus.dayMode)?.focus({preventScroll:true});
 }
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
 const next=current(),d=new Date(next.date+'T00:00:00');
 if(!next.teacher||isNaN(d)){restoreView();$('availabilityMessage').textContent='先生と開始日を指定してください。';return;}
 setBusy(true);
 try{
  if(touched.size&&!await flush()){restoreView();return;}
  if(touched.size&&!await flush()){restoreView();return;} // A change queued while the previous write was still in flight.
  const j=await Workspace.api('teacher_ng_api.php');view=next;renderEntries(j.entries||[]);$('availabilityMessage').textContent='';
 }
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
 ng?matrix[date].add(slot):matrix[date].delete(slot);queue([date]);
};
function setDays(dates,ng){if(busy)return;for(const date of dates)matrix[date]=new Set(ng?slots:[]);queue(dates);}
$('availabilityGrid').onclick=e=>{const b=e.target.closest('[data-day]');if(!b)return;setDays([b.dataset.day],b.dataset.dayMode==='ng');};
$('allUnavailable').onclick=()=>setDays(days,true);$('allAvailable').onclick=()=>setDays(days,false);
function scheduleSave(){
 clearTimeout(saveTimer);
 saveTimer=setTimeout(()=>{saveTimer=0;void flush();},SAVE_DELAY);
}
function queue(dates){
 if(!view||!dates.length)return;
 const inputNote=$('availabilityNote').value;
 for(const date of dates)touched.set(date,{date,slots:[...matrix[date]],note:inputNote||touched.get(date)?.note||saved.get(date)?.note||'',inputNote});
 saveError='';$('availabilityMessage').textContent='変更を自動保存します…';draw();scheduleSave();
}
function flush(){
 clearTimeout(saveTimer);saveTimer=0;
 if(saveFlight)return saveFlight;
 if(!view||!touched.size)return Promise.resolve(true);
 const teacher=view.teacher;
 const batch=[...touched.values()].sort((a,b)=>a.date.localeCompare(b.date));
 sending=new Map(batch.map(d=>[d.date,d]));saveError='';
 $('availabilityMessage').textContent='保存中…';draw();
 saveFlight=(async()=>{
  try{
   const response=await Workspace.api('teacher_ng_api.php',{action:'grid',teacher,days:batch.map(({inputNote,...d})=>d)});
   const entries=new Map((response.entries||[]).filter(e=>e.teacher===teacher&&submitted(e)).map(e=>[iso(e.date),e]));
   if(batch.some(d=>!entries.has(d.date)))throw new Error('保存結果を確認できませんでした。');
   for(const d of batch){
    const entry=entries.get(d.date);saved.set(d.date,entry);
    if(touched.get(d.date)!==d)continue;
    touched.delete(d.date);matrix[d.date]=new Set(entry.allDay?slots:entry.slots);
   }
   const note=$('availabilityNote');
   if(!touched.size&&note.value&&batch.some(d=>d.inputNote===note.value))note.value='';
   $('availabilityMessage').textContent=touched.size?'残りの変更を保存します…':batch.length+'日分を保存しました。'+(response.notified?'シフト変更を管理者へ通知しました。':'');
   return true;
  }catch(e){
   clearTimeout(saveTimer);saveTimer=0;
   saveError=e.message||'通信に失敗しました。';
   $('availabilityMessage').textContent='自動保存できませんでした。画面の変更は残っています。'+saveError;
   return false;
  }finally{
   saveFlight=null;sending.clear();draw();
   if(touched.size&&!saveError&&!saveTimer&&!busy)scheduleSave();
  }
 })();
 return saveFlight;
}
$('availabilityRetry').onclick=()=>void flush();
window.addEventListener('beforeunload',e=>{if(touched.size){e.preventDefault();e.returnValue='';}});
setBusy(false);
})();
