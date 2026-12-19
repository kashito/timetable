(()=>{
'use strict';
// Match the explicit timezone written by the server. Never use the device's
// locale or the time the page was opened as a substitute for saved evidence.
const format=new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
function date(value){
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(value))return null;
 const d=new Date(value);return Number.isNaN(d.getTime())?null:d;
}
function markup(value){
 const d=date(value);
 return d?'<small class="shift-updated-at">最終更新：<time datetime="'+d.toISOString()+'" title="日本時間">'+format.format(d)+'</time></small>'
  :'<small class="shift-updated-at">更新時刻の記録なし</small>';
}
window.ShiftUpdatedAt={date,markup};
})();
