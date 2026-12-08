<?php
// Keep existing attendance strings intact for older clients, reports and exemptions.
function attendanceTimed($status){return in_array($status,['遅刻','早退'],true);}
function attendanceMinutesInput($in,$attendance){
 if(!array_key_exists('attendanceMinutes',$in))return [];
 $updates=$in['attendanceMinutes'];
 if(!is_array($updates)||!is_array($attendance))staffFail('遅刻・早退の分数を確認してください。',400);
 foreach($updates as $name=>$minutes){
  if(!attendanceTimed($attendance[$name]??null)||($minutes!==null&&(!is_int($minutes)||$minutes<1||$minutes>1440)))staffFail('遅刻・早退は1〜1440分の整数で入力してください。',400);
 }
 return $updates;
}
function attendanceMinutesMerge(&$state,$before,$after,$updates){
 $minutes=$state['attendanceMinutes']??[];
 foreach($minutes as $name=>$value){
  if(!attendanceTimed($after[$name]??null)||($after[$name]??null)!==($before[$name]??null))unset($minutes[$name]);
 }
 foreach($updates as $name=>$value){if($value===null)unset($minutes[$name]);else $minutes[$name]=$value;}
 if($minutes)$state['attendanceMinutes']=$minutes;else unset($state['attendanceMinutes']);
}
