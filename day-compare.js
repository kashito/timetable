(()=>{'use strict';
const iso=d=>String(d).replaceAll('/','-'),shift=(d,n)=>new Date(Date.parse(d+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
let enabled=false,from='',to='',restoredRooms=null,emptyRooms=false,restoreOpen=true;
function capture(){
 if(!enabled)return null;
 const rooms=[...new Set([...document.querySelectorAll('#grid .generator-room-label[data-view-room]')].map(e=>e.dataset.viewRoom))];
 return {from,to,open:document.getElementById('dayCompare')?.open!==false,empty:!!document.getElementById('compareEmptyRooms')?.checked,rooms};
}
function restore(state){
 if(!state||!/^\d{4}-\d{2}-\d{2}$/.test(state.from)||!/^\d{4}-\d{2}-\d{2}$/.test(state.to)||state.from===state.to)return;
 enabled=true;from=state.from;to=state.to;emptyRooms=!!state.empty;
 restoredRooms=new Set(Array.isArray(state.rooms)?state.rooms:[]);
 document.body.classList.add('dc-active');
 restoreOpen=state.open!==false;
 syncControls();
}
function syncControls(){
 if(!enabled||!document.getElementById('compareFrom'))return;
 document.getElementById('dayCompare').open=restoreOpen;
 document.getElementById('compareFrom').value=from;document.getElementById('compareTo').value=to;
 document.getElementById('compareEmptyRooms').checked=emptyRooms;
 document.getElementById('compareCopy').disabled=false;document.getElementById('compareEnd').hidden=false;
 document.getElementById('compareMessage').textContent='上：参考日 ／ 下：調整日。コマをクリックして編集できます。';
 document.getElementById('dayCompare').dispatchEvent(new Event('input'));
}
function layout(){const grid=document.querySelector('#grid .generator-grid');if(grid)window.LessonResize?.layoutGenerator(grid);}
function dropCell(cell,x){if(window.Generator?.verticalLayout?.())return cell;const grid=cell.closest('.generator-grid'),heads=[...grid.querySelectorAll(':scope > .head')].slice(1),i=heads.findIndex(h=>{const r=h.getBoundingClientRect();return x>=r.left&&x<r.right;});return i<0?cell:[...grid.querySelectorAll('.generator-slot')].find(c=>c.dataset.date===cell.dataset.date&&c.dataset.room===cell.dataset.room&&c.dataset.slot===[...'①②③④⑤⑥⑦⑧⑨⑩⑪'][i])||cell;}
window.DayCompare={capture,restore,dropCell,get active(){return enabled;},dates:()=>[from,to],showRoom:(room,rows)=>restoredRooms?.has(room)||emptyRooms||document.getElementById("compareEmptyRooms")?.checked||rows.some(r=>((v)=>["","青","黄","白","ガラス","PC","自宅可"].includes(v)?v:"__OTHER__")(String(r["教室"]||"").trim())===room)||(rows.length===0&&room==="青"),layout};
function install(){
 const bar=document.getElementById('generatorDateNavigation');
 if(!bar){setTimeout(install,100);return;}
 const panel=document.createElement('details');
 panel.id='dayCompare';
 panel.innerHTML=`
  <summary>
   <svg aria-hidden="true" width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6">
    <rect x="2" y="2" width="16" height="6" rx="1.5"/><rect x="2" y="12" width="16" height="6" rx="1.5"/>
   </svg>
   2日を上下で比較・コピー
  </summary>
  <div class="dc-tools">
   <div class="dc-dates">
    <label for="compareFrom"><span class="dc-label">上：参考にする日</span>
     <input type="date" id="compareFrom" aria-describedby="compareFromWeekday">
     <span class="dc-weekday" id="compareFromWeekday"></span>
    </label>
    <label for="compareTo"><span class="dc-label">下：予定を組む日</span>
     <input type="date" id="compareTo" aria-describedby="compareToWeekday">
     <span class="dc-weekday" id="compareToWeekday"></span>
    </label>
   </div>
   <div class="dc-actions">
    <button type="button" id="compareShow">上下に表示</button>
    <button type="button" id="compareCopy" disabled>上の日を下の日へコピー</button>
    <button type="button" id="compareEnd" hidden>通常表示に戻す</button>
    <label class="dc-empty"><input type="checkbox" id="compareEmptyRooms">空き教室も表示</label>
   </div>
   <span id="compareMessage" role="status"></span>
  </div>`;
 bar.append(panel);
 const $=id=>document.getElementById(id);
 const initial=iso(new URL(location.href).searchParams.get('linkedDate')||HistoryWindow.start());
 $('compareTo').value=initial;
 $('compareFrom').value=shift(initial,-7);
 const weekday=new Intl.DateTimeFormat('ja-JP',{weekday:'short',timeZone:'Asia/Tokyo'});
 function weekdays(){
  for(const id of ['compareFrom','compareTo']){
   const value=$(id).value;
   $(id+'Weekday').textContent=value?weekday.format(new Date(value+'T12:00:00+09:00')):'';
  }
  $('compareCopy').disabled=!enabled||$('compareFrom').value!==from||$('compareTo').value!==to;
 }
 weekdays();
 panel.addEventListener('input',weekdays);
 syncControls();
 panel.addEventListener('toggle',()=>{
  // Keep the date row reachable even when the comparison takes more than the available height.
  document.getElementById('generatorViewBar').scrollTop=0;
  window.dispatchEvent(new Event('generator-toolbar-resized'));
 });
 $('compareShow').onclick=()=>{
  const upper=$('compareFrom').value,lower=$('compareTo').value;
  if(!upper||!lower||upper===lower){$('compareMessage').textContent='異なる2日を指定してください。';return;}
  from=upper;to=lower;
  enabled=true;restoredRooms=null;emptyRooms=$('compareEmptyRooms').checked;document.body.classList.add('dc-active');$('compareCopy').disabled=false;$('compareEnd').hidden=false;$('compareMessage').textContent='上：参考日 ／ 下：調整日。コマをクリックして編集できます。';Generator.render();window.GeneratorView?.scrollStart();};
 $('compareEmptyRooms').onchange=()=>{restoredRooms=null;emptyRooms=$('compareEmptyRooms').checked;if(enabled)Generator.render();};
 $('compareCopy').onclick=async()=>{try{await WeekCopy.open(from,to);}catch(e){$('compareMessage').textContent=e.message;}};
 $('compareEnd').onclick=()=>{enabled=false;restoredRooms=null;document.body.classList.remove('dc-active');$('compareEnd').hidden=true;$('compareCopy').disabled=true;$('compareMessage').textContent='';Generator.render();};
 document.addEventListener('history-window-change',()=>{if(enabled){enabled=false;restoredRooms=null;document.body.classList.remove('dc-active');$('compareEnd').hidden=true;$('compareCopy').disabled=true;$('compareMessage').textContent='';Generator.render();}});
 panel.addEventListener('change',weekdays);
 window.addEventListener('resize',layout);new ResizeObserver(layout).observe(document.getElementById('gridWrap'));}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',install);else install();
})();
