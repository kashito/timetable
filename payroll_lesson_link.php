<?php
require_once __DIR__.'/lesson_groups.php';
function payrollLinkDate($value){if(!preg_match('~(\d{4})/(\d{1,2})/(\d{1,2})~',str_replace('-','/',(string)$value),$m))return '';return sprintf('%04d-%02d-%02d',(int)$m[1],(int)$m[2],(int)$m[3]);}
function payrollOtherLesson($row){$source=trim((string)($row['_sourceKey']??''));$subjects=array_values(array_filter(array_map('trim',preg_split('/[,、，]/u',(string)($row['科目']??'')))));$date=payrollLinkDate($row['日付']??'');$key=implode('|',[$date,trim((string)($row['時間番号']??'')),trim((string)($row['クラス']??'')),trim((string)($row['担当講師']??'')),trim((string)($row['種別']??'')),implode('+',$subjects)]);return ['sourceKey'=>$source,'date'=>$date,'slot'=>trim((string)($row['時間番号']??'')),'extensionSlots'=>$row['_payrollExtensionSlots']??[],'start'=>groupRowTime($row,'開始'),'end'=>groupRowTime($row,'終了'),'className'=>trim((string)($row['クラス']??'')),'teacher'=>trim((string)($row['担当講師']??'')),'room'=>trim((string)($row['教室']??'')),'key'=>$key,'url'=>$source!==''?'payroll.php?lessonSource='.rawurlencode($source):null];}
function payrollSourceLocation($source){if(!is_string($source)||$source===''||strlen($source)>4000)return null;foreach(policyRows() as $row){if(($row['_sourceKey']??'')!==$source||trim((string)($row['日区分']??''))!=='')continue;$lesson=payrollOtherLesson($row);if($lesson['date']==='')return null;return 'schedule_generator.php?'.http_build_query(['linkedDate'=>$lesson['date'],'openSource'=>$source],'','&',PHP_QUERY_RFC3986);}return null;}

// Count additional complete timetable periods covered by saved actual times.
// Keep one count per registered row (including short lessons) and never add an
// implied period already registered or already implied for that teacher/day.
function payrollPeriodMinutes($value){
 if(!preg_match('/^(\d{1,2}):([0-5]\d)$/D',trim((string)$value),$m)||(int)$m[1]>23)return null;
 return (int)$m[1]*60+(int)$m[2];
}
function payrollWithExtendedPeriods($rows){
 $periods=[];
 foreach(['①','②','③','④','⑤','⑥','⑦','⑧','⑨','⑩','⑪'] as $slot){
  $schedule=['時間番号'=>$slot];
  $periods[$slot]=[payrollPeriodMinutes(groupRowTime($schedule,'開始')),payrollPeriodMinutes(groupRowTime($schedule,'終了'))];
 }
 $claimed=[];$eligible=[];
 foreach($rows as $i=>&$row){
  $row['_payrollExtensionSlots']=[];
  if(trim((string)($row['日区分']??''))!=='')continue;
  $date=payrollLinkDate($row['日付']??'');$teacher=trim((string)($row['担当講師']??''));
  $slot=trim((string)($row['時間番号']??''));
  if($date===''||$teacher==='')continue;
  $key=$date.'|'.$teacher;
  $claimed[$key][$slot]=true;
  if(isset($periods[$slot]))$eligible[$i]=$key;
 }
 unset($row);
 // Deterministic when two overlapping extensions cover the same empty period.
 uksort($eligible,function($a,$b)use($rows,$periods){
  $x=$rows[$a];$y=$rows[$b];
  return $periods[trim((string)$x['時間番号'])][0]<=>$periods[trim((string)$y['時間番号'])][0]
   ?:strcmp((string)($x['_sourceKey']??''),(string)($y['_sourceKey']??''))?:$a<=>$b;
 });
 foreach($eligible as $i=>$key){
  $start=payrollPeriodMinutes(groupRowTime($rows[$i],'開始'));
  $end=payrollPeriodMinutes(groupRowTime($rows[$i],'終了'));
  if($start===null||$end===null||$start>=$end)continue;
  foreach($periods as $slot=>[$a,$b]){
   if($start>$a||$end<$b||isset($claimed[$key][$slot]))continue;
   $claimed[$key][$slot]=true;
   $rows[$i]['_payrollExtensionSlots'][]=$slot;
  }
 }
 return $rows;
}
function payrollRowCount($row){return 1+count($row['_payrollExtensionSlots']??[]);}
