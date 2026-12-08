(()=>{
const selector='.attSel,.generator-att-select,[data-group-attendance]';
const timed=status=>status==='遅刻'||status==='早退';
const minutesInput=select=>select.parentElement.querySelector('[data-att-minutes]');
const value=select=>timed(select.value)?minutesInput(select)?.value||'':'';
const descriptive=(status,minutes)=>status+(timed(status)&&minutes?('（'+minutes+'分）'):'');
function markup(status,minutes){
 const visible=timed(status),valid=visible&&Number.isInteger(minutes)&&minutes>=1&&minutes<=1440;
 return '<label class="att-minutes"'+(visible?'':' hidden')+'><span>'+(visible?status:'遅刻・早退')+'</span> <input type="number" inputmode="numeric" min="1" max="1440" step="1" data-att-minutes data-att-kind="'+(visible?status:'')+'" value="'+(valid?minutes:'')+'"> 分</label>';
}
function sync(select,minutes){
 const input=minutesInput(select);if(!input)return;
 const kind=timed(select.value)?select.value:'';
 if(minutes!==undefined||input.dataset.attKind!==kind)input.value=kind&&Number.isInteger(minutes)?minutes:'';
 input.dataset.attKind=kind;
 input.parentElement.hidden=!kind;
 input.parentElement.querySelector('span').textContent=kind||'遅刻・早退';
 input.setAttribute('aria-label',(select.dataset.name||select.dataset.groupAttendance||'')+'の'+(kind||'遅刻・早退')+'分数');
}
function read(select){
 if(!timed(select.value))return null;
 const input=minutesInput(select);if(!input)return null;
 const v=input.valueAsNumber;
 if(input.validity.badInput||(input.value!==''&&(!Number.isInteger(v)||v<1||v>1440)))throw Error('遅刻・早退は1〜1440分の整数で入力してください（不明なら空欄）。');
 return input.value===''?null:v;
}
function collect(controls,attendance){
 const out=Object.create(null);
 for(const select of controls){
  const name=select.dataset.name;
  if(timed(attendance[name])&&minutesInput(select))out[name]=read(select);
 }
 return out;
}
document.addEventListener('input',e=>{if(e.target.matches(selector))sync(e.target);},true);
document.addEventListener('change',e=>{if(e.target.matches(selector))sync(e.target);},true);
window.AttendanceMinutes={timed,markup,sync,read,value,collect,descriptive};
})();
