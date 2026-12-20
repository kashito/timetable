(()=>{'use strict';const host=document.getElementById('gridWrap')||document.getElementById('schedule')||document.getElementById('classScheduleList');if(!host)return;const student=location.pathname.endsWith('/student.html'),esc=Workspace.esc;
let data={events:[],schools:[]},seq=0,queued=false,school='',studentName='',loaded=false;
try{school=student?'':sessionStorage.getItem('calendar.school')||'';}catch(e){}
const bar=document.createElement('div');bar.className='ce-calendar-bar';bar.id='calendarEventBar';bar.innerHTML=`${student?'<span id="calendarStudentSchool">所属学校を確認中…</span>':'<label>学校行事 <select id="calendarSchoolFilter"><option value="">全校を表示</option></select></label>'}<a id="calendarNoticesListLink" href="notices.html">学校行事・塾のお知らせ一覧</a><button id="calendarNoticesRestore" type="button" hidden>非表示のお知らせを戻す</button><span id="calendarNoticeStatus" class="ce-sr-only" role="status"></span><button id="calendarEventsReload" type="button">再読み込み</button><span id="calendarEventsMessage" class="ce-calendar-message" role="status"></span>`;host.before(bar);
const countdownTypes=['test','exam','mock','event'];
const globalCountdowns=student?document.getElementById('studentGlobalCountdowns'):null;
const countdownToday=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Tokyo'});
function renderGlobalCountdowns(){
 if(!globalCountdowns)return;
 const today=countdownToday(),list=data.events.filter(e=>e.kind==='notice'&&!e.targetClasses?.length&&countdownTypes.includes(e.category)&&e.startDate>=today)
  .sort((a,b)=>a.startDate.localeCompare(b.startDate)||a.title.localeCompare(b.title,'ja'));
 globalCountdowns.hidden=!list.length;
 const html=list.map(e=>{
  const days=Math.round((Date.parse(e.startDate+'T00:00:00Z')-Date.parse(today+'T00:00:00Z'))/86400000);
  return `<a href="notices.html?id=${encodeURIComponent(e.id)}"><span>${esc(e.title)}<small>${esc(e.startDate.replaceAll('-','/'))}</small></span><strong>${days?'あと '+days+' 日':'本日'}</strong></a>`;
 }).join('');
 if(globalCountdowns.innerHTML!==html)globalCountdowns.innerHTML=html;
}
if(globalCountdowns){setInterval(renderGlobalCountdowns,30000);window.addEventListener('focus',renderGlobalCountdowns);}
// Preferences apply only to these timetable cards, never to the notice list or published data.
const noticeStoragePrefix='timetable.hiddenAnnouncements.v1:';
const noticeMemory=new Map();
const hideable=r=>r.kind==='notice'&&r.category==='announcement';
const noticeKey=()=>noticeStoragePrefix+JSON.stringify([StaffAuth.user?.id||'',student?(window.StudentSchedule?.getStudentName()||''):'']);
const restore=document.getElementById('calendarNoticesRestore');
const noticeStatus=document.getElementById('calendarNoticeStatus');
function hiddenNotices(key=noticeKey()){
 if(noticeMemory.has(key))return noticeMemory.get(key);
 try{const ids=JSON.parse(localStorage.getItem(key)||'[]');return new Set(Array.isArray(ids)?ids.filter(id=>typeof id==='string'):[]);}
 catch(_){return new Set();}
}
function storeHidden(key,ids){
 try{
  if(ids.size)localStorage.setItem(key,JSON.stringify([...ids]));else localStorage.removeItem(key);
  noticeMemory.delete(key);
  return true;
 }catch(_){noticeMemory.set(key,ids);return false;}
}
function dayItem(r,date){
 const href='notices.html?id='+encodeURIComponent(r.id);
 const countdown=countdownTypes.includes(r.category);
 const anchor=`<a class="${r.kind==='notice'?'ce-notice':''} ${countdown?'ce-countdown':''}" href="${href}" title="${esc((r.schoolName?r.schoolName+'：':'')+r.title)}">${r.kind==='notice'?'📢 ':esc(r.schoolName)+'：'}${esc(r.title)}${countdown&&date<=r.startDate?'（あと'+Math.round((Date.parse(r.startDate+'T00:00:00Z')-Date.parse(date+'T00:00:00Z'))/86400000)+'日）':''}</a>`;
 return hideable(r)?`<span class="ce-announcement-card">${anchor}<button type="button" class="ce-announcement-hide" data-hide-announcement="${esc(r.id)}" aria-label="この情報を表示しない：${esc(r.title)}">この情報を表示しない</button></span>`:anchor;
}
function decorate(){
 renderGlobalCountdowns();
 const hidden=hiddenNotices();
 restore.hidden=!hidden.size;
 host.querySelectorAll('[data-calendar-date]').forEach(el=>{
  const date=el.dataset.calendarDate.replaceAll('/','-');
  const events=data.events.filter(r=>!(hideable(r)&&hidden.has(r.id))&&(r.startDate<=date||(countdownTypes.includes(r.category)&&(student||Math.round((Date.parse(r.startDate+'T00:00:00Z')-Date.parse(date+'T00:00:00Z'))/86400000)<=14)))&&date<=r.endDate&&(!school||student||r.kind==='notice'||r.schoolId===school));
  const preview=[...new Map([...events.filter(r=>r.kind==='school').slice(0,1),...events.filter(r=>r.kind==='notice').slice(0,1),...events].map(r=>[r.id,r])).values()].slice(0,student||el.dataset.calendarFull==='1'?events.length:2);
  const label=el.parentElement.querySelector('.whole-day-events-label');
  if(label){const text='学校行事・お知らせ '+events.length+'件';if(label.textContent!==text)label.textContent=text;}
  if(student)el.classList.add('ce-student-events');
  const html=preview.map(r=>dayItem(r,date)).join('')+(!student&&events.length>2&&el.dataset.calendarFull!=='1'?`<a href="notices.html?date=${date}${school?'&school='+encodeURIComponent(school):''}">ほか${events.length-2}件</a>`:'');
  if(el.innerHTML!==html)el.innerHTML=html;
 });
}
restore.onclick=()=>{
 storeHidden(noticeKey(),new Set());
 decorate();
 noticeStatus.textContent='非表示にしたお知らせを時間割に戻しました。';
 document.getElementById('calendarNoticesListLink').focus({preventScroll:true});
};
window.addEventListener('storage',e=>{if(e.key===null||e.key===noticeKey())enqueue();});
function enqueue(){if(queued)return;queued=true;requestAnimationFrame(()=>{queued=false;decorate();});}
async function load(){const call=++seq;loaded=false;if(student){data={events:[],schools:[]};decorate();studentName=window.StudentSchedule?.getStudentName()||'';document.getElementById('calendarStudentSchool').textContent='所属学校を確認中…';}document.getElementById('calendarEventsMessage').textContent='読み込み中…';try{const j=await Workspace.api('calendar_events_api.php'+(student?'?student='+encodeURIComponent(studentName):''));if(seq!==call)return;data=j;loaded=true;if(student)document.getElementById('calendarStudentSchool').textContent=data.studentSchool?'所属学校：'+data.studentSchool.name:studentName?'所属学校が未登録です。塾へ登録を依頼してください。':'生徒名を選ぶと、所属学校の行事を表示します。';else{const el=document.getElementById('calendarSchoolFilter');el.innerHTML='<option value="">全校を表示</option>'+j.schools.map(s=>`<option value="${s.id}">${esc(s.name)}</option>`).join('');if(!j.schools.some(s=>s.id===school))school='';el.value=school;}document.getElementById('calendarEventsMessage').textContent='';decorate();}catch(e){if(seq!==call)return;data={events:[],schools:[]};decorate();document.getElementById('calendarEventsMessage').textContent='行事・お知らせを読み込めません。再読み込みしてください。';if(student)document.getElementById('calendarStudentSchool').textContent='所属学校を確認できません。';}}
document.getElementById('calendarEventsReload').onclick=load;document.getElementById('calendarSchoolFilter')?.addEventListener('change',e=>{school=e.target.value;try{sessionStorage.setItem('calendar.school',school);}catch(err){}decorate();});
new MutationObserver(enqueue).observe(host,{childList:true,subtree:true});document.addEventListener('student-selection-changed',()=>{const next=window.StudentSchedule?.getStudentName()||'';if(next!==studentName)load();else enqueue();});document.addEventListener('history-window-change',enqueue);
host.addEventListener('click',e=>{
 const button=e.target.closest('button[data-hide-announcement]');
 if(!button){if(e.target.closest('.ce-day-events a'))e.stopPropagation();return;}
 e.preventDefault();e.stopPropagation();
 const id=button.dataset.hideAnnouncement;
 if(!data.events.some(r=>r.id===id&&hideable(r)))return;
 const day=button.closest('.ce-day-events'),key=noticeKey(),ids=hiddenNotices(key);
 ids.add(id);
 const saved=storeHidden(key,ids);
 decorate();
 noticeStatus.textContent=saved?'お知らせを時間割から非表示にしました。一覧では引き続き確認できます。':'この画面で非表示にしました。ブラウザーに設定を保存できなかったため、開き直すと再表示されます。';
 (day?.querySelector('a')||document.getElementById('calendarNoticesListLink')).focus({preventScroll:true});
});window.addEventListener('pageshow',e=>{if(e.persisted)load();});window.CalendarView={reload:load,get loaded(){return loaded;}};StaffAuth.ready.then(load);
})();
