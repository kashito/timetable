<?php
require_once __DIR__.'/staff_security.php';
function policyKey($r){$subs=array_values(array_filter(array_map('trim',preg_split('/[,、，]/u',(string)($r['科目']??'')))));return implode('|',[str_replace('/','-',trim((string)($r['日付']??''))),trim((string)($r['時間番号']??'')),trim((string)($r['クラス']??'')),trim((string)($r['担当講師']??'')),trim((string)($r['種別']??'')),implode('+',$subs)]);}
function policyRows(){
 $dir=__DIR__.'/data';$base=readJsonStrict($dir.'/schedule_data.json');$edits=readJsonStrict($dir.'/edited_lessons.json');$out=[];
 foreach($base['schedule']??[] as $i=>$r){$k='XLSX:'.implode('|',[$i,str_replace('-','/',$r['日付']??''),$r['時間番号']??'',$r['クラス']??'',$r['担当講師']??'']);$r=$edits[$k]??$r;if(empty($r['_deleted'])){$r['_sourceKey']=$k;$out[]=$r;}}
 foreach(readJsonStrict($dir.'/added_lessons.json') as $r){$k='ADD:'.($r['_追加ID']??'');$r=$edits[$k]??$r;if(empty($r['_deleted'])){$r['_sourceKey']=$k;$out[]=$r;}}
 $rooms=readJsonStrict($dir.'/room_overrides.json');foreach($out as &$r){$key=canonicalLessonKey(policyKey($r));if(isset($rooms[$key]['room']))$r['教室']=$rooms[$key]['room'];}unset($r);foreach($out as &$r){unset($r['_saveRequest'],$r['_saveIntent']);}unset($r);return $out;
}
function policyConflict($flag,$message){http_response_code(409);header('Content-Type: application/json; charset=utf-8');echo json_encode(['ok'=>false,$flag=>true,'error'=>$message],JSON_UNESCAPED_UNICODE);exit;}
function guardFixedLesson($key,$in){$all=readJsonStrict(__DIR__.'/data/lesson_fixed.json');$key=canonicalLessonKey($key);if(!empty($all[$key]['fixed'])&&empty($in['overrideFixed']))policyConflict('fixedConflict','この授業は「予定を固定」済みで、生徒にも固定として表示されています。それでも変更しますか？');}
function scheduleFieldsChanged($a,$b){foreach(['日付','時間番号','クラス','種別','担当講師','教室','開始','終了','科目'] as $f){$x=trim((string)($a[$f]??''));$y=trim((string)($b[$f]??''));if($f==='日付'){$x=str_replace('/','-',$x);$y=str_replace('/','-',$y);}if($x!==$y)return true;}return false;}
function guardRoomSharing($row,$source,$in,$excluded=[]){
 $room=trim((string)($row['教室']??''));if($room===''||$room==='PC'||!empty($in['overrideRoom']))return;
 $date=str_replace('/','-',$row['日付']??'');$clashes=[];
 foreach(policyRows() as $r){if(($r['_sourceKey']??'')===$source||in_array($r['_sourceKey']??'',$excluded,true)||!empty($r['日区分'])||str_replace('/','-',$r['日付']??'')!==$date||($r['教室']??'')!==$room)continue;
  $overlap=($r['時間番号']??'')===($row['時間番号']??'');
  if(!empty($r['開始'])&&!empty($r['終了'])&&!empty($row['開始'])&&!empty($row['終了']))$overlap=$r['開始']<$row['終了']&&$row['開始']<$r['終了'];
  if($overlap)$clashes[]=$r['クラス']??'授業';
 }
 if($clashes)policyConflict('roomConflict',$date.' '.$room.'教室には「'.implode('」「',array_unique($clashes)).'」があります。同じ教室で同時に指導する予定として配置しますか？');
}


// Use actual times, not equal slot labels, whenever both intervals are known.
function placementOverlap($a,$b){
 $bounds=function($r){
  $out=[];foreach(['開始','終了'] as $f){
   $v=groupRowTime($r,$f);
   if(!preg_match('/^(\d{1,2}):([0-5][0-9])$/D',$v,$m)||(int)$m[1]>23)return null;
   $out[]=(int)$m[1]*60+(int)$m[2];
  }
  return $out[0]<$out[1]?$out:null;
 };
 $x=$bounds($a);$y=$bounds($b);
 return $x&&$y ? $x[0]<$y[1]&&$y[0]<$x[1] : ($a['時間番号']??'')===($b['時間番号']??'');
}
function placementLocation($r){return [str_replace('/','-',trim((string)($r['日付']??''))),trim((string)($r['教室']??''))];}
function placementGeometry($r){return array_merge(placementLocation($r),[groupRowTime($r,'開始'),groupRowTime($r,'終了')]);}
// Confirmation is bound to the current blocker rows, proposed destination and action.
function placementBlockers($rows,$all,$excluded,$in,$operation,$exact=true,$checkRoom=true){
 $own=array_fill_keys($excluded,true);$hits=[];$exactKeys=[];$sourceRows=[];$sharedRecord=false;
 foreach($all as $r)if(isset($own[$r['_sourceKey']??'']))$sourceRows[$r['_sourceKey']]=$r;
 ksort($sourceRows);
 foreach($rows as $r){
  [$date,$room]=placementLocation($r);$dest=policyKey($r);
  foreach($all as $other){
   $id=$other['_sourceKey']??'';if($id===''||isset($own[$id])||!empty($other['日区分']))continue;
   [$otherDate,$otherRoom]=placementLocation($other);
   if($date!==$otherDate)continue;
   $same=$exact&&policyKey($other)===$dest;
   if(!$same&&!($checkRoom&&$room!==''&&$room!=='PC'&&$otherRoom===$room&&placementOverlap($r,$other)))continue;
   $hits[$id]=$other;if($same)$exactKeys[$dest]=true;
   if(canonicalLessonKey(policyKey($other))===canonicalLessonKey($dest))$sharedRecord=true;
  }
 }
 if(!$hits)return [[],[]];
 ksort($hits);
 $fixed=readJsonStrict(__DIR__.'/data/lesson_fixed.json');$labels=[];$linked=false;$flags=[];
 foreach($hits as $id=>$r){
  $group=groupForSource($id);$linked=$linked||$group!==null;$isFixed=!empty($fixed[canonicalLessonKey(policyKey($r))]['fixed']);$flags[$id]=[$group['id']??null,$isFixed];
  $labels[]=implode(' ',array_filter([placementLocation($r)[0],$r['時間番号']??'',groupRowTime($r,'開始').'〜'.groupRowTime($r,'終了'),$r['クラス']??'授業',$r['教室']??'',$r['担当講師']??'',$group?'（連結中）':'',$isFixed?'（確定済み）':'']));
 }
 $list=implode("\n",$labels);
 $canKeep=!$sharedRecord;
 $canReplace=!$linked;
 if(!$canKeep&&!$canReplace)staffFail("次の予定が重なっています。\n".$list."\n同じ出欠・カルテに紐づく連結中の予定です。別授業として重ねる場合は、クラス・講師・種別・科目のいずれかを区別してください。",409);
 $token=hash('sha256',json_encode([$operation,$excluded,$sourceRows,$rows,$hits,$flags,$canKeep,$canReplace],JSON_UNESCAPED_UNICODE|JSON_INVALID_UTF8_SUBSTITUTE));
 $keep=$in['keepPlacement']??null;$replace=$in['replacePlacement']??null;
 if($canKeep&&is_string($keep)&&hash_equals($token,$keep)&&$replace===null)return [[],[]];
 if(!$canReplace||!is_string($replace)||!hash_equals($token,$replace)||$keep!==null){
  http_response_code(409);
  $detail=$canKeep
   ? ($canReplace?'既存の予定を残して重ねるか、既存の予定を外すか選んでください。':'連結中の予定は削除せず、残したまま重ねられます。')
   : '登録内容が同じため、2件を残すと出欠・カルテを区別できません。重複予定を外すか、クラス・講師・種別・科目を区別してください。';
  $issue=['ok'=>false,'placementConflict'=>true,'error'=>"次の予定が重なっています。\n".$list."\n".$detail];
  if($canKeep)$issue['overlapToken']=$token;
  if($canReplace)$issue['replacementToken']=$token;
  echo json_encode($issue,JSON_UNESCAPED_UNICODE);exit;
 }
 return [$hits,$exactKeys];
}
function placementMarkRemoved($edits,$hits){
 foreach($hits as $id=>$r){
  $edits[$id]=['_deleted'=>true,'_削除日時'=>date('c')];
 }
 return $edits;
}
// Keep old occurrence data separate when its key will be reused by another lesson.
function placementArchiveKey($key,&$maps,&$files,&$aliases,&$log,$actor){
 $associated=[];foreach($maps as $name=>$map)if(isset($map[$key]))$associated[$name]=$map[$key];
 $attached=[];foreach($files as $i=>$f)if(canonicalLessonKey($f['key']??'')===$key)$attached[$i]=$f;
 if($attached)$associated['student_attachments.json']=array_values($attached);
 if(!$associated)return false;
 $archive='ARCHIVE:'.bin2hex(random_bytes(12));
 $log[$archive]=['fromKey'=>$key,'at'=>date('c'),'by'=>$actor,'records'=>$associated];
 foreach($maps as $name=>&$map)if(isset($map[$key])){
  $map[$archive]=$map[$key];unset($map[$key]);
  if($name==='lesson_records.json')$map[$archive]=array_replace($map[$archive],['eventKey'=>$archive,'archivedFrom'=>$key]);
 }unset($map);
 foreach($attached as $i=>$f)$files[$i]['key']=$archive;
 foreach($aliases as $a=>$value)if(canonicalLessonKey($a)===$key)$aliases[$a]=$archive;
 return true;
}
