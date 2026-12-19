<?php
require_once __DIR__.'/lesson_groups.php';
require_once __DIR__.'/lesson_links.php';
require_once __DIR__.'/lesson_transfer.php';
$actor=staffRequire(true);
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

$method=$_SERVER['REQUEST_METHOD'];
$file=__DIR__.'/data/edited_lessons.json';
$edits=readJsonStrict($file);
if($method==='GET'){
 $entries=[];
 foreach($edits as $key=>$entry){
  $row=lessonTransferSnapshot($entry);$t=$entry['_transfer']??null;
  if(!$row||empty($t['anchor']))continue;
  $entries[]=['id'=>$t['id'],'sourceKey'=>$key,'linked'=>!empty($t['group']),'date'=>placementLocation($row)[0],
   'slots'=>$t['slots'],'className'=>$row['クラス']??'','subject'=>$row['科目']??'','teacher'=>$row['担当講師']??'','room'=>$row['教室']??'','parkedAt'=>$t['at']];
 }
 usort($entries,fn($a,$b)=>strcmp($b['parkedAt'],$a['parkedAt']));
 echo json_encode(['ok'=>true,'entries'=>$entries],JSON_UNESCAPED_UNICODE);exit;
}
if($method!=='POST')staffFail('操作を確認してください。',405);
$in=json_decode(file_get_contents('php://input'),true);
$source=$in['sourceKey']??null;
if(($in['action']??'')!=='park'||!is_string($source)||$source==='')staffFail('振替にする授業を選んでください。',400);
if(lessonTransferSnapshot($edits[$source]??[])){
 echo json_encode(['ok'=>true,'alreadyParked'=>true]);exit;
}
$all=policyRows();$row=null;
foreach($all as $r)if(($r['_sourceKey']??'')===$source)$row=$r;
if(!$row||!empty($row['日区分']))staffFail('授業が見つかりません。コマ生成を開き直してください。',404);
$g=groupForSource($source);
$rows=$g?groupRows($g,$all):[$row];
if($g&&count($rows)!==count($g['sources']))staffFail('連結した予定が変わっています。開き直して確認してください。',409);
$requestedDate=str_replace('/','-',(string)($in['sourceDate']??''));
if($requestedDate!==placementLocation($row)[0]||($in['sourceSlot']??null)!==($row['時間番号']??null))staffFail('元の授業日時が変わりました。コマ生成を開き直してください。',409);
$own=array_column($rows,'_sourceKey');$keys=array_map(fn($r)=>canonicalLessonKey(policyKey($r)),$rows);
if(count(array_unique($keys))!==count($keys))staffFail('同じ出欠・カルテに紐づく予定が複数あります。予定を確認してください。',409);
foreach($all as $other)if(!in_array($other['_sourceKey'],$own,true)&&empty($other['日区分'])&&in_array(canonicalLessonKey(policyKey($other)),$keys,true))staffFail('同じ出欠・カルテに紐づく予定が複数あります。予定を確認してください。',409);
$id=bin2hex(random_bytes(16));$slots=implode('',array_column($rows,'時間番号'));$at=date('c');
foreach($rows as $i=>$r){
 guardFixedLesson(policyKey($r),$in);
 $edits[$r['_sourceKey']]=['_deleted'=>true,'_transfer'=>['id'=>$id,'row'=>$r,'group'=>$g['id']??null,'slots'=>$slots,'anchor'=>$i===0,'at'=>$at,'by'=>$actor['name']]];
}
if(!safeDataTransaction([$file=>$edits]))staffFail('振替リストに移せませんでした。元の授業はそのままです。',500);
echo json_encode(['ok'=>true]);
