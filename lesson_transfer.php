<?php
// The parked row travels with its existing source key. A tombstone keeps it
// out of every normal schedule reader without creating a second lesson.
function lessonTransferSnapshot($entry){return is_array($entry['_transfer']['row']??null)?$entry['_transfer']['row']:null;}
function lessonTransferMembers($edits,$sources,$id){
 if(!is_string($id)||!preg_match('/^[a-f0-9]{32}$/D',$id))staffFail('振替授業を選び直してください。',400);
 $rows=[];
 foreach($sources as $source){
  $entry=$edits[$source]??[];$row=lessonTransferSnapshot($entry);
  if(!$row||($entry['_transfer']['id']??'')!==$id)staffFail('この振替授業はすでに配置されたか、変更されています。一覧を開き直してください。',409);
  $rows[]=array_replace($row,['_sourceKey'=>$source]);
 }
 return $rows;
}
function lessonTransferTarget($date,$slot,$room){
 require_once __DIR__.'/teacher_shift.php';
 $times=teacherShiftTimes();
 if(!is_string($date)||!preg_match('/^(\d{4})-(\d{2})-(\d{2})$/D',$date,$m)||!checkdate((int)$m[2],(int)$m[3],(int)$m[1])||!is_string($slot)||!isset($times[$slot])||!is_string($room)||strlen($room)>300||preg_match('/[\x00-\x1f\x7f]/u',$room))staffFail('振替先の日付・コマ・教室を確認してください。',400);
 return [$date,$slot,$room==='__OTHER__'?'':$room,$times];
}
function lessonTransferReserve($currentEdits,$remainingEdits,$changes){
 // No other operation may accidentally overwrite a held row or take its
 // record identity (including an older alias). All scheduling writers lock.
 $dir=__DIR__.'/data';$reserved=[];
 foreach($currentEdits as $source=>$entry){
  if(!lessonTransferSnapshot($entry)||($remainingEdits[$source]??null)===$entry)continue;
  if(!in_array($source,$GLOBALS['lessonTransferRestoreSources']??[],true))staffFail('この授業は振替リストにあります。振替リストから配置してください。',409);
 }
 foreach($remainingEdits as $entry)if($row=lessonTransferSnapshot($entry))$reserved[canonicalLessonKey(policyKey($row))]=true;
 if(!$reserved)return;
 if(isset($changes[$dir.'/schedule_data.json']))staffFail('振替リストの授業を配置してから、時間割全体を読み替えてください。',409);
 $base=readJsonStrict($dir.'/schedule_data.json');
 $added=$changes[$dir.'/added_lessons.json']??readJsonStrict($dir.'/added_lessons.json');
 $check=function($row)use($reserved){
  if(empty($row['_deleted'])&&empty($row['日区分'])&&isset($reserved[canonicalLessonKey(policyKey($row))]))staffFail('振替待ちの授業と同じ出欠・カルテに紐づく予定です。振替リストから配置するか、別のコマを選んでください。',409);
 };
 foreach($base['schedule']??[] as $i=>$r){$k='XLSX:'.implode('|',[$i,str_replace('-','/',$r['日付']??''),$r['時間番号']??'',$r['クラス']??'',$r['担当講師']??'']);$check($remainingEdits[$k]??$r);}
 foreach($added as $r)$check($remainingEdits['ADD:'.($r['_追加ID']??'')]??$r);
}
