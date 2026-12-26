
(function(){
'use strict';

const FILE='schedule.xlsx';
const ROOMS=['','青','黄','白','ガラス','PC','自宅可','__OTHER__'];
const ROOM_LABEL={'':'未設定','青':'青','黄':'黄','白':'白','ガラス':'ガラス','PC':'PC','自宅可':'自宅可','__OTHER__':'その他'};
const SLOT_KEYS=['①','②','③','④','⑤','⑥','⑦','⑧','⑨','⑩','⑪'];
const SLOTS={'①':['13:30','14:10'],'②':['14:20','15:00'],'③':['15:10','15:50'],'④':['16:00','16:40'],'⑤':['16:50','17:30'],'⑥':['17:40','18:20'],'⑦':['18:30','19:10'],'⑧':['19:20','20:00'],'⑨':['20:10','20:50'],'⑩':['21:00','21:40'],'⑪':['21:50','22:30']};

let excelRows=[], addedRows=[], edits={}, allRows=[];
let scheduleLoaded=false,visibleStart='',visibleDays=7,availableDays=0;
let templatePromise=null;
window.getCurrentScheduleRows=()=>allRows.map(r=>({date:r['日付'],teacher:r['担当講師'],slot:r['時間番号'],dayType:r['日区分']}));
let studentRows=[];
let hiddenClassNames=new Set();
let baseWorkbook=null;
let baseWorkbookName='schedule.xlsx';
let baseSheetName='時間割データ';
let draggedSourceKey='';
let generatorClassState={},generatorOpsLoaded=false;
const $=id=>document.getElementById(id);
function genHoliday(date){const iso=generatorDateToIso(date);return !!(window.SchoolHolidays&&SchoolHolidays.isHoliday(iso));}
function genHolidayControl(date){const iso=generatorDateToIso(date),on=genHoliday(date);return `<label class="school-holiday-toggle"><input type="checkbox" class="school-holiday-check" data-date="${esc(iso)}" ${on?'checked':''}><span>塾休み</span></label>`;}
function bindGeneratorHolidayChecks(root=document){root.querySelectorAll('.school-holiday-check').forEach(el=>{el.onchange=async e=>{e.stopPropagation();const before=!el.checked;el.disabled=true;try{await SchoolHolidays.set(el.dataset.date,el.checked);render();}catch(err){el.checked=before;alert(err.message||'休講日を保存できませんでした');}finally{el.disabled=false;}};});}
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

function setTypeValue(value){
  const known=['授業','演習','補習','テスト','休み・キャンプ・OFF'];
  const v=String(value||'授業').trim()||'授業';
  if(known.includes(v)){
    $('fTypeSelect').value=v;
    $('fTypeCustom').value='';
    $('fTypeCustom').classList.add('hidden');
  }else{
    $('fTypeSelect').value='__CUSTOM__';
    $('fTypeCustom').value=v;
    $('fTypeCustom').classList.remove('hidden');
  }
}
function getTypeValue(){
  return $('fTypeSelect').value==='__CUSTOM__'
    ? String($('fTypeCustom').value||'').trim()
    : String($('fTypeSelect').value||'').trim();
}


function excelDate(v){
  if(v instanceof Date) return `${v.getFullYear()}/${String(v.getMonth()+1).padStart(2,'0')}/${String(v.getDate()).padStart(2,'0')}`;
  if(typeof v==='number'){
    const d=XLSX.SSF.parse_date_code(v);
    if(d) return `${d.y}/${String(d.m).padStart(2,'0')}/${String(d.d).padStart(2,'0')}`;
  }
  const s=String(v||'').trim().replaceAll('-','/');
  const m=s.match(/(\d{4})\/(\d{1,2})\/(\d{1,2})/);
  return m?`${m[1]}/${m[2].padStart(2,'0')}/${m[3].padStart(2,'0')}`:s;
}


function isoToGeneratorDate(v){
  const m=String(v||'').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m?`${m[1]}/${m[2]}/${m[3]}`:String(v||'').trim();
}
function generatorDateToIso(v){
  const m=String(v||'').trim().match(/^(\d{4})[\/-](\d{1,2})[\/-](\d{1,2})$/);
  return m?`${m[1]}-${String(+m[2]).padStart(2,'0')}-${String(+m[3]).padStart(2,'0')}`:'';
}

function weekdayLabel(s){
  const d=dateObj(s);
  return d?['日','月','火','水','木','金','土'][d.getDay()]:'';
}
function dateObj(s){
  const m=String(s).match(/(\d{4})\/(\d{2})\/(\d{2})/);
  return m?new Date(+m[1],+m[2]-1,+m[3]):null;
}
function isPast(s){
  const d=dateObj(s);
  if(!d) return false;
  d.setHours(23,59,59,999);
  return d<Date.now();
}
function roomKey(v){
  const s=String(v||'').trim();
  if(!s) return '';
  return ROOMS.includes(s)&&s!=='__OTHER__'?s:'__OTHER__';
}

function roomClass(room){
  switch(room){
    case '青': return 'room-blue';
    case '黄': return 'room-yellow';
    case '白': return 'room-white';
    case 'ガラス': return 'room-glass';
    case 'PC': return 'room-pc';
    case '自宅可': return 'room-home';
    case '__OTHER__': return 'room-other';
    default: return 'room-unset';
  }
}

function sourceKey(r,index){
  if(r['_sourceKey']) return String(r['_sourceKey']);
  if(r['_追加ID']) return 'ADD:'+r['_追加ID'];
  return 'XLSX:'+[
    index,
    excelDate(r['日付']),
    String(r['時間番号']||'').trim(),
    String(r['クラス']||'').trim(),
    String(r['担当講師']||'').trim()
  ].join('|');
}
function normalizeRoom(value){
  const room=String(value||'').trim();

  // 時間番号が誤って教室欄に入ったデータは「未設定」として扱う
  if(/^[①②③④⑤⑥⑦⑧⑨⑩⑪]$/.test(room)) return '';

  // Excelの時刻値・時刻文字列も教室としては無効
  if(/^\d{1,2}:\d{2}$/.test(room)) return '';
  if(/^0?\.\d+$/.test(room)) return '';

  return room;
}

function normalize(r){
  return {...r,
    '日付':excelDate(r['日付']),
    '日区分':String(r['日区分']||'').trim(),
    '授業ID':String(r['授業ID']||'').trim(),
    'クラス':String(r['クラス']||'').trim(),
    '種別':String(r['種別']||'授業').trim(),
    '給与区分':String(r['給与区分']||'').trim(),
    '担当講師':String(r['担当講師']||'').trim(),
    '教室':normalizeRoom(r['教室']),
    '時間番号':String(r['時間番号']||'').trim(),
    '開始':String(r['開始']||'').trim(),
    '終了':String(r['終了']||'').trim(),
    '科目':String(r['科目']||'').trim(),
    '備考':String(r['備考']||'').trim(),
    '_追加ID':r['_追加ID']||'',
    '_sourceKey':r['_sourceKey']||''
  };
}
function applyEdits(){
  scheduleRevision++;
  lastScheduleSnapshot=null;
  const baseExcel=excelRows.map((row,index)=>{
    const key=sourceKey(row,index);
    const edited=edits[key];
    if(edited && edited._deleted) return null;
    return normalize(Object.assign({},row,edited||{}, {'_sourceKey':key}));
  }).filter(Boolean);
  const baseAdded=addedRows.map(row=>{
    const key=sourceKey(row,0);
    const edited=edits[key];
    if(edited && edited._deleted) return null;
    return normalize(Object.assign({},row,edited||{}, {'_sourceKey':key}));
  }).filter(Boolean);
  const rebuilt=[...baseExcel,...baseAdded];
  allRows=rebuilt;
  document.dispatchEvent(new Event('generator-schedule-changed'));
}
function uniq(field){
  return [...new Set(allRows.map(r=>r[field]).filter(Boolean))].sort((a,b)=>String(a).localeCompare(String(b),'ja'));
}
function normalizeStudentRow(r){
  return {...r,
    '生徒名':String((r&&r['生徒名'])||'').trim(),
    'クラス':String((r&&r['クラス'])||'').trim(),
    '優先度':String((r&&r['優先度'])??'').trim()
  };
}
async function loadLessonVisibility(){
  try{
    const r=await fetch('lesson_visibility_api.php?v='+Date.now(),{cache:'no-store'});
    const j=await r.json();
    if(r.ok&&j&&j.ok&&Array.isArray(j.hidden)) hiddenClassNames=new Set(j.hidden.map(v=>String(v).trim()).filter(Boolean));
  }catch(e){ console.warn('lesson visibility load failed',e); }
}
function visibleClassNames(){
  return allClassNames().filter(v=>$('generatorShowHidden')?.checked||!hiddenClassNames.has(v));
}
function renderLessonVisibilityList(){
  const host=$('lessonVisibilityList'); if(!host) return;
  const names=allClassNames();
  host.innerHTML=names.length?names.map(name=>`<label class="lesson-visibility-item"><input type="checkbox" data-lesson-visible="${esc(name)}" ${hiddenClassNames.has(name)?'':'checked'}><span>${esc(name)}</span></label>`).join(''):'<div class="lesson-visibility-empty">登録されている授業がありません。</div>';
  host.querySelectorAll('[data-lesson-visible]').forEach(cb=>cb.addEventListener('change',async()=>{
    const name=cb.dataset.lessonVisible;
    const checked=cb.checked;
    setVisibilityBusy(true);
    try{
      await saveLessonVisibility({action:'visibility',name,hidden:!checked});
      $('lessonVisibilityStatus').textContent='✓ 保存しました';
    }catch(e){
      cb.checked=!checked;
      $('lessonVisibilityStatus').textContent='保存失敗：'+(e.message||e);
    }finally{setVisibilityBusy(false);}
  }));
}
function setVisibilityBusy(busy){
  $('lessonVisibilityList')?.querySelectorAll('input').forEach(cb=>cb.disabled=busy);
  const all=$('lessonVisibilityShowAll');if(all)all.disabled=busy;
}
async function saveLessonVisibility(payload){
  const r=await fetch('lesson_visibility_api.php',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
  const j=await r.json();if(!r.ok||!j.ok||!Array.isArray(j.hidden))throw new Error(j.error||'保存失敗');
  hiddenClassNames=new Set(j.hidden);
  renderLessonVisibilityList();refreshChoices();
}
async function showAllLessonsInChoices(){
  setVisibilityBusy(true);
  try{
    await saveLessonVisibility({hidden:[]});
    $('lessonVisibilityStatus').textContent='✓ すべて表示に戻しました';
  }finally{setVisibilityBusy(false);}
}

function allClassNames(){
  return [...new Set([
    ...allRows.map(r=>String(r['クラス']||'').trim()),
    ...studentRows.map(r=>String(r['クラス']||'').trim())
  ].filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ja'));
}
function studentSheetRowsFromWorkbook(wb){
  const ws=wb && wb.Sheets && wb.Sheets['生徒マスタ'];
  return ws ? XLSX.utils.sheet_to_json(ws,{defval:''}).map(normalizeStudentRow).filter(r=>r['クラス']) : null;
}
async function loadStudentMaster(wb){
  let apiRows=null;
  try{
    const res=await fetch('student_master_api.php?v='+Date.now(),{cache:'no-store'});
    if(res.ok){
      const j=await res.json();
      if(j&&j.ok&&j.initialized) apiRows=(j.students||[]).map(normalizeStudentRow).filter(r=>r['クラス']);
    }
  }catch(e){ console.warn('生徒マスタAPI読込失敗',e); }
  const excelMaster=studentSheetRowsFromWorkbook(wb);
  studentRows=apiRows!==null ? apiRows : (excelMaster||[]);
  renderMasterList();
}
async function saveStudentMaster(){
  const res=await fetch('student_master_api.php',{
    method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({students:studentRows})
  });
  const j=await res.json().catch(()=>({}));
  if(!res.ok||!j.ok) throw new Error(j.error||'生徒マスタを保存できません');
  return j;
}
function setMasterMsg(msg,error=false){
  const el=$('masterMsg'); if(!el) return;
  el.textContent=msg||''; el.classList.toggle('error',!!error);
}
function refreshMasterClassFilter(){
  const el=$('masterClassFilter'); if(!el) return;
  const cur=el.value;
  const classes=[...new Set(studentRows.map(r=>String(r['クラス']||'').trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ja'));
  el.innerHTML='<option value="">すべて</option>'+classes.map(v=>`<option value="${esc(v)}">${esc(v)}</option>`).join('');
  el.value=classes.includes(cur)?cur:'';
}
function renderMasterList(){
  const list=$('masterList'); if(!list) return;
  refreshMasterClassFilter();

  const q=String($('masterSearch')?.value||'').trim().toLocaleLowerCase('ja');
  const classFilter=String($('masterClassFilter')?.value||'').trim();
  const sortField=String($('masterSortField')?.value||'class');
  const sortDir=String($('masterSortDir')?.value||'asc')==='desc'?-1:1;

  const rows=studentRows.map((r,i)=>({r,i})).filter(({r})=>{
    const cls=String(r['クラス']||'').trim();
    const student=String(r['生徒名']||'').trim();
    if(classFilter && cls!==classFilter) return false;
    if(q && !(`${cls} ${student}`.toLocaleLowerCase('ja').includes(q))) return false;
    return true;
  }).sort((a,b)=>{
    let cmp=0;
    if(sortField==='student'){
      cmp=String(a.r['生徒名']||'').localeCompare(String(b.r['生徒名']||''),'ja',{numeric:true});
    }else if(sortField==='priority'){
      const av=Number(a.r['優先度']||0), bv=Number(b.r['優先度']||0);
      cmp=(av-bv) || String(a.r['クラス']||'').localeCompare(String(b.r['クラス']||''),'ja',{numeric:true});
    }else{
      cmp=String(a.r['クラス']||'').localeCompare(String(b.r['クラス']||''),'ja',{numeric:true});
    }
    if(!cmp) cmp=String(a.r['生徒名']||'').localeCompare(String(b.r['生徒名']||''),'ja',{numeric:true});
    return cmp*sortDir;
  });

  const count=$('masterResultCount');
  if(count) count.textContent=`${rows.length}件 / 全${studentRows.length}件`;

  list.innerHTML=rows.length ? rows.map(({r,i})=>`<div class="master-row">
    <span class="master-class">${esc(r['クラス'])}</span>
    <span class="${r['生徒名']?'':'master-empty'}">${esc(r['生徒名']||'（生徒未登録のクラス）')}</span>
    <span>優先度 ${esc(r['優先度']||'0')}</span>
    <button type="button" data-master-delete="${i}">参加を変更</button>
  </div>`).join('') : '<div class="master-row"><span class="master-empty">該当する登録はありません</span></div>';
  list.querySelectorAll('[data-master-delete]').forEach(btn=>btn.addEventListener('click',async()=>{
    const i=Number(btn.dataset.masterDelete);
    const row=studentRows[i]; if(!row) return;
    await Workspace.openMembers(row['クラス']);
  }));
}
async function addMasterClass(){
  const cls=String($('masterClass').value||'').trim();
  if(!cls){setMasterMsg('クラス名を入力してください。',true);return;}
  if(!studentRows.some(r=>r['クラス']===cls && !r['生徒名'])) studentRows.push({'生徒名':'','クラス':cls,'優先度':'0'});
  try{await saveStudentMaster(); renderMasterList(); refreshChoices(); $('masterClass').value=cls; setMasterMsg(`${cls} を追加・同期しました。`);}
  catch(e){setMasterMsg(e.message||e,true);}
}
async function addMasterStudent(){
  const cls=String($('masterClass').value||'').trim();
  if(!cls){setMasterMsg('クラス名を選んでください。',true);return;}
  await Workspace.openMembers(cls);
}

function fillSelect(id,vals){
  const el=$(id),cur=el.value;
  el.innerHTML='<option value="">すべて</option>'+vals.map(v=>`<option>${esc(v)}</option>`).join('');
  el.value=vals.includes(cur)?cur:'';
}
function fillChoiceSelect(id,vals,{allowBlank=true}={}){
  const el=$(id);
  const current=el.value;
  let options='';
  if(allowBlank) options+='<option value="">未設定</option>';
  options+=vals.map(v=>`<option value="${esc(v)}">${esc(v)}</option>`).join('');
  options+='<option value="__CUSTOM__">その他（自由入力）</option>';
  el.innerHTML=options;
  if([...el.options].some(o=>o.value===current)){
    el.value=current;
  }else{
    el.value=allowBlank?'':'__CUSTOM__';
  }
}

function setChoiceValue(selectId,customId,value,{allowBlank=true}={}){
  const select=$(selectId);
  const custom=$(customId);
  const v=String(value||'').trim();

  if(v==='' && allowBlank){
    select.value='';
    custom.value='';
    custom.classList.add('hidden');
    return;
  }

  if([...select.options].some(o=>o.value===v)){
    select.value=v;
    custom.value='';
    custom.classList.add('hidden');
  }else{
    select.value='__CUSTOM__';
    custom.value=v;
    custom.classList.remove('hidden');
  }
}

function getChoiceValue(selectId,customId){
  const select=$(selectId);
  if(select.value==='__CUSTOM__'){
    return String($(customId).value||'').trim();
  }
  return String(select.value||'').trim();
}

function setRoomValue(value){
  const v=String(value||'').trim();
  const known=['','青','黄','白','ガラス','PC','自宅可'];
  if(known.includes(v)){
    $('fRoomSelect').value=v;
    $('fRoomCustom').value='';
    $('fRoomCustom').classList.add('hidden');
  }else{
    $('fRoomSelect').value='__CUSTOM__';
    $('fRoomCustom').value=v;
    $('fRoomCustom').classList.remove('hidden');
  }
}
function getRoomValue(){
  return $('fRoomSelect').value==='__CUSTOM__'
    ? String($('fRoomCustom').value||'').trim()
    : String($('fRoomSelect').value||'').trim();
}

function refreshChoices(){
  fillSelect('teacherFilter',uniq('担当講師'));
  fillSelect('classFilter',visibleClassNames());
  fillChoiceSelect('fClassSelect',visibleClassNames(),{allowBlank:false});
  fillChoiceSelect('fTeacherSelect',uniq('担当講師'),{allowBlank:true});
  fillChoiceSelect('fSubjectSelect',uniq('科目'),{allowBlank:true});
  window.ClassTreePicker?.sync();
}
function filteredRows(){
  const tf=$('teacherFilter').value,cf=$('classFilter').value,showPast=$('showPast').checked;
  return allRows.filter(r=>
    (!tf||r['担当講師']===tf) &&
    (!cf||r['クラス']===cf) &&
    (window.DayCompare?.active?DayCompare.dates().includes(String(r['日付']).replaceAll('/','-')):(window.HistoryWindow?HistoryWindow.includes(r['日付']):(showPast||!isPast(r['日付'])))) &&
    (!window.GeneratorExtras||GeneratorExtras.matches(r))
  );
}
function generatorCoverage(row,start,end){
  const mins=window.LessonResize?.minutes;
  const begin=mins?.(row.start),finish=mins?.(row.end);
  let first=start,last=end;
  if(start<0||!Number.isFinite(begin)||!Number.isFinite(finish)||begin>=finish)return {first,last};
  SLOT_KEYS.forEach((slot,i)=>{
    const [a,b]=SLOTS[slot].map(mins);
    if(begin<b&&finish>a){first=Math.min(first,i);last=Math.max(last,i);}
  });
  return {first,last};
}
function lessonHTML(r){
  const cls=r._roomClass||roomClass(roomKey(r['教室']));
  const start=r._linked?.members[0]?.start||r['開始']||'';
  const end=r._linked?.members.at(-1)?.end||r['終了']||'';
  const range=start&&end?`${start}〜${end}`:'';
  return `<div role="button" tabindex="0" draggable="true" class="lesson ${cls} ${r._linked?'generator-linked-card':''}" ${window.LinkedSchedule?.attributes(r)||''} data-key="${esc(generatorEventKey(r))}" data-class="${esc(r['クラス']||'')}" data-source-key="${esc(r['_sourceKey'])}" data-date="${esc(String(r['日付']||'').replaceAll('/','-'))}" data-slot="${esc(r['時間番号']||'')}" data-start="${esc(start)}" data-end="${esc(end)}">
    <strong>${r._linked?esc(r._linked.slots.join(''))+' ':''}${esc(r['クラス'])}</strong>
    <div>${esc(r['種別'])}　${esc(r['科目'])}${(r._linked||r._extendsCanvas)&&range?`<span class="generator-linked-time" title="授業の実際の時刻">${esc(range)}</span>`:''}</div>
    <div class="lesson-meta" title="担当 ${esc(r['担当講師']||'未設定')}">担当 ${esc(r['担当講師']||'未設定')}</div>
  </div>`;
}

const DAILY_NOTE_API='daily_note_api.php';
let generatorDailyNotes={};
async function loadGeneratorDailyNotes(){
  try{const r=await fetch(DAILY_NOTE_API+'?v='+Date.now(),{cache:'no-store'});if(!r.ok)return {};const j=await r.json();return j.notes||{};}catch(e){return {}};
}
async function saveGeneratorDailyNote(date,text){
  const r=await fetch(DAILY_NOTE_API,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({date:date.replaceAll('/','-'),text})});
  const j=await r.json().catch(()=>({}));if(!r.ok||!j.ok)throw new Error(j.error||'メモ保存失敗');
}
function bindGeneratorDailyNotes(root=document){
  root.querySelectorAll('.generator-day-note').forEach(el=>{let t=null;el.addEventListener('input',()=>{const st=el.parentElement.querySelector('.generator-day-note-status');if(st)st.textContent='未保存';clearTimeout(t);t=setTimeout(async()=>{try{await saveGeneratorDailyNote(el.dataset.date,el.value);generatorDailyNotes[el.dataset.date.replaceAll('/','-')]=el.value;if(st)st.textContent='保存済み';}catch(e){if(st)st.textContent='保存失敗';}},700);});});
}
function showMoreDays(){
  if(!scheduleLoaded||window.DayCompare?.active||visibleDays>=availableDays)return;
  visibleDays+=7;render({append:true});
}
let pagingFrame=0;
window.addEventListener('scroll',()=>{
  if(pagingFrame)return;pagingFrame=requestAnimationFrame(()=>{pagingFrame=0;const w=$('gridWrap');if(window.scrollY>0&&w.getBoundingClientRect().bottom-innerHeight<400)showMoreDays();});
},{passive:true});
const generatorMobileRoomStates=new Map();
function generatorVerticalLayout(){return window.matchMedia?.('(max-width: 700px)').matches===true;}
function bindMobileRooms(root){
  root.querySelectorAll('.generator-mobile-room').forEach(button=>{
    button.onclick=()=>{
      const opening=button.getAttribute('aria-expanded')==='false';
      generatorMobileRoomStates.set(button.dataset.lane,opening);
      button.setAttribute('aria-expanded',String(opening));
      button.querySelector('.generator-mobile-room-indicator').textContent=opening?'−':'＋';
      let cell=button.closest('.lane-label').nextElementSibling;
      while(cell?.classList.contains('generator-slot')){
        cell.classList.toggle('generator-mobile-room-closed',!opening);
        cell=cell.nextElementSibling;
      }
    };
  });
}
function render(options={}){
  if(!scheduleLoaded)return;
  const append=options.append===true;
  const position=options.position||window.GeneratorView?.capture();
  const rows=filteredRows();
  const registeredDates=[...new Set(rows.map(r=>String(r['日付']||'').trim()).filter(Boolean))].sort();
  // コマ生成は「登録済み日だけ」ではなく、これから授業を登録する未来日も表示する。
  // 基準日は本日。登録済みの最終日より先も120日後まで連続表示する。
  // 「過去日も表示」がONなら、登録済みの最初の日から表示する。
  let dates=[];
  const today=new Date();
  today.setHours(0,0,0,0);
  const horizon=new Date(today);
  horizon.setDate(horizon.getDate()+120);

  let start=window.HistoryWindow?new Date(HistoryWindow.start()+'T00:00:00'):new Date(today);

  let end=new Date(Math.max(horizon.getTime(),start.getTime()+6*86400000));
  if(registeredDates.length){
    const lastRegistered=dateObj(registeredDates[registeredDates.length-1]);
    if(lastRegistered && lastRegistered>end) end=lastRegistered;
  }

  const cur=new Date(start.getFullYear(),start.getMonth(),start.getDate());
  while(cur<=end){
    dates.push(`${cur.getFullYear()}/${String(cur.getMonth()+1).padStart(2,'0')}/${String(cur.getDate()).padStart(2,'0')}`);
    cur.setDate(cur.getDate()+1);
  }

  const comparing=!!window.DayCompare?.active;
  if(comparing)dates=DayCompare.dates().map(d=>d.replaceAll('-','/'));
  else{const first=dates[0];if(visibleStart!==first){visibleStart=first;visibleDays=7;}availableDays=dates.length;dates=dates.slice(0,visibleDays);}
  const shownDates=dates;
  if(append)dates=dates.slice(Math.max(0,visibleDays-7));
  let h='<div class="generator-grid"><div class="cell head">日付・教室</div>';
  SLOT_KEYS.forEach(s=>{
    h+=`<div class="cell head"><strong>${s}</strong><br><small>${SLOTS[s][0]}〜${SLOTS[s][1]}</small></div>`;
  });

  if(append)h='';
  const rowsByLane=new Map();for(const r of rows){const k=r['日付']+'|'+roomKey(r['教室']);if(!rowsByLane.has(k))rowsByLane.set(k,[]);rowsByLane.get(k).push(r);}
  dates.forEach(date=>{
    const iso=generatorDateToIso(date);
    // Keep day information separate from every classroom, including the unset room.
    h+=`<div class="cell lane-label teacher-day-note-cell generator-day-label date-start whole-day-collapsed ${genHoliday(date)?'school-holiday-cell':''}" data-view-date="${esc(date)}">
        <div class="sticky-date-box">
          <div class="generator-date-head"><button type="button" class="sticky-date" data-availability-date="${esc(date)}" aria-haspopup="dialog" aria-controls="teacherAvailabilityPanel" aria-label="${esc(date)}の講師OK・NGを表示">${esc(date.slice(5).replace('/','-'))}（${esc(weekdayLabel(date))}）</button><button type="button" class="date-fixed-focus" data-fixed-focus-date="${esc(date)}" aria-pressed="false" aria-label="確定状態を読み込み中…" disabled>🔓</button></div>
          <button type="button" class="whole-day-toggle" data-day-expand="${esc(iso)}" aria-expanded="false" aria-controls="whole-day-${esc(iso)}">＋ 詳しく</button>
          <button type="button" class="copy-prev-week" data-copy-target="${esc(date)}" title="7日前の予定をこの日にコピー">先週の同曜日をコピー</button>
          <button type="button" class="copy-prev-week" data-day-copy="from" data-copy-date="${esc(date)}">別の日からコピー</button>
          <button type="button" class="copy-prev-week" data-day-copy="to" data-copy-date="${esc(date)}">別の日へコピー</button>
          ${genHolidayControl(date)}
          <div class="day-note-box"><textarea class="generator-day-note" data-date="${esc(date)}" placeholder="生徒の予定・個人メモ">${esc(generatorDailyNotes[iso]||'')}</textarea><span class="generator-day-note-status"></span></div>
        </div>
      </div><section id="whole-day-${esc(iso)}" class="cell teacher-day-info generator-day-info date-start whole-day-collapsed" data-view-date="${esc(date)}" data-info-date="${esc(iso)}" aria-label="${esc(date)}の学校行事・連絡"><div class="whole-day-events"><strong class="whole-day-events-label">学校行事・お知らせ</strong><div class="ce-day-events" data-calendar-date="${esc(iso)}" data-calendar-full="1"></div></div><div class="whole-day-homework" data-homework-date="${esc(iso)}" hidden></div><div class="whole-day-contacts" data-contact-date="${esc(iso)}"></div></section>`;
    ROOMS.filter(room=>(!window.GeneratorExtras||GeneratorExtras.showRoom(room))&&(!window.DayCompare?.active||DayCompare.showRoom(room,rows))).forEach(room=>{
      const lane=date+'|'+room;
      const laneRows=rowsByLane.get(lane)||[];
      // Keep every empty room reachable without printing all empty slots by default.
      const roomOpen=generatorMobileRoomStates.get(lane)??(laneRows.length>0);
      const roomLabel=ROOM_LABEL[room]||'教室未設定';
      h+=`<div class="cell lane-label generator-room-label ${roomClass(room)}" data-view-date="${esc(date)}" data-view-room="${esc(room)}">
        <span class="room-chip">${ROOM_LABEL[room]}</span>
        <button type="button" class="generator-mobile-room" data-lane="${esc(lane)}" aria-expanded="${roomOpen}">
          <span>${esc(roomLabel)}</span><span class="generator-mobile-room-state">${laneRows.length?'授業あり':'空き枠'}</span>
          <span class="generator-mobile-room-indicator" aria-hidden="true">${roomOpen?'−':'＋'}</span>
        </button>
      </div>`;
      const linked=window.LinkedSchedule?.lanes(laneRows.map(r=>({date:r['日付'].replaceAll('/','-'),slot:r['時間番号'],cls:r['クラス'],teacher:r['担当講師'],type:r['種別'],subjects:String(r['科目']||'').split(/[,、，]/).filter(Boolean),room:r['教室'],start:r['開始'],end:r['終了'],sourceKey:r._sourceKey,_original:r})),generatorCoverage);
      const hasSpan=linked?.units.some(u=>u.last>u.first);
      SLOT_KEYS.forEach((slot,index)=>{
        const items=laneRows.filter(r=>r['時間番号']===slot);
        const carry=hasSpan?linked.units.filter(u=>u.start!==index&&u.first<=index&&index<=u.last):[];
        const extended=carry.filter(u=>index<u.start||u.end<index);
        const carryLabel=extended.map(u=>`<small>時刻延長：${esc(u.row.cls)} ${esc(u.row.start)}〜${esc(u.row.end)}</small>`).join('')
          +(carry.some(u=>u.start<index&&index<=u.end)?'<small>連結授業の続き</small>':'');

        h+=`<div class="cell generator-slot ${roomClass(room)}${roomOpen?'':' generator-mobile-room-closed'}"
          data-date="${date}" data-slot="${slot}" data-room="${room}">
          <div class="generator-mobile-slot-label"><strong>${slot}</strong> <span>${SLOTS[slot].join('〜')}</span>${carryLabel}</div>
          ${hasSpan?Array.from({length:linked.count},(_,lane)=>{const u=linked.units.find(u=>u.start===index&&u.lane===lane);return '<div class="generator-linked-track">'+(u?lessonHTML({...u.row._original,_linked:u.row._linked,_extendsCanvas:u.first<u.start||u.last>u.end,_roomClass:roomClass(room)}):'')+'</div>';}).join(''):items.map(r=>lessonHTML(Object.assign({},r,{_roomClass:roomClass(room)}))).join('')}
          ${items.length===0
            ? `<button class="add-cell" data-date="${date}" data-slot="${slot}" data-room="${room}" title="授業追加">＋</button>`
            : `<button class="add-cell add-shared" data-date="${date}" data-slot="${slot}" data-room="${room}" title="同じ枠に授業を追加">＋ 授業を追加</button>`}
        </div>`;
      });
    });
  });

  if(!append)h+='</div>';
  const fresh=document.createElement('div');fresh.innerHTML=h;
  bindAdd(fresh);bindEdit(fresh);bindDragAndDrop(fresh);bindMobileRooms(fresh);
  bindGeneratorDailyNotes(fresh);bindGeneratorHolidayChecks(fresh);bindPreviousWeekCopyButtons(fresh);
  if(append)$('grid').querySelector('.generator-grid').append(...fresh.childNodes);
  else $('grid').replaceChildren(...fresh.childNodes);
  window.DayCompare?.layout();
  window.LessonResize?.bind($('grid'),{reload:load,status:'#status'});
  let more=$('generatorMoreDays');if(!more){more=document.createElement('button');more.id='generatorMoreDays';more.type='button';more.onclick=showMoreDays;$('gridWrap').append(more);}
  more.hidden=comparing||visibleDays>=availableDays;more.textContent='次の7日を表示 ↓';
  window.GeneratorView?.restore(position);
  $('status').textContent=`${shownDates.length}日分・${rows.filter(r=>shownDates.includes(r['日付'])).length}件を表示${!comparing&&visibleDays<availableDays?'（下へ進むと続き）':''}`;
}
function shiftGeneratorDate(date,deltaDays){
  const d=dateObj(date); if(!d) return '';
  d.setDate(d.getDate()+deltaDays);
  return `${d.getFullYear()}/${String(d.getMonth()+1).padStart(2,'0')}/${String(d.getDate()).padStart(2,'0')}`;
}
function scheduleCopySignature(r){
  return ['時間番号','教室','クラス','種別','給与区分','担当講師','開始','終了','科目','備考'].map(k=>String(r[k]||'').trim()).join('\u241f');
}
async function addCopiedLesson(row){
  let payload={action:'add',row};
  let r=await fetch('lesson_add_api.php',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
  let j=await r.json();
  if(!window.StaffAuth && r.status===409 && j&&j.ngConflict){
    if(!confirm((j.error||'担当講師がNG登録されています。')+'\n\nそれでもこの授業をコピーしますか？')) return null;
    payload.overrideNg=true;
    r=await fetch('lesson_add_api.php',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
    j=await r.json();
  }
  if(!r.ok||!j.ok) throw new Error(j.error||'コピーに失敗しました');
  return normalize(j.row||row);
}
async function copyPreviousWeekSchedule(targetDate,button){await WeekCopy.open(shiftGeneratorDate(targetDate,-7),targetDate);}

function bindPreviousWeekCopyButtons(root=document){
  root.querySelectorAll('[data-day-copy]').forEach(btn=>{btn.onclick=e=>{e.preventDefault();e.stopPropagation();const date=btn.dataset.copyDate;WeekCopy.open(btn.dataset.dayCopy==='from'?shiftGeneratorDate(date,-7):date,btn.dataset.dayCopy==='to'?shiftGeneratorDate(date,7):date);};});
  root.querySelectorAll('[data-copy-target]').forEach(btn=>{
    btn.onclick=e=>{e.preventDefault();e.stopPropagation();copyPreviousWeekSchedule(btn.dataset.copyTarget,btn);};
  });
}

function bindAdd(root=document){
  root.querySelectorAll('.add-cell').forEach(b=>{
    b.onclick=()=>openAddModal(b.dataset.date,b.dataset.slot,b.dataset.room);
  });
}
function bindEdit(root=document){
  root.querySelectorAll('.lesson').forEach(b=>{
    b.onkeydown=e=>{if(e.target===b&&(e.key==='Enter'||e.key===' ')){e.preventDefault();b.click();}};
    b.onclick=e=>{
      if(e.target.closest('[data-lesson-action]'))return;
      const row=allRows.find(r=>r['_sourceKey']===b.dataset.sourceKey);
      if(row) openEditModal(row);
    };
  });
}

function generatorNormalizeDate(value){
  const s=String(value||'').trim().replaceAll('/','-');
  const m=s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  return m?`${m[1]}-${String(+m[2]).padStart(2,'0')}-${String(+m[3]).padStart(2,'0')}`:s;
}
function generatorEventKey(row){
  const subjects=String(row['科目']||'')
    .split(/[,、，]/).map(v=>v.trim()).filter(Boolean).join('+');
  return [
    generatorNormalizeDate(row['日付']),
    String(row['時間番号']||'').trim(),
    String(row['クラス']||'').trim(),
    String(row['担当講師']||'').trim(),
    String(row['種別']||'').trim(),
    subjects
  ].join('|');
}
function currentModalRow(){
  return normalize({
    '日付':isoToGeneratorDate($('fDate').value),
    'クラス':getChoiceValue('fClassSelect','fClassCustom'),
    '種別':getTypeValue(),
    '給与区分':String($('fPayrollCategory')?.value||'').trim(),
    '担当講師':getChoiceValue('fTeacherSelect','fTeacherCustom'),
    '教室':getRoomValue(),
    '時間番号':$('fSlot').value,
    '開始':$('fStart').value,
    '終了':$('fEnd').value,
    '科目':getChoiceValue('fSubjectSelect','fSubjectCustom'),
    '備考':$('fNote').value
  });
}
async function loadGeneratorClassState(){
  try{
    const res=await fetch('state_api.php?v='+Date.now(),{cache:'no-store'});
    const j=await res.json();
    if(!res.ok||!j.ok)throw new Error(j.error||'出席読込失敗');generatorClassState=j.state||{};return true;
  }catch(e){
    return false;
  }
}
function generatorRosterForClass(cls,date){
  return [...new Set(
    studentRows
      .filter(r=>String(r['クラス']||'').trim()===String(cls||'').trim() && (!window.Workspace||(!Workspace.hiddenStudent(String(r['生徒名']||'').trim())&&Workspace.enrolled(r,date))))
      .map(r=>String(r['生徒名']||'').trim())
      .filter(Boolean)
  )].sort((a,b)=>a.localeCompare(b,'ja',{numeric:true}));
}
async function loadGeneratorOps(row){
  if(window.Workspace)await Workspace.ready;
  const ops=$('generatorOps');
  if(!ops) return;
  const isEdit=$('fMode').value==='edit';
  ops.classList.toggle('hidden',!isEdit);
  $('duplicateNextLesson').classList.toggle('hidden',!isEdit);
  $('repeatLesson').classList.toggle('hidden',!isEdit||StaffAuth.user?.role!=='admin');
  if(!isEdit) return;

  const cls=String(row['クラス']||'').trim();
  const eventKey=generatorEventKey(row);

  $('teacherSharedMemoMsg').textContent='';
  $('generatorAttendanceMsg').textContent='';
  $('fTeacherSharedMemo').value='';
  $('generatorAttendanceList').innerHTML='<div class="generator-loading">読み込み中…</div>';

  generatorOpsLoaded=false;
  const [rosterLoad,stateLoad]=await Promise.allSettled([window.Workspace?.refresh(),loadGeneratorClassState()]);
  if(rosterLoad.status==='rejected'){$('generatorAttendanceList').textContent='生徒一覧を読み込めません。詳細を開き直してください。';return;}
  if(!stateLoad.value){$('generatorAttendanceList').textContent='出席を読み込めません。詳細を開き直してください。';return;}
  generatorOpsLoaded=true;

  SharedNotes.mount($('fTeacherSharedMemo'),cls);

  const st=generatorClassState[eventKey]||{};
  const regularRoster=generatorRosterForClass(cls,row['日付']);
  const availableStudents=[...new Set(studentRows.filter(r=>!window.Workspace||(!Workspace.hiddenStudent(String(r['生徒名']||'').trim())&&Workspace.enrolled(r,row['日付']))).map(r=>String(r['生徒名']||'').trim()).filter(Boolean))];
  const invitedStudents=LessonInvitations.normalize(st.invitedStudents).filter(n=>!window.Workspace||!Workspace.withdrawnStudent(n)),roster=LessonInvitations.merge(regularRoster,invitedStudents);
  $('generatorInvitationPicker').innerHTML=LessonInvitations.markup(availableStudents,regularRoster,invitedStudents);LessonInvitations.bind($('generatorInvitationPicker'));
  const rawAttendance=(st.attendance&&typeof st.attendance==='object')?st.attendance:{};
  // 旧版で詳細を保存しただけで全員『出席』が自動保存されたデータは、未選択として扱う。
  // v73以降に明示保存した出席情報は attendanceTouched=true なのでそのまま表示する。
  const legacyAutoPresent=st.attendanceTouched!==true && roster.length>0 && roster.every(name=>rawAttendance[name]==='出席');
  const attendance={...rawAttendance},autoExempt=new Set();
  if(window.Workspace)for(const n of roster)if(!invitedStudents.includes(n)&&(!attendance[n]||attendance[n]==='---')&&Workspace.exempt(n,cls,row['日付'],st)){attendance[n]='免除';autoExempt.add(n);}

  $('generatorAttendanceList').innerHTML=roster.length
    ? roster.map(name=>`<div class="generator-att-row ${attendance[name]==='免除'?'is-exempt':''}">
        <span>${esc(name)}</span>
        <select class="generator-att-select" data-name="${esc(name)}" data-auto-exempt="${autoExempt.has(name)}">
          ${['---','出席','遅刻','欠席','早退','免除','その他','不明','未定'].map(v=>`<option value="${v}" ${(attendance[name]||'---')===v?'selected':''}>${v}</option>`).join('')}
        </select>${AttendanceMinutes.markup(attendance[name],st.attendanceMinutes?.[name])}
      </div>`).join('')
    : '<div class="generator-empty">このクラスの参加生徒登録がありません。</div>';

  const scRoot=$('scGeneratorContacts');if(scRoot&&window.StaffContacts){scRoot.innerHTML='';delete scRoot._scInbox;StaffContacts.mount(scRoot,{keys:[eventKey],onConfirmed:async item=>{
    const latest=await Workspace.api('state_api.php');generatorClassState=latest.state||{};
    if(generatorEventKey(currentModalRow())!==eventKey)return;
    const a=item.attendance[eventKey];if(a){const initial=JSON.parse(generatorModalSnapshot||'{}');initial['att:'+item.student]=a.value;initial['att-minutes:'+item.student]=String(generatorClassState[eventKey]?.attendanceMinutes?.[item.student]||'');generatorModalSnapshot=JSON.stringify(initial);}if(a)document.querySelectorAll('.generator-att-select').forEach(sel=>{if(sel.dataset.name===item.student){sel.value=a.value;AttendanceMinutes.sync(sel,generatorClassState[eventKey]?.attendanceMinutes?.[item.student]??null);sel.dataset.autoExempt='false';sel.closest('.generator-att-row')?.classList.toggle('is-exempt',a.value==='免除');}});
  }});}
  document.querySelectorAll('.generator-att-select').forEach(sel=>{
    sel.addEventListener('change',()=>{
      sel.closest('.generator-att-row')?.classList.toggle('is-exempt',sel.value==='免除');
    });
  });
}
async function saveGeneratorTeacherMemo(){
  const context=generatorSaveContext();
  const btn=$('saveTeacherSharedMemo');btn.disabled=true;
  try{await SharedNotes.post(currentModalRow()['クラス']||'',$('fTeacherSharedMemo'));if(generatorSaveIsCurrent(context)){markGeneratorFieldsSaved({fTeacherSharedMemo:''},context);$('teacherSharedMemoMsg').textContent='共有メモを記録しました。';}return true;}
  catch(e){$('teacherSharedMemoMsg').textContent=e.message;return false;}finally{btn.disabled=false;}
}
async function persistGeneratorAttendance(options={}){
  const context=generatorSaveContext(),savedFields={};
  const row=options.row||currentModalRow();
  const eventKey=generatorEventKey(row);
  const attendance=Object.create(null),baseline=JSON.parse(generatorModalSnapshot||'{}');
  document.querySelectorAll('.generator-att-select').forEach(sel=>{
    const name=String(sel.dataset.name||'').trim();
    savedFields['att:'+sel.dataset.name]=sel.value;
    savedFields['att-minutes:'+sel.dataset.name]=AttendanceMinutes.value(sel);
    if(options.automatic){
      if(name&&(baseline['att:'+sel.dataset.name]!==sel.value||baseline['att-minutes:'+sel.dataset.name]!==AttendanceMinutes.value(sel)))attendance[name]=sel.value||'---';
      return;
    }
    if(name && sel.value && sel.value!=='---' && !(sel.dataset.autoExempt==='true'&&sel.value==='免除')) attendance[name]=sel.value;
  });
  if(options.automatic&&!Object.keys(attendance).length)return true;
  const btn=$('saveGeneratorAttendance');
  if(btn) btn.disabled=true;
  $('generatorAttendanceMsg').textContent='保存中…';
  try{
    const attendanceMinutes=AttendanceMinutes.collect(document.querySelectorAll('.generator-att-select'),attendance);
    if(!generatorOpsLoaded)throw new Error('出席を読み込めていないため保存を中止しました');
    if(!eventKey || eventKey==='|||||') throw new Error('授業情報を取得できません');
    const res=await fetch('state_api.php?v='+Date.now(),{
      method:'POST',cache:'no-store',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({eventKey,attendance,attendanceMinutes,attendanceTouched:true,...(options.automatic?{mergeAttendance:true}:{invitedStudents:LessonInvitations.selected($('generatorInvitationPicker'))})})
    });
    const raw=await res.text();
    let j={};
    try{j=JSON.parse(raw);}catch(e){throw new Error('サーバー応答が不正です');}
    if(!res.ok||!j.ok) throw new Error(j.error||'保存失敗');
    generatorClassState[eventKey]=j.state||{attendance,attendanceMinutes};
    if(generatorSaveIsCurrent(context)){
      markGeneratorFieldsSaved(savedFields,context);
      $('generatorAttendanceMsg').textContent='保存しました';
    }
    return true;
  }catch(e){
    $('generatorAttendanceMsg').textContent='保存失敗：'+(e.message||e);
    return false;
  }finally{
    if(btn) btn.disabled=false;
  }
}
async function saveGeneratorAttendance(){return await persistGeneratorAttendance();}

async function duplicateLessonToNextSlot(){
  if(generatorModalHasChanges()){$('formMsg').textContent='詳細に未保存の変更があります。先に保存してから複製してください。';return;}
  const result=await LessonPlacement.next($('fSourceKey').value);
  if(!result)return;
  if(result.group){forceCloseModal();LessonGroups.returnToGenerator(result.group);return;}
  await load();$('formMsg').textContent=result.rows.length+'コマを複製しました。';
}

let generatorCreateRequest=null;
function updateGeneratorCreateOptions(reset=false,updateEnd=false){
  const count=$('fCreateCount');if(!count)return;
  const adding=$('fMode').value==='add',slots=Object.keys(SLOTS),start=slots.indexOf($('fSlot').value),available=slots.slice(Math.max(0,start));
  const n=reset?1:Math.max(1,Math.min(Number(count.value)||1,available.length));
  count.innerHTML=available.map((s,i)=>`<option value="${i+1}">${i+1}コマ${i?'（まとめて連結）':''}</option>`).join('');count.value=String(n);
  if(reset){$('fCreateMeal').value='0';generatorCreateRequest=null;}
  $('generatorCreateOptions').classList.toggle('hidden',!adding);
  $('generatorCreateMeal').hidden=n===1;
  const chosen=available.slice(0,n);
  if(adding&&updateEnd)$('fEnd').value=SLOTS[chosen[chosen.length-1]][1];
  $('generatorCreatePreview').textContent=n>1?`${chosen.join('')} を連結して追加します。出席・カルテは1つ、給与は${n}コマ分です。生徒へのメッセージは全コマ共通です。`:'1コマの授業を追加します。';
  if(adding)$('saveAdd').textContent=n>1?`${n}コマを追加して連結`:'授業を追加';
}
async function populateModal(row,mode){
  if(LessonOperationProgress.busy($('modal')))return;
  const session=++generatorModalSession;
  generatorSaveProgress=null; $('generatorVerifySave')?.remove();
  $('fMode').value=mode;
  $('fSourceKey').value=row['_sourceKey']||'';
  $('fDate').value=generatorDateToIso(row['日付']);
  $('fSlot').value=row['時間番号'];
  setRoomValue(normalizeRoom(row['教室']));
  setChoiceValue('fClassSelect','fClassCustom',row['クラス'],{allowBlank:false});
  setTypeValue(row['種別']||'授業');
  if($('fPayrollCategory')) $('fPayrollCategory').value=String(row['給与区分']||'');
  setChoiceValue('fTeacherSelect','fTeacherCustom',row['担当講師'],{allowBlank:true});
  setChoiceValue('fSubjectSelect','fSubjectCustom',row['科目'],{allowBlank:true});
  $('fStart').value=row['開始']||SLOTS[row['時間番号']]?.[0]||'';
  $('fEnd').value=row['終了']||SLOTS[row['時間番号']]?.[1]||'';
  $('fNote').value=row['備考'];
  const publicPreview=$('generatorPublicMessagePreview'),publicMessage=String(row['備考']||'').trim();
  if(publicPreview){publicPreview.hidden=!publicMessage;publicPreview.querySelector('span').textContent=publicMessage;}
  $('fNote').oninput=()=>{const value=$('fNote').value.trim();publicPreview.hidden=!value;publicPreview.querySelector('span').textContent=value;};
  for(const id of ['fDate','fSlot','fClassSelect','fClassCustom','fTypeSelect','fTypeCustom','fPayrollCategory','fTeacherSelect','fTeacherCustom','fSubjectSelect','fSubjectCustom','fStart','fEnd','fRoomSelect','fRoomCustom'])if($(id))$(id).disabled=StaffAuth.user?.role!=='admin';
  window.ClassTreePicker?.sync();
  $('formMsg').textContent='';
  $('saveAdd').textContent=mode==='edit'?'変更を保存':'授業を追加';
  $('deleteLesson').classList.toggle('hidden',mode!=='edit');
  $('deleteLesson').disabled=false;
  $('generatorParkLesson')?.classList.toggle('hidden',mode!=='edit'||StaffAuth.user?.role!=='admin'||!!row['日区分']);
  $('generatorTransferChoice')?.classList.toggle('hidden',mode!=='add'||StaffAuth.user?.role!=='admin');
  $('duplicateNextLesson').classList.toggle('hidden',mode!=='edit');
  $('repeatLesson').classList.toggle('hidden',mode!=='edit'||StaffAuth.user?.role!=='admin');
  $('duplicateNextLesson').disabled=false;
  $('generatorOps').classList.toggle('hidden',mode!=='edit');
  updateGeneratorCreateOptions(true);
  $('modalTitle').textContent=mode==='edit'
    ? `${row['日付']} ${row['時間番号']} 授業編集`
    : `${row['日付']} ${row['時間番号']} 授業追加`;
  $('modal').classList.remove('hidden');$('modal').setAttribute('aria-hidden','false');
  const ops=$('generatorOps');ops.inert=mode==='edit';
  const operation=LessonOperationProgress.begin($('modal'),$('saveAdd'),'load');
  try{await Promise.all([loadGeneratorOps(row),window.GeneratorExtras?GeneratorExtras.open(row,mode):Promise.resolve()]);}
  finally{operation.finish();if(session===generatorModalSession){markGeneratorModalSnapshot();ops.inert=false;window.GeneratorExtras?.enableAuto?.();}}
}
function openAddModal(date,slot,room){
  populateModal(normalize({
    '日付':date,
    '時間番号':slot,
    '教室':room==='__OTHER__'?'':ROOM_LABEL[room],
    '種別':'授業',
    '給与区分':'',
    '担当講師':$('teacherFilter').value||'',
    '開始':SLOTS[slot][0],
    '終了':SLOTS[slot][1]
  }),'add');
}
let generatorEditView=null;
async function openEditModal(row){
  generatorEditView={source:row._sourceKey,position:window.GeneratorView?.capture(),display:captureGeneratorDisplay()};
  if(window.LessonGroups){try{await LessonGroups.ready;}catch(e){alert(e.message+'。再読み込みしてください。');return;}const group=LessonGroups.forSource(row._sourceKey);if(group){location.assign(LessonGroups.url(group.id));return;}}
  return populateModal(row,'edit');
}

let generatorModalSnapshot='',generatorModalSession=0,generatorSaveProgress=null,generatorParking=false;
function generatorModalState(){const ids=['fDate','fSlot','fRoomSelect','fRoomCustom','fClassSelect','fClassCustom','fTypeSelect','fTypeCustom','fPayrollCategory','fTeacherSelect','fTeacherCustom','fSubjectSelect','fSubjectCustom','fStart','fEnd','fCreateCount','fCreateMeal','fNote','fTeacherSharedMemo','generatorRecordMemo','generatorHomework','generatorDueHomework'];const s={};ids.forEach(id=>{const e=$(id);if(e)s[id]=e.value});if(window.HomeworkItemEditor){for(const id of ['generatorHomework','generatorDueHomework'])if($(id))s[id+':refs']=JSON.stringify(HomeworkItemEditor.refs({field:$(id)}).field);}document.querySelectorAll('.generator-att-select').forEach(e=>{s['att:'+e.dataset.name]=e.value;s['att-minutes:'+e.dataset.name]=AttendanceMinutes.value(e);});document.querySelectorAll('[data-lesson-invite]').forEach(e=>s['invite:'+e.value]=e.checked);return JSON.stringify(s)}
function markGeneratorModalSnapshot(){generatorModalSnapshot=generatorModalState()}
function generatorFieldsChanged(match){const a=JSON.parse(generatorModalSnapshot||'{}'),b=JSON.parse(generatorModalState());return Object.keys(b).some(k=>match(k)&&a[k]!==b[k]);}
function generatorModalHasChanges(){
  const saved=JSON.parse(generatorModalSnapshot||'{}'),current=JSON.parse(generatorModalState());
  return Object.keys(saved).length!==Object.keys(current).length||Object.keys(current).some(key=>saved[key]!==current[key]);
}
window.addEventListener('beforeunload',e=>{if(!$('modal').classList.contains('hidden')&&generatorModalHasChanges()){e.preventDefault();e.returnValue='';}});
function generatorSaveContext(){return {session:generatorModalSession,source:$('fSourceKey').value};}
function generatorSaveIsCurrent(context){return context.session===generatorModalSession&&context.source===$('fSourceKey').value&&!$('modal').classList.contains('hidden');}
function markGeneratorFieldsSaved(values,context){
  if(!generatorSaveIsCurrent(context))return;
  // A section save acknowledges only the submitted fields, never unrelated drafts
  // or edits made while its request was in flight.
  generatorModalSnapshot=JSON.stringify({...JSON.parse(generatorModalSnapshot||'{}'),...values});
  if(!generatorModalHasChanges()&&$('formMsg').textContent.startsWith('詳細に未保存の変更があります。'))$('formMsg').textContent='';
}
async function requestCloseModal(){
  if(generatorParking||LessonOperationProgress.busy($('modal')))return;
  await window.GeneratorExtras?.flushAuto?.();
  if(window.SharedNotes?.busy($('fTeacherSharedMemo'))){$('teacherSharedMemoMsg').textContent='共有メモを保存中です。完了後に閉じてください。';return;}
  if($('modal').classList.contains('hidden')) return;
  if(!generatorModalHasChanges()){
    forceCloseModal();
    return;
  }

  let confirmBox=document.getElementById('generatorSaveConfirm');
  if(!confirmBox){
    confirmBox=document.createElement('div');
    confirmBox.id='generatorSaveConfirm';
    confirmBox.className='ops-save-confirm hidden';
    confirmBox.innerHTML=`
      <div class="ops-save-confirm-box">
        <div class="ops-save-confirm-title">変更内容を保存しますか？</div>
        <div class="ops-save-confirm-actions">
          <button id="generatorConfirmYes" type="button">はい（保存）</button>
          <button id="generatorConfirmNo" type="button">いいえ</button>
        </div>
      </div>`;
    document.body.appendChild(confirmBox);
  }

  confirmBox.classList.remove('hidden');

  const yes=confirmBox.querySelector('#generatorConfirmYes');
  const no=confirmBox.querySelector('#generatorConfirmNo');

  yes.onclick=async()=>{
    yes.disabled=true;
    no.disabled=true;
    yes.textContent='保存中…';
    try{
      await saveForm();
      confirmBox.classList.add('hidden');
    }finally{
      yes.disabled=false;
      no.disabled=false;
      yes.textContent='はい（保存）';
    }
  };

  no.onclick=()=>{
    confirmBox.classList.add('hidden');
    forceCloseModal();
  };
}
function closeModal(){requestCloseModal()}
function forceCloseModal(){
  window.GeneratorExtras?.stopAuto?.();
  generatorModalSession++;
  $('generatorSaveConfirm')?.classList.add('hidden');
  $('modal').classList.add('hidden');$('modal').setAttribute('aria-hidden','true');
}
function showGeneratorSaveVerification(progress){
 if($('generatorVerifySave'))return;
 const button=document.createElement('button');button.id='generatorVerifySave';button.type='button';button.textContent='保存状況を確認';
 $('formMsg').after(button);
 button.onclick=async()=>{button.disabled=true;try{
  const p=progress.pending;if(!p)throw Error('保存操作を確認できません。');
  if(p.linked){const r=await fetch('lesson_create_group_api.php?requestId='+encodeURIComponent(p.payload.requestId),{cache:'no-store'}),j=await r.json();if(!r.ok||!j.ok)throw Error(j.error||'確認できません');progress.unknown=false;button.remove();if(j.group){forceCloseModal();LessonGroups.returnToGenerator(j.group);}else $('formMsg').textContent='今回の連結授業の追加は確認できませんでした。入力は残っています。再度保存できます。';return;}
  const query=p.payload.action==='add'?'requestId='+encodeURIComponent(p.payload.requestId):'sourceKey='+encodeURIComponent(p.payload.sourceKey);
  const r=await fetch('lesson_add_api.php?'+query,{cache:'no-store'}),j=await r.json();if(!r.ok||!j.ok)throw Error(j.error||'確認できません');
  const same=j.row&&Object.keys(p.row).filter(k=>!k.startsWith('_')).every(k=>String(j.row[k]??'')===String(p.row[k]??''));
  if(same&&j.noteSynced){progress.confirmed=true;progress.signature=p.signature;progress.row=j.row;progress.source=j.sourceKey;}
  else if(p.payload.action==='add'&&j.sourceKey)throw Error('追加済みの授業の内容が変更されています。時間割で確認してください。');
  progress.unknown=false;button.remove();$('formMsg').textContent=same&&!j.noteSynced?'授業予定は保存済みですが、授業連絡の同期は確認できません。もう一度保存すると連絡を同期します。':same?'授業予定の保存を確認しました。残りの項目を保存するには「変更を保存」を押してください。':'今回の内容の保存は確認できませんでした。入力は残っています。再度保存できます。';
 }catch(e){$('formMsg').textContent='保存状況の確認失敗：'+e.message;}finally{button.disabled=false;}};
}
async function saveForm(){
  if($('saveAdd').disabled||generatorParking||LessonOperationProgress.busy($('modal')))return;
  const operation=LessonOperationProgress.begin($('modal'),$('saveAdd'),'save');
  try{
  await window.GeneratorExtras?.waitAuto?.();
  operation.update(10,'保存の準備完了');
  const mode=$('fMode').value;
  const source=$('fSourceKey').value;
  if(mode==='edit'&&(!generatorOpsLoaded||(window.GeneratorExtras&&!GeneratorExtras.loaded))){$('formMsg').textContent='読込に失敗しています。詳細を開き直してください。';return;}

  const row=normalize({
    '日付':isoToGeneratorDate($('fDate').value),
    'クラス':getChoiceValue('fClassSelect','fClassCustom'),
    '種別':getTypeValue(),
    '給与区分':String($('fPayrollCategory')?.value||'').trim(),
    '担当講師':getChoiceValue('fTeacherSelect','fTeacherCustom'),
    '教室':getRoomValue(),
    '時間番号':$('fSlot').value,
    '開始':$('fStart').value,
    '終了':$('fEnd').value,
    '科目':getChoiceValue('fSubjectSelect','fSubjectCustom'),
    '備考':$('fNote').value
  });

  if(!row['日付']){ $('formMsg').textContent='日付は必須です。'; return; }
  if(!row['クラス']||!row['種別']){
    $('formMsg').textContent='クラス・種別は必須です。担当講師は空欄でも保存できます。';
    return;
  }

  if(generatorSaveProgress?.unknown){$('formMsg').textContent='保存結果が不明です。「保存状況を確認」を押してください。入力は残っています。';return;}
  $('saveAdd').disabled=true;
  $('formMsg').textContent='保存中…';
  let stage='授業予定';
  const signature=JSON.stringify(row);
  if(!generatorSaveProgress||generatorSaveProgress.session!==generatorModalSession)generatorSaveProgress={session:generatorModalSession};
  const progress=generatorSaveProgress;

  try{
    const payload=mode==='edit'
      ? {action:'update',sourceKey:source,row}
      : {action:'add',row};

    const count=mode==='add'?Number($('fCreateCount')?.value||1):1;
    const linked=count>1;
    if(mode==='add'&&!linked){if(!generatorCreateRequest||generatorCreateRequest.signature!==signature)generatorCreateRequest={signature,id:crypto.randomUUID()};payload.requestId=generatorCreateRequest.id;}
    if(linked){
      const input={row,count,mealBreak:$('fCreateMeal').value==='1'},signature=JSON.stringify(input);
      if(!generatorCreateRequest||generatorCreateRequest.signature!==signature)generatorCreateRequest={signature,id:crypto.randomUUID()};
      Object.assign(payload,input,{requestId:generatorCreateRequest.id});
    }
    let j;
    if(progress.confirmed&&progress.signature===signature){j={ok:true,row:progress.row};}
    else{
    if(mode==='add'&&progress.confirmed){payload.action='update';payload.sourceKey=progress.source;delete payload.requestId;}
    progress.pending={signature,row,payload,linked};
    const r=await fetch(linked?'lesson_create_group_api.php':'lesson_add_api.php',{
      method:'POST',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify(payload)
    });
    try{j=await r.json();}catch(e){throw Object.assign(new Error('サーバーの保存応答を読み取れません。'),{unconfirmedWrite:true});}
    if(j.scheduleSaved)throw Object.assign(new Error(j.error),{unconfirmedWrite:true});
    if(!r.ok||!j.ok) throw new Error(j.error||'保存失敗');
    }
    progress.confirmed=true;progress.signature=signature;progress.row=j.row||row;progress.source=source||('ADD:'+j.row?.['_追加ID']);

    operation.update(40,'授業予定の保存完了');
    if(j.group){operation.update(100,'保存完了');forceCloseModal();LessonGroups.returnToGenerator(j.group);return;}
    if(mode==='edit'){
      edits[source]=normalize(j.row||row);
    }else{
      const index=addedRows.findIndex(r=>r['_追加ID']&&r['_追加ID']===j.row?.['_追加ID']);
      if(index>=0)addedRows[index]=normalize(j.row||row);else addedRows.push(normalize(j.row||row));
      if(payload.action==='update')edits[progress.source]=normalize(j.row||row);
    }

    applyEdits();
    refreshChoices();
    render();
    stage='出欠・招待生徒';
    if(mode==='edit' && document.querySelector('.generator-att-select')){
      const attendanceSaved=await persistGeneratorAttendance({row:normalize(j.row||row)});
      if(!attendanceSaved){$('formMsg').textContent='授業予定は保存済みです。出欠・招待生徒の保存失敗：'+$('generatorAttendanceMsg').textContent;return;}
    }
    operation.update(65,'出欠・招待生徒の保存完了');
    stage='共有メモ';
    if(mode==='edit'&&!await saveGeneratorTeacherMemo()){$('formMsg').textContent='授業予定は保存済みです。共有メモ：'+$('teacherSharedMemoMsg').textContent;return;}
    operation.update(80,'共有メモの保存完了');
    stage='カルテ・宿題';
    if(window.GeneratorExtras && mode==='edit') await GeneratorExtras.save(j.row||row);
    operation.update(100,'保存完了');
    forceCloseModal();
    void window.LessonFixed?.refreshAll().catch(error=>console.warn('保存後の状態更新に失敗',error));
    if(mode==='add')window.HistoryWindow?.goTo(generatorDateToIso((j.row||row)['日付']));
  }catch(e){
    $('formMsg').textContent=(progress.confirmed?'授業予定は保存済みです。':'')+stage+'の'+(e.unconfirmedWrite?'保存結果が不明：':'保存失敗：')+(e.message||e);
    if(stage==='授業予定'&&e.unconfirmedWrite){progress.unknown=true;showGeneratorSaveVerification(progress);}
  }finally{
    $('saveAdd').disabled=false;
  }
  }finally{operation.finish();}
}

async function deleteCurrentLesson(){
  if(generatorParking||LessonOperationProgress.busy($('modal')))return;
  const sourceKey=String($('fSourceKey').value||'').trim();
  if(!sourceKey) return;

  const row=getRowBySourceKey(sourceKey);
  const label=row ? `${row['日付']} ${row['時間番号']} ${row['クラス']}` : 'この授業';
  if(!confirm(`${label}を削除しますか？`)) return;
  const operation=LessonOperationProgress.begin($('modal'),$('deleteLesson'),'delete');
  if(!operation)return;

  const saved=generatorEditView?.source===sourceKey?generatorEditView:null;
  const position=saved?.position||window.GeneratorView?.capture(),display=saved?.display||captureGeneratorDisplay();
  $('deleteLesson').disabled=true;
  $('saveAdd').disabled=true;
  $('formMsg').textContent='削除中…';

  try{
    await window.GeneratorExtras?.waitAuto?.();
    const response=await fetch('lesson_add_api.php',{
      method:'POST',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({action:'delete',sourceKey})
    });
    const result=await response.json();
    if(!response.ok||!result.ok) throw new Error(result.error||'削除失敗');

    edits[sourceKey]={_deleted:true};

    applyEdits();
    await window.LessonFixed?.refreshAll();
    refreshChoices();
    applyGeneratorDisplay(display);
    forceCloseModal();
    render({position});
    window.GeneratorView?.hold?.(position);
    $('status').textContent='授業を削除しました。';
  }catch(e){
    $('formMsg').textContent='削除失敗：'+(e.message||e);
  }finally{
    operation.finish();
    $('deleteLesson').disabled=false;
    $('saveAdd').disabled=false;
  }
}

function setExcelIoStatus(message,isError=false){
  const el=$('excelIoStatus');
  if(!el) return;
  el.textContent=message;
  el.classList.toggle('error',!!isError);
}
function chooseScheduleSheet(wb){
  if(wb.Sheets['時間割データ']) return '時間割データ';
  if(wb.Sheets['時間割']) return '時間割';
  for(const name of wb.SheetNames){
    const rows=XLSX.utils.sheet_to_json(wb.Sheets[name],{header:1,defval:'',range:0});
    const first=rows.slice(0,5).flat().map(v=>String(v||'').replace(/[\s　]+/g,''));
    if(first.includes('日付') && (first.includes('クラス') || first.includes('担当講師'))) return name;
  }
  return wb.SheetNames[0];
}
async function importSelectedExcel(){
  const file=$('excelUpload').files && $('excelUpload').files[0];
  if(!file){
    setExcelIoStatus('先にExcelファイルを選択してください。',true);
    return;
  }
  $('loadExcel').disabled=true;
  setExcelIoStatus(`${file.name} を読み込んでいます…`);
  try{
    const wb=XLSX.read(await file.arrayBuffer(),{type:'array',cellDates:true});
    if(!wb.SheetNames.length) throw new Error('Excelにシートがありません');
    const sheetName=chooseScheduleSheet(wb);
    const imported=XLSX.utils.sheet_to_json(wb.Sheets[sheetName],{defval:''}).map(normalize);
    if(!imported.length) throw new Error('時間割データを読み込めませんでした');

    baseWorkbook=wb;
    baseWorkbookName=file.name||'schedule.xlsx';
    baseSheetName=sheetName;
    excelRows=imported;
    addedRows=[];
    edits={};
    const importedStudents=studentSheetRowsFromWorkbook(wb);
    if(importedStudents!==null){
      studentRows=importedStudents;
      await saveStudentMaster();
      renderMasterList();
    }
    applyEdits();
    await window.LessonFixed?.refreshAll();
    refreshChoices();
    render();
    setExcelIoStatus(`${baseWorkbookName} を土台として読み込みました（時間割 ${allRows.length}件／生徒マスタ ${studentRows.filter(r=>r['生徒名']).length}件）`);
  }catch(e){
    console.error(e);
    setExcelIoStatus('Excel読込エラー：'+(e.message||e),true);
  }finally{
    $('loadExcel').disabled=false;
  }
}
function getRowBySourceKey(sourceKey){
  return allRows.find(r=>r['_sourceKey']===sourceKey)||null;
}
async function moveLessonToCell(sourceKey,date,slot,room){
  let row=getRowBySourceKey(sourceKey),sourceVersion;
  if(!row) return;
  if(window.LessonGroups?.forSource(sourceKey)){if(await GroupScheduleActions.move(sourceKey,{date,slot,room})){await LessonGroups.refresh();await load();await window.LessonFixed?.refreshAll();$('status').textContent='連結した授業をまとめて移動しました。';}return;}
  if(Workspace.iso(row['日付'])!==Workspace.iso(date)){
    const result=await LessonPlacement.drop(sourceKey,{date:Workspace.iso(date),slot,room});if(!result)return;
    if(result.action==='copied'){await load();$('status').textContent='元の授業を残してコピーしました。';return;}
    row=result.row;sourceVersion=result.version;
  }


  const occupied=allRows.some(r=>
    r['_sourceKey']!==sourceKey &&
    r['日付']===date &&
    r['時間番号']===slot &&
    roomKey(r['教室'])===room
  );


  const times=SLOTS[slot]||['',''];
  const moved=normalize(Object.assign({},row,{
    '日付':date,
    '時間番号':slot,
    '教室':room==='__OTHER__'?'':room,
    '開始':times[0],
    '終了':times[1]
  }));

  try{
    let payload={action:'update',sourceKey,row:moved,...(sourceVersion?{sourceVersion}:{})};
    let response=await fetch('lesson_add_api.php',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
    let result=await response.json();
    if(!window.StaffAuth&&response.status===409&&result.ngConflict&&confirm(result.error+'\nそれでも移動しますか？')){payload.overrideNg=true;response=await fetch('lesson_add_api.php',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});result=await response.json();}
    if(!response.ok||!result.ok) throw new Error(result.error||'移動保存失敗');
    edits[sourceKey]=normalize(result.row||moved);
    applyEdits();
    await window.LessonFixed?.refreshAll();
    refreshChoices();
    render();
    $('status').textContent='授業を移動しました。';
  }catch(e){
    alert('移動保存に失敗しました：'+(e.message||e));
  }
}
function bindDragAndDrop(root=document){
  root.querySelectorAll('.lesson[draggable="true"]').forEach(card=>{
    card.addEventListener('dragstart',e=>{
      draggedSourceKey=card.dataset.sourceKey||'';
      card.classList.add('dragging');
      e.dataTransfer.effectAllowed='copyMove';
      e.dataTransfer.setData('text/plain',draggedSourceKey);
    });
    card.addEventListener('dragend',()=>{
      draggedSourceKey='';
      card.classList.remove('dragging');
      document.querySelectorAll('.generator-slot').forEach(cell=>cell.classList.remove('drop-target'));
    });
  });

  root.querySelectorAll('.generator-slot').forEach(cell=>{
    const occupied=cell.querySelector('.lesson')!==null;
    cell.addEventListener('dragover',e=>{

      e.preventDefault();
      e.dataTransfer.dropEffect='move';
      cell.classList.add('drop-target');
    });
    cell.addEventListener('dragleave',()=>cell.classList.remove('drop-target'));
    cell.addEventListener('drop',e=>{
      e.preventDefault();
      cell.classList.remove('drop-target');

      const sourceKey=e.dataTransfer.getData('text/plain')||draggedSourceKey;
      if(!sourceKey) return;
      const target=window.DayCompare?.dropCell(cell,e.clientX)||cell;moveLessonToCell(sourceKey,target.dataset.date||'',target.dataset.slot||'',target.dataset.room||'');
    });
  });
}

async function loadExcelTemplate(){
  if(baseWorkbook)return baseWorkbook;
  if(!templatePromise)templatePromise=(async()=>{const r=await fetch(FILE+'?v='+Date.now());if(!r.ok)throw Error('Excelのひな形を読み込めません');const wb=XLSX.read(await r.arrayBuffer(),{type:'array',cellDates:true});baseWorkbook=wb;baseWorkbookName=FILE;baseSheetName=chooseScheduleSheet(wb);return wb;})().finally(()=>{templatePromise=null;});
  return templatePromise;
}
async function exportExcel(){
  try{
    // Keep extra template sheets when available; server-only installations can
    // still export their current lessons and students without an Excel file.
    try{await loadExcelTemplate();}catch(e){console.warn('Excelのひな形なしで現在データを書き出します',e);}
    const headers=['日付','日区分','授業ID','クラス','種別','給与区分','担当講師','教室','時間番号','開始','終了','科目','備考'];
    const rows=allRows.map(r=>Object.fromEntries(headers.map(k=>[k,r[k]||''])));
    const ws=XLSX.utils.json_to_sheet(rows,{header:headers});
    let wb;
    if(baseWorkbook){
      wb=baseWorkbook;
      wb.Sheets[baseSheetName]=ws;
      if(!wb.SheetNames.includes(baseSheetName)) wb.SheetNames.push(baseSheetName);
    }else{
      wb=XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb,ws,'時間割データ');
    }
    const studentHeaders=['生徒名','クラス','優先度'];
    const studentWs=XLSX.utils.json_to_sheet(studentRows.map(r=>Object.fromEntries(studentHeaders.map(k=>[k,r[k]??'']))),{header:studentHeaders});
    wb.Sheets['生徒マスタ']=studentWs;
    if(!wb.SheetNames.includes('生徒マスタ')) wb.SheetNames.push('生徒マスタ');
    const base=String(baseWorkbookName||'schedule.xlsx').replace(/\.(xlsx|xls)$/i,'');
    const filename=base+'_updated.xlsx';
    XLSX.writeFile(wb,filename,{compression:true});
    setExcelIoStatus(`${filename} をダウンロードしました`);
  }catch(e){
    console.error(e);
    setExcelIoStatus('Excel出力エラー：'+(e.message||e),true);
  }
}
const generatorDisplayFilters=['teacherFilter','classFilter','generatorRoomFilter','generatorStudentFilter'];
function captureGeneratorDisplay(){
 // Include rooms opened by default, not just rooms the user tapped. Deleting the
 // last lesson otherwise collapses its whole room and removes the scroll anchor.
 const rooms=new Map(generatorMobileRoomStates);
 for(const el of $('gridWrap').querySelectorAll('.generator-mobile-room[data-lane]'))rooms.set(el.dataset.lane,el.getAttribute('aria-expanded')==='true');
 return {range:window.HistoryWindow?{anchor:HistoryWindow.anchor,days:HistoryWindow.days}:null,visibleDays,
  filters:Object.fromEntries(generatorDisplayFilters.map(id=>[id,$(id)?.value||''])),rooms:[...rooms],compare:window.DayCompare?.capture?.()};
}
function applyGeneratorDisplay(state){
 if(!state)return;
 HistoryWindow.restoreRange(state.range);
 if(Number.isInteger(state.visibleDays)&&state.visibleDays>=7&&state.visibleDays<=700){
  visibleStart=HistoryWindow.start().replaceAll('-','/');visibleDays=state.visibleDays;
 }
 restoreDisplayFilters(state.filters);
 for(const pair of Array.isArray(state.rooms)?state.rooms:[])if(Array.isArray(pair)&&typeof pair[0]==='string'&&typeof pair[1]==='boolean')generatorMobileRoomStates.set(pair[0],pair[1]);
 window.DayCompare?.restore?.(state.compare);
}
function restoreDisplayFilters(filters){
 for(const id of generatorDisplayFilters){
  const el=$(id),selected=filters?.[id];
  if(!el||typeof selected!=='string')continue;
  // A filter can lose its last matching row during the deletion; keep the selection.
  if(selected&&!Array.from(el.options).some(o=>o.value===selected))el.add(new Option(selected==='__UNSET__'?'未設定':selected,selected));
  el.value=selected;
 }
}
// A new render alone cannot refresh allRows when a tab regains focus.
// Never replace confirmed server rows with a template after a failed request.
let scheduleRevision=0,loadSequence=0,loadingSchedule=0,lastScheduleSnapshot=null;
let refreshPending=false,refreshInFlight=false,refreshTimer;
function showScheduleWarning(){
  if($('generatorRefreshWarning'))return;
  const warning=document.createElement('div');
  warning.id='generatorRefreshWarning';
  warning.setAttribute('role','alert');
  warning.textContent='最新の時間割を取得できません。追加・変更の前に再取得してください。';
  const retry=document.createElement('button');
  retry.type='button';retry.textContent='再取得';
  retry.onclick=()=>scheduleLoaded?requestScheduleRefresh():load();
  warning.append(retry);
  $('gridWrap').prepend(warning);
}
function editingSchedule(){
  return !$('modal').classList.contains('hidden')||draggedSourceKey||
    document.querySelector('dialog[open],.is-resizing,.is-resize-saving,.generator-day-note:focus')||
    [...document.querySelectorAll('.generator-day-note-status')].some(el=>['未保存','保存失敗'].includes(el.textContent));
}
function requestScheduleRefresh(){
  refreshPending=true;
  clearTimeout(refreshTimer);
  refreshTimer=setTimeout(refreshOnReturn,150);
}
async function refreshOnReturn(){
  if(!refreshPending||document.hidden||refreshInFlight||loadingSchedule)return;
  if(!scheduleLoaded){refreshPending=false;await load();return;}
  if(editingSchedule()){refreshTimer=setTimeout(refreshOnReturn,1000);return;}
  refreshPending=false;
  refreshInFlight=true;
  const revision=scheduleRevision,seq=loadSequence;
  try{
    const previousGroups=JSON.stringify(window.LessonGroups?.groups);
    const [snapshot,groups]=await Promise.all([readServerSchedule(),window.LessonGroups?.refresh()]);
    if(seq!==loadSequence||revision!==scheduleRevision)return;
    if(document.hidden||editingSchedule()){requestScheduleRefresh();return;}
    if(!snapshot)throw Error('授業を取得できません。');
    const signature=JSON.stringify(snapshot);
    if(signature===lastScheduleSnapshot&&previousGroups===JSON.stringify(groups)){
      $('generatorRefreshWarning')?.remove();
      return;
    }
    const filters=Object.fromEntries(generatorDisplayFilters.map(id=>[id,$(id)?.value||'']));
    setServerSchedule(snapshot,signature);
    refreshChoices();
    window.GeneratorExtras?.refresh();
    restoreDisplayFilters(filters);
    render();
    $('generatorRefreshWarning')?.remove();
  }catch(error){
    if(seq===loadSequence&&revision===scheduleRevision)showScheduleWarning();
  }finally{
    refreshInFlight=false;
    if(refreshPending)requestScheduleRefresh();
  }
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)requestScheduleRefresh();});
window.addEventListener('focus',requestScheduleRefresh);
window.addEventListener('online',requestScheduleRefresh);
window.addEventListener('storage',event=>{
  if(event.key==='teacher-open-slots-saved'&&!document.hidden)requestScheduleRefresh();
});
async function readServerSchedule(){
 const response=await fetch('data_api.php?v='+Date.now(),{cache:'no-store'});
 if(!response.ok)throw Error('時間割の取得に失敗しました。');
 const result=await response.json();
 if(!result?.ok)throw Error(result?.error||'最新の時間割を確認できません。');
 if(result.initialized===false&&!scheduleLoaded)return null;
 if(!result.initialized||!Array.isArray(result.schedule))throw Error('時間割の形式を確認できません。');
 return result;
}
function setServerSchedule(dj,signature=JSON.stringify(dj)){
 // Keep both editing bases so a later applyEdits also includes server additions.
  excelRows=dj.schedule.filter(r=>!String(r._sourceKey||'').startsWith('ADD:')).map(normalize);
  addedRows=dj.schedule.filter(r=>String(r._sourceKey||'').startsWith('ADD:')).map(normalize);
  edits={};
  applyEdits();
  if(Array.isArray(dj.students)){
    studentRows=dj.students.map(normalizeStudentRow).filter(r=>r['クラス']);
  }
  lastScheduleSnapshot=signature;
}
async function load(){
  const seq=++loadSequence,revision=scheduleRevision;
  loadingSchedule++;
  try{
    window.LessonTransferList?.list().catch(()=>{});
    const [snapshot]=await Promise.all([readServerSchedule(),window.LessonGroups?.ready?.catch(()=>window.LessonGroups.refresh()),loadLessonVisibility(),window.Workspace?.refresh(),window.SchoolHolidays?.load()]);
    if(seq!==loadSequence||revision!==scheduleRevision)return;
    if(snapshot){
      setServerSchedule(snapshot);
    }else{
      // 初期化前の環境だけ従来方式(schedule.xlsx + added/edited)へフォールバック。
      await loadExcelTemplate();
      await loadStudentMaster(baseWorkbook);
      const ar=await fetch('lesson_add_api.php?v='+Date.now(),{cache:'no-store'});
      if(!ar.ok)throw Error('追加授業の取得に失敗しました。');
      const j=await ar.json();
      if(seq!==loadSequence||revision!==scheduleRevision)return;
      if(!j.ok||!Array.isArray(j.rows))throw Error('追加授業の形式を確認できません。');
      const ws=baseWorkbook.Sheets[baseSheetName];
      excelRows=XLSX.utils.sheet_to_json(ws,{defval:''}).map(normalize);
      addedRows=j.rows.map(normalize);
      edits=j.edits&&typeof j.edits==='object'?j.edits:{};
      applyEdits();
    }

    refreshChoices();
    if(window.GeneratorExtras) GeneratorExtras.refresh();
    const returned=window.GroupScheduleActions?.generatorDeleteView();
    applyGeneratorDisplay(returned?.generator);
    $('excelIoStatus').textContent='最新の授業を表示しています。';
    scheduleLoaded=true;render({position:returned?.position});
    $('generatorRefreshWarning')?.remove();
    if(returned){window.GeneratorView?.hold?.(returned.position);window.GroupScheduleActions?.finishGeneratorDeleteView?.();}
    const linkedDate=new URLSearchParams(location.search).get('linkedDate');
    if(linkedDate&&/^\d{4}-\d{2}-\d{2}$/.test(linkedDate)&&!new URLSearchParams(location.search).has('openSource')&&!window.__generatorLinkedDate){
      window.__generatorLinkedDate=true;
      $('status').textContent='授業を連結しました。コマを押すと共通の詳細を開けます。';
    }
    const openSource=new URLSearchParams(location.search).get('openSource');
    if(openSource&&!window.__generatorOpenedSource){const target=allRows.find(r=>r._sourceKey===openSource);window.__generatorOpenedSource=true;if(target){await openEditModal(target);}else{$('status').textContent='対象のコマが見つかりません。削除・変更された可能性があります。別のコマへは移動していません。';}}
  }catch(e){
    console.error(e);
    if(seq!==loadSequence||revision!==scheduleRevision)return;
    showScheduleWarning();
    $('status').textContent='読込エラー：'+e.message;
  }finally{
    loadingSchedule--;
    if(refreshPending&&!loadingSchedule)requestScheduleRefresh();
  }
}


const quickAddDate=$('quickAddDate');
if(quickAddDate && !quickAddDate.value){
  const d=new Date(); d.setDate(d.getDate()+1);
  quickAddDate.value=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}
if($('quickAddLesson')) $('quickAddLesson').onclick=()=>{
  const iso=String($('quickAddDate')?.value||'').trim();
  const slot=String($('quickAddSlot')?.value||'①').trim();
  if(!iso){ setExcelIoStatus('追加する日付を選んでください',true); return; }
  openAddModal(isoToGeneratorDate(iso),slot,'');
};
if($('fSlot')) $('fSlot').addEventListener('change',()=>{
  const slot=$('fSlot').value;
  if(SLOTS[slot]){ $('fStart').value=SLOTS[slot][0]; $('fEnd').value=SLOTS[slot][1]; }
  updateGeneratorCreateOptions(false,true);
});
if($('fCreateCount'))$('fCreateCount').onchange=()=>updateGeneratorCreateOptions(false,true);

['teacherFilter','classFilter','showPast'].forEach(id=>$(id).addEventListener('change',render));
$('clearFilters').onclick=()=>{
  $('teacherFilter').value='';
  $('classFilter').value='';
  render();
};
$('modalClose').onclick=$('cancelAdd').onclick=closeModal;
// Close only clicks that start and finish on the backdrop, not text-selection drags.
let generatorBackdropPressed=false;
$('modal').addEventListener('pointerdown',e=>{generatorBackdropPressed=e.target===$('modal');});
$('modal').addEventListener('click',e=>{
  const outside=e.target===$('modal')&&generatorBackdropPressed;
  generatorBackdropPressed=false;
  if(outside)requestCloseModal();
});
if($('generatorTransferList'))$('generatorTransferList').onclick=()=>LessonTransferList.open();
if($('generatorPickTransfer'))$('generatorPickTransfer').onclick=()=>{
  const date=$('fDate').value,slot=$('fSlot').value,room=getRoomValue();
  if(!date||!SLOTS[slot]){$('formMsg').textContent='配置先の日付と時間番号を選んでください。';return;}
  if(generatorModalHasChanges()&&!confirm('入力中の新規授業の代わりに、振替授業を配置しますか？'))return;
  const position=window.GeneratorView?.capture(),display=captureGeneratorDisplay();
  LessonTransferList.open({date,slot,room},async()=>{
    forceCloseModal();
    try{
      await LessonGroups.refresh();await load();await window.LessonFixed?.refreshAll();
      applyGeneratorDisplay(display);render({position});window.GeneratorView?.hold?.(position);
      $('status').textContent='振替授業を配置しました。';
    }catch(e){$('status').textContent='振替は保存済みです。コマ生成を開き直して確認してください。';}
  });
};
if($('generatorParkLesson'))$('generatorParkLesson').onclick=async()=>{
  if(generatorParking||$('saveAdd').disabled||$('deleteLesson').disabled)return;
  const context=generatorSaveContext(),source=context.source,row=getRowBySourceKey(source);
  if(!row)return;
  await window.GeneratorExtras?.waitAuto?.();
  if(generatorParking||$('saveAdd').disabled||$('deleteLesson').disabled||!generatorSaveIsCurrent(context))return;
  if(generatorModalHasChanges()){$('formMsg').textContent='入力中の変更を先に保存してから振替リストへ移してください。';return;}
  const saved=generatorEditView?.source===source?generatorEditView:null;
  const position=saved?.position||window.GeneratorView?.capture(),display=saved?.display||captureGeneratorDisplay();
  generatorParking=$('saveAdd').disabled=$('deleteLesson').disabled=$('generatorParkLesson').disabled=true;
  $('formMsg').textContent='振替リストに移動中…';
  try{
    await LessonTransferList.park(row);
    edits[source]={_deleted:true};
    applyEdits();refreshChoices();applyGeneratorDisplay(display);forceCloseModal();render({position});window.GeneratorView?.hold?.(position);
    $('status').textContent='振替リストに移しました。';
    LessonTransferList.list().catch(()=>{});await window.LessonFixed?.refreshAll();
  }catch(e){
    if(!$('modal').classList.contains('hidden'))$('formMsg').textContent=e.message;
  }finally{
    generatorParking=$('saveAdd').disabled=$('deleteLesson').disabled=$('generatorParkLesson').disabled=false;
  }
};
$('saveAdd').onclick=saveForm;
$('deleteLesson').onclick=(e)=>{e.preventDefault();e.stopPropagation();deleteCurrentLesson();};
$('duplicateNextLesson').onclick=duplicateLessonToNextSlot;
$('repeatLesson').onclick=async()=>{
  if(generatorModalHasChanges()){$('formMsg').textContent='詳細に未保存の変更があります。先に保存してから連続配置してください。';return;}
  const result=await LessonRepeat.show($('fSourceKey').value);if(!result)return;
  forceCloseModal();
  try{await load();$('status').textContent=result.dates.length+'日へ'+result.count+'コマを配置しました。';}
  catch(e){$('status').textContent='配置は保存済みです。再読み込みして確認してください。';}
};
$('saveTeacherSharedMemo').onclick=saveGeneratorTeacherMemo;
$('saveGeneratorAttendance').onclick=async(e)=>{e.preventDefault();e.stopPropagation();await window.GeneratorExtras?.waitAuto?.();await persistGeneratorAttendance();window.GeneratorExtras?.resumeAuto?.();};
$('loadExcel').onclick=importSelectedExcel;
$('exportExcel').onclick=exportExcel;

const futureToggle=$('toggleFutureAddPanel');
if(futureToggle){
  futureToggle.onclick=()=>{
    const body=$('futureAddPanelBody');
    if(!body) return;
    const open=body.classList.contains('hidden');
    body.classList.toggle('hidden',!open);
    futureToggle.textContent=open?'閉じる':'開く';
  };
}
$('toggleMasterPanel').onclick=()=>{
  const body=$('masterPanelBody');
  const open=body.classList.contains('hidden');
  body.classList.toggle('hidden',!open);
  $('toggleMasterPanel').textContent=open?'閉じる':'開く';
  if(open) renderMasterList();
};
$('addMasterClass').onclick=addMasterClass;
$('addMasterStudent').onclick=addMasterStudent;
['masterClassFilter','masterSortField','masterSortDir'].forEach(id=>$(id).addEventListener('change',renderMasterList));
$('masterSearch').addEventListener('input',renderMasterList);
$('masterClearFilters').onclick=()=>{
  $('masterSearch').value='';
  $('masterClassFilter').value='';
  $('masterSortField').value='class';
  $('masterSortDir').value='asc';
  renderMasterList();
};

const lessonVisibilityToggle=$('toggleLessonVisibilityPanel');
if(lessonVisibilityToggle){
  lessonVisibilityToggle.onclick=()=>{
    const body=$('lessonVisibilityPanelBody');
    const open=body.classList.contains('hidden');
    body.classList.toggle('hidden',!open);
    lessonVisibilityToggle.textContent=open?'閉じる':'開く';
    if(open) renderLessonVisibilityList();
  };
}
if($('lessonVisibilityShowAll')) $('lessonVisibilityShowAll').onclick=async()=>{
  try{await showAllLessonsInChoices();}catch(e){$('lessonVisibilityStatus').textContent='保存失敗：'+(e.message||e);}
};

$('fTypeSelect').addEventListener('change',()=>{
  const custom=$('fTypeSelect').value==='__CUSTOM__';
  $('fTypeCustom').classList.toggle('hidden',!custom);
  if(custom) $('fTypeCustom').focus();
});


$('fRoomSelect').addEventListener('change',()=>{
  const custom=$('fRoomSelect').value==='__CUSTOM__';
  $('fRoomCustom').classList.toggle('hidden',!custom);
  if(custom) $('fRoomCustom').focus();
  else $('fRoomCustom').value='';
});

[
  ['fClassSelect','fClassCustom'],
  ['fTeacherSelect','fTeacherCustom'],
  ['fSubjectSelect','fSubjectCustom']
].forEach(([selectId,customId])=>{
  $(selectId).addEventListener('change',()=>{
    const custom=$(selectId).value==='__CUSTOM__';
    $(customId).classList.toggle('hidden',!custom);
    if(custom) $(customId).focus();
    else $(customId).value='';
  });
});




$('excelUpload').addEventListener('change',()=>{
  const file=$('excelUpload').files && $('excelUpload').files[0];
  if(file) setExcelIoStatus(`${file.name} を選択しました。「Excelを読み込む」を押してください。`);
});

loadGeneratorDailyNotes().then(n=>{generatorDailyNotes=n||{}; if(document.getElementById('grid')) render();});
load();

window.Generator={captureDisplay:captureGeneratorDisplay,verticalLayout:generatorVerticalLayout,attendanceReady:()=>generatorOpsLoaded,saveAttendance:()=>persistGeneratorAttendance({automatic:true}),fieldsChanged:generatorFieldsChanged,hasDraft:()=>!$('modal').classList.contains('hidden')&&generatorModalHasChanges(),saveContext:generatorSaveContext,isCurrentSave:generatorSaveIsCurrent,markSaved:markGeneratorFieldsSaved,currentRow:currentModalRow,reload:load,render,refreshChoices,rows:()=>allRows,students:()=>studentRows,eventKey:generatorEventKey,open:openEditModal};
document.addEventListener('history-window-change',render);
})();
