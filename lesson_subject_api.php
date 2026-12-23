<?php
// Staff-only subject notes. The common lesson record, attendance and student-facing
// homework stay on their original paths and are never rewritten by this endpoint.
require_once __DIR__.'/lesson_groups.php';
require_once __DIR__.'/lesson_subject_classification.php';
$actor=staffRequire();
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store, private');
$method=$_SERVER['REQUEST_METHOD']??'GET';
if($method!=='GET'&&$method!=='POST')staffFail('Method not allowed',405);
$in=$method==='GET'?$_GET:json_decode(file_get_contents('php://input'),true);
if(!is_array($in)||!is_string($in['key']??null)||strlen($in['key'])>1200)staffFail('授業の指定を確認してください。',400);
$dir=__DIR__.'/data';
$file=$dir.'/lesson_records_subjects.php';
$key=trim($in['key']);
$rows=policyRows();
$groups=lessonGroups();
$byKey=[];$bySource=[];
foreach($rows as $r){
 if(!empty($r['日区分']))continue;
 $byKey[policyKey($r)]=$r;$bySource[$r['_sourceKey']]=$r;
}
$aliases=readJsonStrict($dir.'/lesson_key_aliases.json');
function subjectResolveKey($key,$aliases){
 $seen=[];
 while(isset($aliases[$key])&&is_string($aliases[$key])&&!isset($seen[$key])){$seen[$key]=true;$key=$aliases[$key];}
 return $key;
}
$key=subjectResolveKey($key,$aliases);
$row=$byKey[$key]??null;$group=null;$members=[];
foreach($groups as $g){
 if(empty($g['active']))continue;
 if($g['key']!==$key&&(!$row||!in_array($row['_sourceKey'],$g['sources']??[],true)))continue;
 $group=$g;foreach($g['sources']??[] as $source)if(isset($bySource[$source]))$members[]=$bySource[$source];
 $row=$members[0]??null;break;
}
if(!$row)staffFail('授業が見つかりません。時間割から開き直してください。',404);
$context=$group?$group['key']:$row['_sourceKey'];
$scope=hash('sha256',$context);
$date=str_replace('/','-',$row['日付']??'');
$start=groupRowTime($row,'開始');$slot=$group?implode('',array_column($members,'時間番号')):($row['時間番号']??'');
$class=trim($row['クラス']??'');
if($class==='')staffFail('クラスが設定された授業を選んでください。',400);
$directory=readJsonStrict($dir.'/directory_state.json');
$classAliases=$directory['classNameAliases']??[];
$all=readJsonStrict($file);
$lesson=$all[$scope]??[];
$classesEqual=fn($name)=>subjectResolveKey(trim((string)$name),$classAliases)===subjectResolveKey($class,$classAliases);
if($lesson&&!$classesEqual($lesson['className']??'')){
 $scope=hash('sha256',$context."\0".$class);
 $lesson=$all[$scope]??[];
}
$items=$lesson['subjects']??[];
function subjectLabel($value){
 if(!is_string($value))return '';
 $value=trim(str_replace("\xE3\x80\x80",' ',$value));
 return $value!==''&&strlen($value)<=90&&preg_match('/^[^\x00-\x1f\x7f|]{1,30}$/uD',$value)?$value:'';
}
function subjectId($label){return hash('sha256',$label);}
function subjectRevision($item){return $item?hash('sha256',json_encode($item,JSON_UNESCAPED_UNICODE)):'';}
function subjectEntry($item){
 return $item?array_intersect_key($item,array_flip(['label','memo','message','by','updatedAt']))+['revision'=>subjectRevision($item)]:['memo'=>'','message'=>'','revision'=>''];
}
function subjectClassManagement($action,$label,$in,$class,$all,$actor){
 staffRequire(true);
 require_once __DIR__.'/lesson_links.php';
 if($label==='共通'||($in['confirmed']??null)!==true)staffFail('対象のタブを確認してください。',400);
 $name=lessonSubjectClassName($class);$dir=__DIR__.'/data';$file=$dir.'/lesson_records_subjects.php';
 $settingsAll=readJsonStrict(lessonSubjectSettingsFile());$settings=lessonSubjectSettings($name,$settingsAll);
 $karte=lessonSubjectKarteMap();$notes=readJsonStrict($dir.'/shared_notes.php',['notes'=>[]]);
 $homework=readJsonStrict($dir.'/lesson_records_homework_subjects.php');
 $same=fn($entry)=>lessonSubjectClassName($entry['className']??'')===$name;
 $labels=array_merge(array_values($settings['renamed']),array_keys($settings['restored']));
 foreach($all as $lesson)if($same($lesson))foreach($lesson['subjects']??[] as $item)$labels[]=$item['label']??'';
 foreach($karte as $item)if($same($item))$labels[]=$item['subject']??'';
 foreach($notes['notes']??[] as $item)if($same($item))$labels[]=$item['subjectTab']??'';
 foreach($homework as $item)if($same($item))$labels=array_merge($labels,array_values($item['assignments']??[]));
 $changes=[];
 if($action==='restore'){
  if(!isset($settings['archived'][$label]))staffFail('削除済みのタブがありません。',409);
  unset($settings['archived'][$label]);
  $settings['restored'][$label]=true;
 }else{
  if(lessonSubjectHidden($label,$settings)||!in_array($label,$labels,true))staffFail('タブが更新されています。再読み込みしてください。',409);
  if($action==='delete'){
   $settings['archived'][$label]=['by'=>$actor['name'],'at'=>date('c')];
  }else{
   $target=subjectLabel($in['newLabel']??'');
   if($target===''||$target==='共通'||$target===$label)staffFail('新しいタブ名を確認してください。',400);
   if(in_array($target,$labels,true)||lessonSubjectHidden($target,$settings))staffFail('同じ名前のタブが存在します。別の名前を指定してください。',409);
   foreach($all as &$lesson)if($same($lesson)&&isset($lesson['subjects'][subjectId($label)])){
    $item=$lesson['subjects'][subjectId($label)];unset($lesson['subjects'][subjectId($label)]);
    $item['label']=$target;$item['rev']=bin2hex(random_bytes(8));$lesson['subjects'][subjectId($target)]=$item;
   }unset($lesson);
   foreach($karte as &$item)if($same($item)&&($item['subject']??'')===$label)$item['subject']=$target;unset($item);
   if(isset($notes['notes']))foreach($notes['notes'] as &$item)if($same($item)&&($item['subjectTab']??'')===$label)$item['subjectTab']=$target;unset($item);
   foreach($homework as &$item)if($same($item))foreach($item['assignments']??[] as $id=>$value)if($value===$label)$item['assignments'][$id]=$target;unset($item);
   foreach($settings['renamed'] as &$value)if($value===$label)$value=$target;unset($value);
   unset($settings['restored'][$label]);$settings['renamed'][$label]=$target;
   $changes=[$file=>$all,$dir.'/lesson_records_karte_classification.php'=>$karte,$dir.'/shared_notes.php'=>$notes,$dir.'/lesson_records_homework_subjects.php'=>$homework];
  }
 }
 foreach($settingsAll as $id=>$entry)if($same($entry))unset($settingsAll[$id]);
 $settingsAll[hash('sha256',$name)]=['className'=>$name]+$settings;
 $changes[lessonSubjectSettingsFile()]=$settingsAll;
 if(!safeDataTransaction($changes))staffFail('タブの設定を保存できませんでした。',500);
 echo json_encode(['ok'=>true,'archived'=>array_keys($settings['archived'])],JSON_UNESCAPED_UNICODE);exit;
}
$label=subjectLabel($in['subject']??'');
if(isset($in['subject'])&&$label==='')staffFail('科目名を入力してください（30文字程度まで）。',400);
$id=subjectId($label);
$settings=lessonSubjectSettings($class);
if($method==='POST'){
 if($label==='')staffFail('科目名を確認してください。',400);
 $action=$in['action']??'save';$current=$items[$id]??[];
 if(in_array($action,['rename','delete','restore'],true))subjectClassManagement($action,$label,$in,$class,$all,$actor);
 if($label==='共通'||lessonSubjectHidden($label,$settings))staffFail('このタブは変更済みです。詳細を開き直してください。',409);
 if($action==='add'){
  if($current){echo json_encode(['ok'=>true,'entry'=>subjectEntry($current)],JSON_UNESCAPED_UNICODE);exit;}
  $memo='';$message='';
 }elseif($action==='save'||$action==='merge'){
  if(!is_string($in['revision']??null)||!hash_equals(subjectRevision($current),$in['revision']))staffFail('別の画面でこの科目が更新されました。下書きを残したまま最新の内容を確認してください。',409);
  if($action==='merge'){
   $sourceLabel=subjectLabel($in['source']??'');$sourceId=subjectId($sourceLabel);
   if($sourceLabel===''||lessonSubjectHidden($sourceLabel,$settings)||$sourceId===$id||!$current||!isset($items[$sourceId])||($in['confirmed']??null)!==true)staffFail('合併元と合併先のタブを確認してください。',400);
   $source=$items[$sourceId];
   if(!is_string($in['sourceRevision']??null)||!hash_equals(subjectRevision($source),$in['sourceRevision']))staffFail('合併元のタブが更新されました。最新の内容を確認してください。',409);
   $combine=function($left,$right)use($label,$sourceLabel){
    if(trim($right)==='')return $left;
    return (trim($left)===''?'':'【'.$label.'】'."\n".$left."\n\n").'【'.$sourceLabel.'】'."\n".$right;
   };
   $memo=$combine($current['memo'],$source['memo']);$message=$combine($current['message'],$source['message']);
  }else{
   $memo=$in['memo']??null;$message=$in['message']??null;
  }
 }else staffFail('操作を確認してください。',400);
 if(!is_string($memo)||!is_string($message)||strlen($memo)>36000||strlen($message)>18000)staffFail('入力内容が長すぎます。短くしてから保存してください。',400);
 if(!$current&&count($items)>=30)staffFail('この授業ではタブを30件まで作成できます。',409);
 if($current&&$action==='save'&&$current['memo']===$memo&&$current['message']===$message){echo json_encode(['ok'=>true,'entry'=>subjectEntry($current)],JSON_UNESCAPED_UNICODE);exit;}
 $item=['label'=>$label,'memo'=>$memo,'message'=>$message,'by'=>$actor['name'],'updatedAt'=>date('c'),'rev'=>bin2hex(random_bytes(8))];
 if(isset($current['merged']))$item['merged']=$current['merged'];
 if($action==='merge'){
  $item['merged'][]=['source'=>$source,'previous'=>array_intersect_key($current,array_flip(['label','memo','message','by','updatedAt','rev']))];
  unset($items[$sourceId]);
 }
 $items[$id]=$item;
 $all[$scope]=['className'=>$class,'source'=>$row['_sourceKey'],'groupKey'=>$group['key']??'','date'=>$date,'start'=>$start,'slot'=>$slot,'subjects'=>$items];
 if(!safeJsonWriteAtomic($file,$all))staffFail('科目の記録を保存できませんでした。',500);
 echo json_encode(['ok'=>true,'entry'=>subjectEntry($item)],JSON_UNESCAPED_UNICODE);exit;
}
$suggested=[];$history=[];$seenHistory=[];
$addLabel=function($name)use(&$suggested,$settings){if(($name=subjectLabel($name))!==''&&!lessonSubjectHidden($name,$settings))$suggested[subjectId($name)]=$name;};
foreach(preg_split('/[,、，+]/u',(string)($row['科目']??''))?:[] as $name)$addLabel($name);
foreach($all as $recordScope=>$previous){
 if($recordScope===$scope)continue;
 if(!$classesEqual($previous['className']??''))continue;
 $previousRow=$bySource[$previous['source']??'']??null;
 $previousGroup=$previous['groupKey']??'';
 if($previousGroup!=='')foreach($groups as $g){
  if(($g['key']??'')!==$previousGroup||empty($g['active']))continue;
  foreach($g['sources']??[] as $source)if(isset($bySource[$source])){$previousRow=$bySource[$source];break;}
  break;
 }
 if(!$classesEqual($previousRow['クラス']??$previous['className']??''))continue;
 $prevDate=$previousRow?str_replace('/','-',$previousRow['日付']??''):($previous['date']??'');
 $prevStart=$previousRow?groupRowTime($previousRow,'開始'):($previous['start']??'');
 // Include the same start for records from before a link/unlink. Never merge
 // those records into current fields or treat a future lesson as past history.
 if($prevDate.' '.$prevStart>$date.' '.$start)continue;
 foreach($previous['subjects']??[] as $saved)$addLabel($saved['label']??'');
 $saved=$previous['subjects'][$id]??null;
 if($label!==''&&$saved&&(trim($saved['memo'])!==''||trim($saved['message'])!=='')){
  $history[]=['date'=>$prevDate,'slot'=>$previous['slot']??'','start'=>$prevStart,'by'=>$saved['by']??'','memo'=>$saved['memo'],'message'=>$saved['message'],'previousStructure'=>$prevDate===$date&&$prevStart===$start];
 }
}
// Read prior common Karte only when it already had this one explicit subject.
// Ambiguous/multi-subject common notes are not guessed or assigned to a tab.
if($label!==''){
 $oldRecords=groupRecordList(currentLessonEntries(readJsonStrict($dir.'/lesson_records.json')));$karteMap=lessonSubjectKarteMap();
 foreach($oldRecords as $recordKey=>$record){
  if(!is_array($record)||trim((string)($record['memo']??''))===''||in_array(trim($record['memo']),['未定','入力不要'],true))continue;
  $name=$record['className']??'';$oldDate=str_replace('/','-',$record['date']??'');
  if(!$classesEqual($name)||$oldDate===''||$oldDate>=$date)continue;
  $classified=lessonSubjectKarteLabel((string)$recordKey,$record,$karteMap);
  $names=$classified!==''?[$classified]:preg_split('/[,、，+]/u',trim((string)($record['subject']??'')));
  $names=array_map(fn($name)=>$settings['renamed'][$name]??$name,$names);
  if($names!==[$label])continue;
  $stamp=$oldDate.'|'.($record['slot']??'').'|'.hash('sha256',$record['memo']);
  if(isset($seenHistory[$stamp]))continue;$seenHistory[$stamp]=true;
  $history[]=['date'=>$oldDate,'slot'=>$record['slot']??'','start'=>'','by'=>$record['editedBy']??$record['author']??'','memo'=>$record['memo'],'message'=>'','legacy'=>true];
 }
}
usort($history,fn($a,$b)=>strcmp($b['date'].' '.$b['start'],$a['date'].' '.$a['start']));
foreach($items as $item)$addLabel($item['label']??'');
$classification=lessonSubjectClassificationContext($key);
foreach($classification['subjects'] as $name)$addLabel($name);
echo json_encode(['ok'=>true,'subjects'=>$classification['subjects'],
 'archived'=>array_keys($settings['archived']),'unavailable'=>array_values(array_unique(array_merge(array_keys($settings['archived']),array_keys($settings['renamed'])))),
 'suggestions'=>array_values(array_slice($suggested,0,45)), 'entry'=>subjectEntry($items[$id]??[]),
 'history'=>array_slice($history,0,10)],JSON_UNESCAPED_UNICODE|JSON_INVALID_UTF8_SUBSTITUTE);
