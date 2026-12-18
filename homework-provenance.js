(()=>{
'use strict';
const day=value=>/^\d{4}-\d{2}-\d{2}$/.test(value||'')?value.replaceAll('-','/'):'';
window.HomeworkProvenance={
 labels(sources){
  if(!Array.isArray(sources))return [];
  return [...new Set(sources.map(source=>{
   const teachers=Array.isArray(source.teachers)?source.teachers.filter(Boolean).join('・'):'';
   const assigned=day(source.assignedOn),lesson=day(source.lessonOn);
   if(assigned)return '出題：'+[assigned,teachers].filter(Boolean).join('　');
   return [teachers?'出題：'+teachers:'',lesson?'出題元の授業：'+lesson:''].filter(Boolean).join('　');
  }).filter(Boolean))];
 }
};
})();
