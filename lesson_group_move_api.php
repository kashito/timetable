<?php
require_once __DIR__.'/lesson_groups.php';require_once __DIR__.'/lesson_links.php';
$actor=staffRequire(true);header('Content-Type: application/json; charset=utf-8');header('Cache-Control: no-store');
$method=$_SERVER['REQUEST_METHOD'];if(!in_array($method,['GET','POST'],true))staffFail('操作を確認してください。',405);
$in=$method==='GET'?$_GET:json_decode(file_get_contents('php://input'),true);if(!is_array($in))staffFail('入力形式を確認してください。',400);
$source=$in['sourceKey']??'';$date=$in['date']??'';$slot=$in['slot']??'';$room=$in['room']??'';
if(!is_string($source)||!is_string($date)||!is_string($slot)||!is_string($room)||strlen($room)>300||preg_match('/[\x00-\x1f\x7f]/u',$room))staffFail('移動先を確認してください。',400);
if($room==='__OTHER__')$room='';
$slots=['①','②','③','④','⑤','⑥','⑦','⑧','⑨','⑩','⑪'];$starts=['13:30','14:20','15:10','16:00','16:50','17:40','18:30','19:20','20:10','21:00','21:50'];$ends=['14:10','15:00','15:50','16:40','17:30','18:20','19:10','20:00','20:50','21:40','22:30'];
if(!preg_match('/^\d{4}-\d{2}-\d{2}$/D',$date)||!checkdate((int)substr($date,5,2),(int)substr($date,8,2),(int)substr($date,0,4))||!in_array($slot,$slots,true))staffFail('移動先の日付・コマを確認してください。',400);
$dir=__DIR__.'/data';$groups=lessonGroups();$g=groupForSource($source);if(!$g)staffFail('連結が変更・解除されました。再読み込みしてください。',409);
$hasPayrollCategory=array_key_exists('payrollCategory',$in);$payrollCategory=$hasPayrollCategory?$in['payrollCategory']:null;
if($hasPayrollCategory&&(!is_string($payrollCategory)||!in_array($payrollCategory,['','演習','小学生','中学生','高校生','その他'],true)))staffFail('給与区分を選び直してください。',400);
$metadataFields=['className'=>'クラス','lessonType'=>'種別','subject'=>'科目'];$metadata=[];$boundaryTimes=[];
foreach($metadataFields as $field=>$label)if(array_key_exists($field,$in)){
 $value=$in[$field];if(!is_string($value)||strlen($value)>300||preg_match('/[\x00-\x1f\x7f|]/u',$value)||($field!=='subject'&&trim($value)===''))staffFail($label.'を確認してください。',400);
 $metadata[$label]=trim($value);
}
foreach(['startTime','endTime'] as $field)if(array_key_exists($field,$in)){
 $value=$in[$field];if(!is_string($value)||!preg_match('/^(?:[01]\d|2[0-3]):[0-5]\d$/D',$value))staffFail('開始・終了時刻を確認してください。',400);
 $boundaryTimes[$field]=$value;
}
$transferId=$in['transferId']??null;$restoring=$transferId!==null;if($restoring)require_once __DIR__.'/lesson_transfer.php';
$requestId=$in['requestId']??'';$hashFields=[$actor['id'],$source,$date,$slot,$room,$in['version']??''];if(array_key_exists('teacher',$in))$hashFields[]=['teacher'=>$in['teacher']];if($restoring)$hashFields[]=$transferId;if($hasPayrollCategory)$hashFields[]=['payrollCategory'=>$payrollCategory];if($metadata)$hashFields[]=$metadata;if($boundaryTimes)$hashFields[]=$boundaryTimes;$requestHash=hash('sha256',json_encode($hashFields,JSON_UNESCAPED_UNICODE));
if($method==='POST'){
 if(!is_string($requestId)||!preg_match('/^[a-zA-Z0-9-]{16,80}$/D',$requestId))staffFail('移動操作をやり直してください。',400);
 if(($g['lastMove']['requestId']??'')===$requestId){if(!hash_equals($g['lastMove']['hash'],$requestHash))staffFail('保存済みの操作です。再読み込みしてください。',409);echo json_encode(['ok'=>true,'group'=>groupSummary($g),'replayed'=>true],JSON_UNESCAPED_UNICODE);exit;}
}
$all=policyRows();$members=$restoring?lessonTransferMembers(readJsonStrict($dir.'/edited_lessons.json'),$g['sources'],$transferId):groupRows($g,$all);$anchor=null;$keys=[];
foreach($members as $r){if($r['_sourceKey']===$source)$anchor=$r;$keys[]=canonicalLessonKey(policyKey($r));}
if(!$anchor||count($members)<2||count($members)!==count($g['sources'])||count(array_unique($keys))!==count($keys))staffFail('連結したコマの対応を確認できません。管理者が元の予定を確認してください。',409);
$teacher=array_key_exists('teacher',$in)?$in['teacher']:($anchor['担当講師']??'');
if(!is_string($teacher)||strlen($teacher)>300||preg_match('/[\x00-\x1f\x7f|]/u',$teacher))staffFail('担当講師を確認してください。',400);$teacher=trim($teacher);
$teachers=[];if($restoring&&!empty($anchor['担当講師']))$teachers[$anchor['担当講師']]=true;foreach($all as $r)if(!empty($r['担当講師']))$teachers[$r['担当講師']]=true;
foreach(readJsonStrict($dir.'/staff_accounts.php') as $a)if(!empty($a['active'])&&!empty($a['name']))$teachers[$a['name']]=true;
if($teacher!==''&&!isset($teachers[$teacher]))staffFail('登録済みの担当講師を選択してください。',400);
$fromIndex=array_search($anchor['時間番号'],$slots,true);if($fromIndex===false)staffFail('移動元の時間番号を確認してください。',409);$delta=array_search($slot,$slots,true)-$fromIndex;
$minute=function($v){if(!preg_match('/^(\d{2}):(\d{2})$/D',$v,$m)||(int)$m[1]>23||(int)$m[2]>59)staffFail('授業の開始・終了時刻を確認してください。',409);return (int)$m[1]*60+(int)$m[2];};
$moved=[];$nextKeys=[];$originalIntervals=[];foreach($members as $index=>$r){
 $i=array_search($r['時間番号'],$slots,true);if($i===false||!empty($r['日区分'])||!lgCompatible($members[0],$r))staffFail('連結した授業の内容が変わりました。再読み込みしてください。',409);
 $next=$i+$delta;if($next<0||$next>=count($slots))staffFail('連結した全コマが収まる時間を選んでください。①～⑪の範囲外には移動できません。',400);
 $offset=$minute($starts[$next])-$minute($starts[$i]);$start=$minute(trim($r['開始']??'')?:$starts[$i])+$offset;$end=$minute(trim($r['終了']??'')?:$ends[$i])+$offset;
 $originalIntervals[]=[$start,$end];
 $r=array_replace($r,['日付'=>$date,'時間番号'=>$slots[$next],'担当講師'=>$teacher,'教室'=>$room]);
 if($hasPayrollCategory)$r['給与区分']=$payrollCategory;
 $r=array_replace($r,$metadata);
 $moved[]=$r;
}
// Explicit time fields describe the whole linked lesson. Keep existing inner
// boundaries whenever possible; if they cannot fit, repartition the requested
// range instead of rejecting a valid same-day interval. Member IDs, slot numbers,
// records and the meal-break setting are not changed by this normalization.
$intervals=$originalIntervals;$n=count($intervals);
if($boundaryTimes){
 if(isset($boundaryTimes['startTime']))$intervals[0][0]=$minute($boundaryTimes['startTime']);
 if(isset($boundaryTimes['endTime']))$intervals[$n-1][1]=$minute($boundaryTimes['endTime']);
 $first=$intervals[0][0];$last=$intervals[$n-1][1];$span=$last-$first;
 if($first<0||$last>=1440||$span<$n)staffFail('連結全体の開始・終了を確認してください。終了は開始より後、各コマに1分以上必要です。',400);
 $needsReflow=false;$prev=null;
 foreach($intervals as [$a,$b]){if($a<0||$b>=1440||$a>=$b||($prev!==null&&$prev>$a))$needsReflow=true;$prev=$b;}
 if($needsReflow){
  $durations=[];$gaps=[];foreach($originalIntervals as $i=>[$a,$b]){$durations[]=max(1,$b-$a);if($i<$n-1)$gaps[]=max(0,$originalIntervals[$i+1][0]-$b);}
  // Preserve existing breaks if they fit; shorten them only when the range
  // is too short. Distribute remaining teaching minutes by original lengths.
  $gapSum=array_sum($gaps);$gapBudget=min($gapSum,$span-$n);$extra=$span-$gapBudget-$n;$weight=array_sum($durations);
  $cursor=$first;$gapPrefix=0;$durationPrefix=0;$intervals=[];
  foreach($durations as $i=>$duration){
   $nextPrefix=$durationPrefix+$duration;
   $length=1+intdiv($extra*$nextPrefix,$weight)-intdiv($extra*$durationPrefix,$weight);
   $intervals[]=[$cursor,$cursor+$length];$cursor+=$length;$durationPrefix=$nextPrefix;
   if($i<$n-1&&$gapSum>0){$nextGap=$gapPrefix+$gaps[$i];$cursor+=intdiv($gapBudget*$nextGap,$gapSum)-intdiv($gapBudget*$gapPrefix,$gapSum);$gapPrefix=$nextGap;}
  }
 }
}
$previousEnd=null;
foreach($intervals as $i=>[$start,$end]){
 if($start<0||$end>=1440||$end<=$start)staffFail('移動後の授業時刻が同じ日に収まりません。',400);
 if(($delta!==0||$boundaryTimes)&&$previousEnd!==null&&$previousEnd>$start)staffFail('連結内のコマの時刻が重なっています。開始・終了を確認してください。',400);
 $moved[$i]['開始']=sprintf('%02d:%02d',intdiv($start,60),$start%60);$moved[$i]['終了']=sprintf('%02d:%02d',intdiv($end,60),$end%60);
 $nextKeys[]=policyKey($moved[$i]);$previousEnd=$end;
}
$version=hash('sha256',json_encode([$g,$members],JSON_UNESCAPED_UNICODE));
if($method==='GET'){
 $options=[];foreach($metadataFields as $field=>$label)$options[$field]=array_values(array_unique(array_filter(array_column($all,$label),fn($value)=>is_string($value)&&trim($value)!=='')));
 // Match the single-lesson picker: include classes from the learner master even before their first scheduled lesson.
 $base=readJsonStrict($dir.'/schedule_data.json');
 $studentRows=readJsonStrict($dir.'/student_master.json',$base['students']??[]);
 $visibility=readJsonStrict($dir.'/lesson_visibility.json');
 $hidden=$visibility['hidden']??$visibility;
 $classes=array_map('trim',array_filter(array_merge($options['className'],array_column($studentRows,'クラス')),'is_string'));
 $options['className']=array_values(array_unique(array_filter($classes,fn($name)=>$name!==''&&!in_array($name,$hidden,true))));
 echo json_encode(['ok'=>true,'version'=>$version,'group'=>groupSummary($g,$members),'rows'=>$moved,'teachers'=>array_keys($teachers),'options'=>$options],JSON_UNESCAPED_UNICODE);exit;
}
if(!is_string($in['version']??null)||!hash_equals($version,$in['version']))staffFail('連結した予定が変更されました。画面を開き直して確認してください。',409);
// Category-only edits keep all schedule fields and teaching records byte-for-byte.
$scheduleChanged=$restoring||$delta!==0||$date!==str_replace('/','-',$anchor['日付']??'')||$teacher!==trim((string)($anchor['担当講師']??''))||$room!==(string)($anchor['教室']??'');
 foreach($metadata as $label=>$value)if($value!==trim((string)($anchor[$label]??'')))$scheduleChanged=true;
 if($boundaryTimes)$scheduleChanged=true;
if(!$scheduleChanged){
 if(!$hasPayrollCategory){echo json_encode(['ok'=>true,'group'=>groupSummary($g,$members),'unchanged'=>true],JSON_UNESCAPED_UNICODE);exit;}
 foreach($keys as $key)guardFixedLesson($key,$in);
 $edits=readJsonStrict($dir.'/edited_lessons.json');$updated=[];foreach($members as $old){$r=$old;$r['給与区分']=$payrollCategory;$edits[$r['_sourceKey']]=$r;$updated[]=$r;}
 $g['moveHistory'][]=['at'=>date('c'),'by'=>$actor['name'],'kind'=>'payrollCategory','from'=>$members,'to'=>$updated];$g['lastMove']=['requestId'=>$requestId,'hash'=>$requestHash];$groups[$g['id']]=$g;
 if(!safeDataTransaction([$dir.'/edited_lessons.json'=>$edits,$dir.'/lesson_groups.json'=>$groups],$saveFailure))staffFail('給与区分を保存できませんでした。'.safeDataTransactionFailureMessage($saveFailure),500);
 echo json_encode(['ok'=>true,'group'=>groupSummary($g,$updated)],JSON_UNESCAPED_UNICODE);exit;
}
$names=['lesson_records.json','class_state.json','room_overrides.json','lesson_fixed.json'];$maps=[];foreach($names as $n)$maps[$n]=readJsonStrict($dir.'/'.$n);
$aliases=readJsonStrict($dir.'/lesson_key_aliases.json');$files=readJsonStrict($dir.'/student_attachments.json');$resolve=function($key)use(&$aliases){$seen=[];while(isset($aliases[$key])&&!isset($seen[$key])){$seen[$key]=true;$key=$aliases[$key];}return $key;};
$mapping=array_combine($keys,$nextKeys);$ownSources=array_flip($g['sources']);
if($restoring){
 foreach($moved as $r)guardRoomSharing($r,$r['_sourceKey'],$in,$g['sources']);
 $replacement=[];$replacementKeys=[];
}else [$replacement,$replacementKeys]=placementBlockers($moved,$all,$g['sources'],$in,'group-move',true,$delta!==0||$date!==placementLocation($anchor)[0]||$room!==placementLocation($anchor)[1]||!empty($boundaryTimes));
$foreign=array_filter($all,fn($r)=>!isset($ownSources[$r['_sourceKey']])&&!isset($replacement[$r['_sourceKey']])&&empty($r['日区分']));
$archiveKeys=[];$historical=[];$log=null;$archived=false;
foreach($nextKeys as $next){
 $canonical=$resolve($next);
 foreach($foreign as $other)if(policyKey($other)===$next||(($canonical===$next||isset($mapping[$canonical]))&&$resolve(policyKey($other))===$canonical))staffFail('移動先の記録が別の授業とつながっています。授業の履歴を確認してください。',409);
 if(isset($mapping[$canonical]))continue;
 if(array_key_exists($next,$aliases)){
  if($restoring)staffFail('移動先の記録が別の日時に移動した授業とつながっています。元の授業の履歴を確認してください。',409);
  if($log===null)$log=readJsonStrict($dir.'/lesson_move_archive.json');
  detachFormerMoveKey($next,$aliases,$files,$log,$actor['name']);$archived=true;
 }
 $archiveKeys[]=$next;
 if(isset($replacementKeys[$next]))continue;
 $state=$maps['class_state.json'][$next]??[];
 $otherState=array_diff_key($state,array_flip(['updatedAt','updatedBy','ready','attendance','publicNote','invitedStudents']));
 $meaningful=!empty($maps['lesson_records.json'][$next])||!empty($maps['room_overrides.json'][$next])||!empty($maps['lesson_fixed.json'][$next]['fixed'])||!empty($state['ready'])||!empty($state['attendance'])||trim((string)($state['publicNote']??''))!==''||!empty($state['invitedStudents'])||!empty($otherState);
 foreach($files as $f)if($resolve($f['key']??'')===$next){$meaningful=true;break;}
 if($meaningful)$historical[]=$moved[array_search($next,$nextKeys,true)]['時間番号'];
}
if($historical&&empty($in['archiveDestination']))policyConflict('recordConflict','移動先の '.implode('・',$historical).' に以前の記録が残っています。記録を別に保管して移動しますか？');
foreach($archiveKeys as $key){if($log===null)$log=readJsonStrict($dir.'/lesson_move_archive.json');if(placementArchiveKey($key,$maps,$files,$aliases,$log,$actor['name']))$archived=true;}
if(!$restoring&&empty($in['overrideFixed']))foreach($keys as $key)if(!empty($maps['lesson_fixed.json'][$key]['fixed']))policyConflict('fixedConflict','連結した授業に「確定」済みのコマがあります。全'.count($members).'コマを連結したまま移動しますか？');
if(empty($in['overrideNg']))foreach(readJsonStrict($dir.'/teacher_ng.json') as $ng)foreach($moved as $r)if(($ng['teacher']??'')===$r['担当講師']&&str_replace('/','-',$ng['date']??'')===$date&&(!empty($ng['allDay'])||in_array($r['時間番号'],$ng['slots']??[],true)))policyConflict('ngConflict',$r['担当講師'].'先生は '.$date.' '.$r['時間番号'].' がNG登録されています。連結全体を移動しますか？');
$changes=[];if($archived)$changes[$dir.'/lesson_move_archive.json']=$log;
$edits=placementMarkRemoved(readJsonStrict($dir.'/edited_lessons.json'),$replacement);foreach($moved as $r)$edits[$r['_sourceKey']]=$r;$changes[$dir.'/edited_lessons.json']=$edits;
// Build all destinations from the original maps before replacing overlapping
// member keys. Keep same-key entries in place so room-only moves do not reorder
// otherwise unchanged attendance, fixed flags or other records.
foreach($maps as $name=>$before){$after=$before;foreach($keys as $i=>$key)if($key!==$nextKeys[$i])unset($after[$key]);foreach($members as $i=>$old){$key=$keys[$i];$next=$nextKeys[$i];if(!isset($before[$key]))continue;$value=$before[$key];$r=$moved[$i];if($name==='room_overrides.json')$value['room']=$room;if($name==='lesson_records.json')$value=array_replace($value,['eventKey'=>$next,'date'=>$date,'slot'=>$r['時間番号'],'className'=>$r['クラス'],'teacher'=>$r['担当講師'],'room'=>$room,'subject'=>$r['科目']??'']);$after[$next]=$value;}$changes[$dir.'/'.$name]=$after;}
$common=$changes[$dir.'/lesson_records.json'][$g['key']]??null;if($common)$changes[$dir.'/lesson_records.json'][$g['key']]=array_replace($common,['date'=>$date,'slot'=>implode('',array_column($moved,'時間番号')),'room'=>$room,'teacher'=>$teacher,'className'=>$moved[0]['クラス'],'subject'=>$moved[0]['科目']??'']);
foreach($files as &$f){$old=$resolve($f['key']??'');if(isset($mapping[$old])&&$old!==$mapping[$old])$f['key']=$mapping[$old];}unset($f);$changes[$dir.'/student_attachments.json']=$files;
foreach($aliases as $a=>$v){$old=$resolve($a);if(isset($mapping[$old])&&$old!==$mapping[$old])$aliases[$a]=$mapping[$old];}foreach($mapping as $old=>$next)if($old!==$next)$aliases[$old]=$next;foreach($nextKeys as $next)unset($aliases[$next]);$changes[$dir.'/lesson_key_aliases.json']=$aliases;
$g['moveHistory'][]=['at'=>date('c'),'by'=>$actor['name'],'from'=>$members,'to'=>$moved];$g['lastMove']=['requestId'=>$requestId,'hash'=>$requestHash];$groups[$g['id']]=$g;$changes[$dir.'/lesson_groups.json']=$groups;
// A room change does not change occurrence keys. Do not make its success
// depend on backing up or rewriting files whose decoded values are identical.
// Strict comparison retains type and ordering changes that really need saving.
foreach($changes as $file=>$value)if($value===readJsonStrict($file))unset($changes[$file]);
if($restoring)$GLOBALS['lessonTransferRestoreSources']=$g['sources'];
if(!safeDataTransaction($changes,$saveFailure))staffFail('連結した授業を保存できませんでした。'.safeDataTransactionFailureMessage($saveFailure),500);
echo json_encode(['ok'=>true,'group'=>groupSummary($g,$moved)],JSON_UNESCAPED_UNICODE);
