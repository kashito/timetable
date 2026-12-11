<?php
require_once __DIR__.'/lesson_roster.php';
// Timings are read separately from record creation/edit dates. Linked lessons end at their last slot.
function recordLessonTimings($records){
 $rows=policyRows();$byKey=[];foreach($rows as $row)if(empty($row['日区分']))$byKey[canonicalLessonKey(policyKey($row))]=$row;
 $groups=lessonGroups();$out=[];$slots=['①','②','③','④','⑤','⑥','⑦','⑧','⑨','⑩','⑪'];$ends=['14:10','15:00','15:50','16:40','17:30','18:20','19:10','20:00','20:50','21:40','22:30'];
 foreach($records as $key=>$record){
  $group=$groups[$record['groupId']??'']??null;$valid=true;
  if($group){$members=!empty($group['active'])?groupRows($group,$rows):($group['snapshot']??[]);if(count($members)!==count($group['sources']??[]))$valid=false;}
  else $members=isset($byKey[$key])?[$byKey[$key]]:[['日付'=>$record['date']??'','時間番号'=>$record['slot']??'','終了'=>$record['end']??'']];
  $date=str_replace('/','-',trim((string)($members[0]['日付']??$record['date']??'')));$last=null;
  foreach($members as $row){
   $rd=str_replace('/','-',trim((string)($row['日付']??'')));$end=trim((string)($row['終了']??''));
   if($end===''){foreach($slots as $i=>$slot)if(strpos((string)($row['時間番号']??''),$slot)!==false)$end=$ends[$i];}
   $dt=DateTimeImmutable::createFromFormat('!Y-m-d H:i',$rd.' '.$end,new DateTimeZone('Asia/Tokyo'));
   if(!$dt||$dt->format('Y-m-d H:i')!==$rd.' '.$end){$valid=false;continue;}
   if(!$last||$dt>$last)$last=$dt;
  }
  $out[$key]=['date'=>$date,'endAt'=>$valid&&$last?$last->format('c'):null];
 }
 return $out;
}
// A saved attendance/check shell belongs to lesson detail, not the Karte timeline.
function recordKarteContent($record){
 foreach(['memo','homework','dueHomework'] as $field)if(trim((string)($record[$field]??''))!=='')return true;
 foreach($record['replies']??[] as $reply)if(trim((string)($reply['text']??''))!=='')return true;
 return false;
}
function recordKarteArchiveContent($record){
 foreach(['sourceRecords','recordHistory'] as $field)foreach($record[$field]??[] as $old)if(recordKarteContent($old)||recordKarteArchiveContent($old))return true;
 return false;
}
function recordKarteList($records,$raw){
 $rows=policyRows();$attachments=[];
 foreach(readJsonStrict(__DIR__.'/data/student_attachments.json') as $file){
  $key=(string)($file['key']??'');if($key!==''&&strpos($key,'HOMEWORK:')!==0)$attachments[canonicalLessonKey($key)]=true;
 }
 foreach(lessonGroups() as $group){
  if(empty($group['active']))continue;
  $key=$group['key'];$members=groupRows($group,$rows);if(!$members)continue;
  $files=isset($attachments[$key]);$hasRecord=isset($records[$key]);
  foreach($members as $row){
   $memberKey=canonicalLessonKey(policyKey($row));
   $files=$files||isset($attachments[$memberKey]);$hasRecord=$hasRecord||isset($raw[$memberKey]);
   unset($records[$memberKey]);
  }
  if(!$hasRecord&&!$files)continue;
  $record=$records[$key]??commonGroupRecord($group,$raw,$members);
  $summary=groupSummary($group,$members);
  $records[$key]=array_replace($record,[
   '_revision'=>recordRevision($record),'eventKey'=>$key,'groupId'=>$group['id'],'date'=>$summary['date'],
   'slot'=>$summary['slots'],'className'=>$summary['className'],'teacher'=>$summary['teacher'],
   'room'=>$summary['room'],'subject'=>$members[0]['科目']??($record['subject']??''),
  ]);
  if($files)$attachments[$key]=true;
 }
 foreach($records as $key=>&$record){
  $hasArchive=recordKarteArchiveContent($record);$hasFiles=isset($attachments[$key]);
  if(!recordKarteContent($record)&&!$hasArchive&&!$hasFiles){unset($records[$key]);continue;}
  $record['_revision']=$record['_revision']??recordRevision($record);
  $record['_karteHasArchive']=$hasArchive;
  $record['_karteHasFiles']=$hasFiles;
 }unset($record);
 return $records;
}
// Read-only attendance summary for the authenticated record list.
function recordAttendanceContext($records){
 $dir=__DIR__.'/data';$states=readJsonStrict($dir.'/class_state.json');
 $students=readJsonStrict($dir.'/student_master.json',readJsonStrict($dir.'/schedule_data.json')['students']??[]);
 $directory=readJsonStrict($dir.'/directory_state.json');$aliases=$directory['classNameAliases']??[];
 $className=function($name)use($aliases){$seen=[];while(isset($aliases[$name])&&!isset($seen[$name])){$seen[$name]=true;$name=$aliases[$name];}return $name;};
 $within=function($periods,$date){foreach($periods as $p)if((empty($p['from'])||$p['from']<=$date)&&(empty($p['until'])||$date<$p['until']))return true;return false;};
 $byClass=[];foreach($students as $student)if(!empty($student['生徒名']))$byClass[$className($student['クラス']??'')][]=$student;
 $rows=policyRows();$byKey=[];foreach($rows as $row)if(empty($row['日区分']))$byKey[canonicalLessonKey(policyKey($row))]=$row;
 $groups=lessonGroups();$out=[];
 foreach($records as $key=>$record){
  $group=$groups[$record['groupId']??'']??null;
  $members=$group?(!empty($group['active'])?groupRows($group,$rows):($group['snapshot']??[])):[$byKey[$key]??['日付'=>$record['date']??'','時間番号'=>$record['slot']??'','クラス'=>$record['className']??'','担当講師'=>$record['teacher']??'']];
  $items=[];
  foreach($members as $row){
   $memberKey=$group?canonicalLessonKey(policyKey($row)):$key;$state=$states[$memberKey]??[];
   $date=str_replace('/','-',$row['日付']??'');$class=$className($row['クラス']??'');$roster=[];$autoExempt=[];
   foreach($byClass[$class]??[] as $student){
    $name=$student['生徒名'];if(!$within($student['在籍期間']??[['from'=>'','until'=>'']],$date))continue;
    if(!empty($directory['hiddenStudents'][$name]))continue;
    $roster[$name]=true;if($within($student['免除期間']??[],$date))$autoExempt[$name]=true;
   }
   $invited=array_fill_keys(lessonInvitedStudents($state),true);foreach(array_keys($invited) as $name)if(empty($directory['hiddenStudents'][$name]))$roster[$name]=true;
   // Actual saved attendance survives later roster edits or student hiding.
   foreach($state['attendance']??[] as $name=>$status)if($status!==''&&$status!=='---'&&empty($directory['withdrawnStudents'][$name]))$roster[$name]=true;
   $statuses=['出席'=>[],'欠席'=>[],'遅刻'=>[],'早退'=>[],'免除'=>[],'その他'=>[],'不明'=>[],'未定'=>[]];$missing=[];
   foreach(array_keys($roster) as $name){
    $status=$state['attendance'][$name]??'';
    if($status===''||$status==='---')$status=!isset($invited[$name])&&($state['exemptionOverrides'][$name]??isset($autoExempt[$name]))?'免除':'';
    if(isset($statuses[$status]))$statuses[$status][]=$name;else $missing[]=$name;
   }
   foreach($statuses as &$names)sort($names,SORT_STRING);unset($names);sort($missing,SORT_STRING);
   $items[]=['eventKey'=>$memberKey,'date'=>$date,'slot'=>$row['時間番号']??'','teacher'=>$row['担当講師']??'',
    'groupId'=>!empty($group['active'])?$group['id']:'','editable'=>isset($byKey[$memberKey]),'statuses'=>$statuses,'missing'=>$missing,'total'=>count($roster)];
  }
  $out[$key]=$items;
 }
 return $out;
}
