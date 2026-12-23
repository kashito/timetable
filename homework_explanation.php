<?php
require_once __DIR__.'/homework_completion.php';
require_once __DIR__.'/homework_materials.php';
function homeworkLegacyIdentitySeriesId($row){if(isset($row['_homeworkSeries']))return $row['_homeworkSeries'];$id=groupSeriesId($row);return strpos($id,'ID:')===0?$id.'|CLASS:'.trim((string)($row['クラス']??'')):$id;}
// Keep legacy identity seeds separate from name-based continuity.
function homeworkSharedSeriesId($row){return lessonNameSeriesId($row);}
function homeworkSharedRows(){
 $rows=policyRows();$series=[];foreach(lessonGroups() as $g)if(!empty($g['active'])){$members=groupRows($g,$rows);if(!$members)continue;$sid=homeworkLegacyIdentitySeriesId($members[0]);foreach($g['sources'] as $source)$series[$source]=$sid;}foreach($rows as &$row)if(isset($series[$row['_sourceKey']]))$row['_homeworkSeries']=$series[$row['_sourceKey']];unset($row);return $rows;
}
// A separate store: personal submissions and old browser completion are never
// promoted to a teacher's shared explanation status.
// Enable writes only after the host's direct HTTP protections were verified.
function homeworkPostponementReady(){return (readJsonStrict(__DIR__.'/data/homework_postponement_config.php')['verifiedPrivateRoutes']??false)===true;}
function homeworkExplanationStates(){return readJsonStrict(__DIR__.'/data/homework_explanation_checks.php');}
function homeworkExplanationState($ids,$states=null){
 $states=$states??homeworkExplanationStates();$entries=[];$checked=false;$postponed=false;
 foreach(array_unique($ids) as $id){$entry=$states[$id]??null;$entries[$id]=$entry;if(($entry['scope']??'')==='explanation'){$checked=$checked||!empty($entry['checked']);$postponed=$postponed||!empty($entry['postponed']);}}
 return ['checked'=>$checked,'postponed'=>$postponed,'revision'=>hash('sha256',json_encode($entries,JSON_UNESCAPED_UNICODE)),'completionScope'=>'explanation'];
}
function homeworkRecordOwner($key,$record,$rows=null){
 $target=canonicalLessonKey($key);$group=strpos($key,'GROUP:')===0?(lessonGroups()[substr($key,6)]??null):null;foreach($rows??policyRows() as $r)if(canonicalLessonKey(policyKey($r))===$target||($group&&in_array($r['_sourceKey'],$group['sources']??[],true)))return $r;
 return ['日付'=>$record['date']??'','クラス'=>$record['className']??'','担当講師'=>$record['teacher']??'','種別'=>'授業','科目'=>$record['subject']??''];
}
// Only identify a teacher when the assignment itself has explicit provenance.
function homeworkAssignedBy($ref){
 return array_values(array_unique(array_filter(array_map('trim',array_filter((array)($ref['assignedBy']??[]),'is_string')),fn($name)=>$name!=='')));
}
function homeworkMergeAssignedBy($a,$b){return array_values(array_unique(array_merge($a,$b),SORT_STRING));}
function homeworkTrackAssigner($ref,$existing,$assigner){
 if($existing!==null){$names=homeworkAssignedBy($existing);if($names)$ref['assignedBy']=$names;if(!empty($existing['assignedOn']))$ref['assignedOn']=$existing['assignedOn'];}
 elseif(is_string($assigner)&&trim($assigner)!==''){$ref['assignedBy']=[trim($assigner)];$ref['assignedOn']=(new DateTimeImmutable('now',new DateTimeZone('Asia/Tokyo')))->format('Y-m-d');}
 return $ref;
}
function homeworkRecordRefs($record,$owner){
 if(!recordingHomeworkLines($record['homework']??'')&&!recordingHomeworkLines($record['dueHomework']??''))return ['next'=>[],'due'=>[]];
 $result=[];$sid=homeworkLegacyIdentitySeriesId($owner);$date=recordingDate($owner['日付']??'');$scope=(string)($record['eventKey']??logicalRecordKey(policyKey($owner)));
 foreach(['next'=>'homework','due'=>'dueHomework'] as $kind=>$field){
  $known=[];foreach($record['homeworkTaskRefs'][$kind]??[] as $ref)if(is_array($ref)&&isset($ref['id'],$ref['text']))$known[$ref['text']]=$ref;
  foreach(isset($record['homeworkTaskRefs'][$kind])?[]:($record['sourceRecords']??[]) as $source)foreach($source['homeworkTaskRefs'][$kind]??[] as $ref)if(is_array($ref)&&isset($ref['id'],$ref['text'])){$text=$ref['text'];if(!isset($known[$text]))$known[$text]=$ref;else {$known[$text]['aliases']=array_values(array_unique(array_merge($known[$text]['aliases']??[],[$ref['id']],$ref['aliases']??[])));$names=homeworkMergeAssignedBy(homeworkAssignedBy($known[$text]),homeworkAssignedBy($ref));if($names)$known[$text]['assignedBy']=$names;}}
  $result[$kind]=[];foreach(array_unique(recordingHomeworkLines($record[$field]??'')) as $text)$result[$kind][]=$known[$text]??['id'=>homeworkCanonicalId($sid.'|TASK:'.$scope,$date,$kind,$text),'text'=>$text];
 }return $result;
}
function homeworkDecorateRecord($key,$record,$rows=null){if(!$record)return $record;$record['homeworkTaskRefs']=homeworkRecordRefs($record,homeworkRecordOwner($key,$record,$rows));$map=homeworkMaterialMap();foreach($record['homeworkTaskRefs'] as &$refs)foreach($refs as &$ref)$ref['attachments']=homeworkMaterialItems(array_merge([$ref['id']],$ref['aliases']??[]),$map);unset($ref,$refs);return $record;}
// One request-local index and attachment read for a record list. No persistent cache.
function homeworkDecorateRecords($records,$rows=null){
 $rows=$rows??policyRows();$owners=[];$sourceGroups=[];
 foreach(lessonGroups() as $id=>$g)foreach($g['sources']??[] as $source)$sourceGroups[$source][]='GROUP:'.$id;
 foreach($rows as $row){$key=canonicalLessonKey(policyKey($row));if(!isset($owners[$key]))$owners[$key]=$row;foreach($sourceGroups[$row['_sourceKey']??'']??[] as $groupKey)if(!isset($owners[$groupKey]))$owners[$groupKey]=$row;}
 $map=homeworkMaterialMap();
 foreach($records as $key=>&$record){if(!$record)continue;$owner=$owners[canonicalLessonKey($key)]??homeworkRecordOwner($key,$record,[]);$record['homeworkTaskRefs']=homeworkRecordRefs($record,$owner);foreach($record['homeworkTaskRefs'] as &$refs)foreach($refs as &$ref)$ref['attachments']=homeworkMaterialItems(array_merge([$ref['id']],$ref['aliases']??[]),$map);unset($ref,$refs);}unset($record);
 return $records;
}
function homeworkOptionalDueDate($value){
 if(!is_string($value))staffFail('宿題の期限は日付で指定してください',400);
 if($value==='')return '';
 if(!preg_match('/^(\d{4})-(\d{2})-(\d{2})$/D',$value,$m)||!checkdate((int)$m[2],(int)$m[3],(int)$m[1]))staffFail('宿題の期限を確認してください',400);
 return $value;
}
function homeworkOptionalDueTime($value){
 if(!is_string($value)||($value!==''&&!preg_match('/^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/D',$value)))staffFail('宿題の期限時刻を確認してください',400);
 return $value;
}
function homeworkDueAt($date,$time=''){return $date!==''?$date.'T'.($time!==''?$time.':00':'23:59:59').'+09:00':null;}
function homeworkApplyRefs($key,$record,$existing,$provided=null,$owner=null,$assigner=null){
 $owner=$owner??homeworkRecordOwner($key,$record);$old=homeworkRecordRefs($existing,$owner);$result=[];$used=[];
 foreach(homeworkHistoricalRecords(readJsonStrict(__DIR__.'/data/lesson_records.json')) as $other)foreach($other['homeworkTaskRefs']??[] as $refs)foreach($refs as $ref)if(is_array($ref)&&isset($ref['id']))$used[$ref['id']]=true;
 foreach(array_keys(homeworkExplanationStates()) as $id)$used[$id]=true;
 if($provided!==null&&!is_array($provided))staffFail('宿題の項目を読み込み直してください',400);
 foreach(['next'=>'homework','due'=>'dueHomework'] as $kind=>$field){
  $texts=array_values(array_unique(recordingHomeworkLines($record[$field]??'')));$known=array_column($old[$kind],null,'id');$byText=array_column($old[$kind],null,'text');$refs=[];
  if(is_array($provided)&&array_key_exists($kind,$provided)){
   if(!is_array($provided[$kind])||count($provided[$kind])!==count($texts))staffFail('宿題の本文と項目が一致しません。入力を控えて読み込み直してください',409);
   foreach($provided[$kind] as $i=>$ref){$id=$ref['id']??null;if(!is_array($ref)||!is_string($id)||!preg_match('/^(hwc_[a-f0-9]{24}|hwx_[a-f0-9]{32})$/D',$id)||($ref['text']??null)!==$texts[$i]||isset($refs[$id]))staffFail('宿題の項目を確認してください',400);
    if(!isset($known[$id])&&(strpos($id,'hwx_')!==0||isset($used[$id])))staffFail('別の宿題の識別子は使用できません。最新の項目を確認してください',409);
    $value=['id'=>$id,'text'=>$texts[$i]];if(array_key_exists('dueDate',$ref))$value['dueDate']=homeworkOptionalDueDate($ref['dueDate']);
    if(array_key_exists('dueTime',$ref))$value['dueTime']=homeworkOptionalDueTime($ref['dueTime']);
    $value=array_replace($known[$id]??[],$value);
    if(empty($value['dueDate'])){if(!empty($ref['dueTime']))staffFail('期限の時刻には日付も指定してください',400);$value['dueTime']='';}
    $refs[$id]=homeworkTrackAssigner($value,$known[$id]??$byText[$texts[$i]]??null,$assigner);
   }
  }else foreach($texts as $text){$ref=$byText[$text]??['id'=>'hwx_'.bin2hex(random_bytes(16)),'text'=>$text];$refs[$ref['id']]=homeworkTrackAssigner($ref,$byText[$text]??null,$assigner);}
  $result[$kind]=array_values($refs);
 }unset($record['_homeworkRefSeedRevision']);$record['homeworkTaskRefs']=$result;return $record;
}
function homeworkSharedAssignments($withDetails=true,$includePostponed=false,$withProvenance=false){
 $rows=homeworkSharedRows();$raw=currentLessonEntries(readJsonStrict(__DIR__.'/data/lesson_records.json'));$records=groupRecordList($raw);foreach(lessonGroups() as $g)if(!empty($g['active'])&&isset($records[$g['key']]))foreach(groupRows($g,$rows) as $member)$records[canonicalLessonKey(policyKey($member))]=$records[$g['key']];$days=[];$items=[];
 foreach($rows as $r)if(empty($r['日区分']))$days[homeworkSharedSeriesId($r)][recordingDate($r['日付'])][]=$r;
 foreach($days as $sid=>$dates){ksort($dates);$keys=array_keys($dates);foreach($dates as $date=>$members){
  usort($members,fn($a,$b)=>strcmp(groupRowTime($a,'開始'),groupRowTime($b,'開始')));$index=array_search($date,$keys,true);$next=$keys[$index+1]??'';$nextRows=$next!==''?$dates[$next]:[];usort($nextRows,fn($a,$b)=>strcmp(groupRowTime($a,'開始'),groupRowTime($b,'開始')));
  foreach($members as $r){$key=canonicalLessonKey(policyKey($r));$record=$records[$key]??[];$refs=homeworkRecordRefs($record,$r);
   foreach(['next','due'] as $kind)foreach($refs[$kind] as $ref){$canonical=$ref['id'];$targets=$kind==='due'?$members:$nextRows;$dueDate=$kind==='due'?$date:$next;
    if(!isset($items[$canonical]))$items[$canonical]=['id'=>$ref['id'],'canonicalId'=>$canonical,'text'=>$ref['text'],'seriesId'=>$sid,'className'=>$r['クラス'],'assignedDate'=>$date,'kind'=>$kind,'dueDate'=>$ref['dueDate']??'','dueTime'=>$ref['dueTime']??'','dueAt'=>homeworkDueAt($ref['dueDate']??'',$ref['dueTime']??''),'targetDate'=>$dueDate,'targetKeys'=>array_map('policyKey',$targets),'sourceKeys'=>[],'aliases'=>[]];
    if(!$withDetails)$items[$canonical]['assignedBy']=homeworkMergeAssignedBy($items[$canonical]['assignedBy']??[],homeworkAssignedBy($ref));
    if($withProvenance||!$withDetails){
     $lessonTeachers=[];
     if(!empty($record['teacher']))$lessonTeachers[]=(string)$record['teacher'];
     elseif(!empty($r['担当講師']))$lessonTeachers[]=(string)$r['担当講師'];
     $source=['teachers'=>homeworkAssignedBy($ref),'assignedOn'=>$ref['assignedOn']??'','lessonOn'=>$date,'lessonTeachers'=>$lessonTeachers];
     $items[$canonical]['assignmentSources'][]=$source;
    }
    $items[$canonical]['aliases']=array_merge($items[$canonical]['aliases'],[$ref['id']],$ref['aliases']??[]);$items[$canonical]['sourceKeys'][]=policyKey($r);
   }
  }
 }}
 foreach($items as $canonical=>$due)if($due['kind']==='due'){$matching=[];foreach($items as $nextKey=>$next)if($next['kind']==='next'&&$next['seriesId']===$due['seriesId']&&$next['text']===$due['text']&&$next['targetDate']===$due['assignedDate']&&(!($next['dueDate']&&$due['dueDate'])||$next['dueAt']===$due['dueAt'])&&array_intersect($next['targetKeys'],$due['targetKeys']))$matching[]=$nextKey;if(count($matching)===1){$nextKey=$matching[0];if(!$items[$nextKey]['dueDate']&&$due['dueDate']){$items[$nextKey]['dueDate']=$due['dueDate'];$items[$nextKey]['dueTime']=$due['dueTime'];$items[$nextKey]['dueAt']=$due['dueAt'];}$items[$nextKey]['aliases']=array_merge($items[$nextKey]['aliases'],$due['aliases']);$items[$nextKey]['sourceKeys']=array_values(array_unique(array_merge($items[$nextKey]['sourceKeys'],$due['sourceKeys'])));unset($items[$canonical]);}}
 $states=homeworkExplanationStates();$map=$withDetails?homeworkMaterialMap():[];
 foreach($items as $id=>&$item){
  if(isset($item['assignmentSources']))$item['assignmentSources']=array_values(array_unique($item['assignmentSources'],SORT_REGULAR));
  $item['aliases']=array_values(array_unique($item['aliases']));
  $status=homeworkExplanationState($item['aliases'],$states);
  if($status['postponed']&&!$includePostponed){unset($items[$id]);continue;}
  if($withDetails){$item['attachments']=homeworkMaterialItems($item['aliases'],$map);$item+=$status;}
 }unset($item);return array_values($items);
}
// Include mirrored "this lesson" / "next lesson" IDs, not just the
// original saved ID. A student's own completion state remains independent.
function homeworkPostponedIds(){
 static $cached=null;if($cached!==null)return $cached;
 $ids=[];foreach(homeworkExplanationStates() as $id=>$entry)
  if(($entry['scope']??'')==='explanation'&&!empty($entry['postponed']))$ids[$id]=true;
 if(!$ids)return $cached=[];
 foreach(homeworkSharedAssignments(false,true) as $item)if(array_intersect_key($ids,array_fill_keys($item['aliases'],true)))
  foreach($item['aliases'] as $id)$ids[$id]=true;
 return $cached=$ids;
}
function homeworkPublicFields($record,$owner,$postponed){
 $fields=['homework'=>(string)($record['homework']??''),'dueHomework'=>(string)($record['dueHomework']??'')];
 if(!$postponed)return $fields;
 $refs=homeworkRecordRefs($record,$owner);
 foreach(['next'=>'homework','due'=>'dueHomework'] as $kind=>$field){
  $hidden=[];foreach($refs[$kind] as $ref)if(array_intersect_key($postponed,array_fill_keys(array_merge([$ref['id']],$ref['aliases']??[]),true)))$hidden[$ref['text']]=true;
  if($hidden)$fields[$field]=implode("\n",array_filter(preg_split('/\R/u',$fields[$field]),fn($line)=>!isset($hidden[trim($line)])));
 }
 return $fields;
}
function homeworkPublicRecordList($records){
 $postponed=homeworkPostponedIds();
 if(!$postponed)return groupRecordList($records,true);
 $rows=homeworkSharedRows();$owners=[];
 foreach($rows as $row)$owners[canonicalLessonKey(policyKey($row))]=$row;
 foreach(lessonGroups() as $g)if(!empty($g['active'])&&($members=groupRows($g,$rows)))$owners[$g['key']]=$members[0];
 // Filter the common record before groupRecordList strips identity metadata
 // and mirrors its student-facing fields onto each member period.
 foreach($records as $key=>&$record)$record=array_replace($record,homeworkPublicFields($record,$owners[$key]??homeworkRecordOwner($key,$record,[]),$postponed));
 unset($record);
 return groupRecordList($records,true);
}
// Calendar summaries use the effective due date, not the date the homework was given.
function homeworkGeneratorDueDays($items){
 $days=[];
 foreach($items as $item){
  $explicit=!empty($item['dueDate']);
  $date=$explicit?$item['dueDate']:$item['targetDate'];
  if(!$date||($item['kind']==='next'&&$date<$item['assignedDate']))continue;
  $class=$item['className'];$time=$explicit?$item['dueTime']:'';
  $key=$class."\0".$item['text']."\0".$time;
  if(isset($days[$date][$key]))$days[$date][$key]['explicit']=$days[$date][$key]['explicit']||$explicit;
  else $days[$date][$key]=['className'=>$class,'text'=>$item['text'],'dueTime'=>$time,'explicit'=>$explicit];
  if(!empty($item['assignmentSources']))$days[$date][$key]['assignmentSources']=array_values(array_unique(array_merge($days[$date][$key]['assignmentSources']??[],$item['assignmentSources']),SORT_REGULAR));
  $names=homeworkMergeAssignedBy($days[$date][$key]['assignedBy']??[],homeworkAssignedBy($item));
  if($names)$days[$date][$key]['assignedBy']=$names;
 }
 foreach($days as &$items)$items=array_values($items);unset($items);
 return $days;
}
function homeworkSharedCatalog($student){
 $dir=__DIR__.'/data';$master=readJsonStrict($dir.'/student_master.json',readJsonStrict($dir.'/schedule_data.json')['students']??[]);$directory=readJsonStrict($dir.'/directory_state.json');$known=false;foreach($master as $r)if(($r['生徒名']??'')===$student&&empty($directory['hiddenStudents'][$student]))$known=true;if(!$known)staffFail('生徒が見つかりません',404);
 $eligible=homeworkEligibleRows($student,homeworkSharedRows(),$master,$directory,readJsonStrict($dir.'/class_state.json'));$keys=array_fill_keys(array_map('policyKey',$eligible),true);$dates=[];foreach($eligible as $r)$dates[homeworkSharedSeriesId($r)][recordingDate($r['日付'])][]=$r;foreach($dates as &$days)ksort($days);unset($days);$result=[];
 foreach(homeworkSharedAssignments() as $item){$sources=array_values(array_filter($eligible,fn($r)=>in_array(policyKey($r),$item['sourceKeys'],true)));if(!$sources)continue;usort($sources,fn($a,$b)=>strcmp(groupRowTime($a,'開始'),groupRowTime($b,'開始')));$date=$item['assignedDate'];
  if($item['kind']==='next'){if(strtotime($date.'T'.groupRowTime($sources[0],'開始').':00+09:00')>time())continue;$next='';foreach(array_keys($dates[$item['seriesId']]??[]) as $candidate)if($candidate>$date){$next=$candidate;break;}$targets=$next!==''?$dates[$item['seriesId']][$next]:[];$dueDate=$next;}
  else{$targets=$sources;$dueDate=$date;}
  usort($targets,fn($a,$b)=>strcmp(groupRowTime($a,'開始'),groupRowTime($b,'開始')));$item['targetKeys']=array_map('policyKey',$targets);unset($item['sourceKeys'],$item['aliases'],$item['seriesId'],$item['targetDate']);$result[$item['id']]=$item;
 }return array_values($result);
}
function recordingSharedHomework($key){
 $context=recordingContext($key);$series=homeworkSharedSeriesId(homeworkRecordOwner($context['key'],[],homeworkSharedRows()));$items=[];$upcoming=[];$date='';$end='';
 require_once __DIR__.'/homework_subject_data.php';$tabAssignments=homeworkSubjectMap($context['className']);
 foreach(homeworkSharedAssignments(true,true,true) as $item){
  if($item['seriesId']!==$series)continue;
  $item['subjectTab']=homeworkSubjectForItem($item,$tabAssignments);
  $isUpcoming=$item['assignedDate']>$context['date']||($item['kind']==='next'&&$item['assignedDate']===$context['date']);
  // Compare calendar dates in JST, not the current clock: same-day deadlines
  // are due for this lesson, while postponed tasks stay available to restore.
  if($isUpcoming||(!$item['postponed']&&$item['dueDate']!==''&&$item['dueDate']>$context['date'])){
   if(!$item['checked']&&!$item['postponed'])$upcoming[]=array_intersect_key($item,array_flip(['id','aliases','text','subjectTab','dueDate','dueTime','targetDate','assignedDate','assignmentSources','attachments']));
   continue;
  }
  $items[]=$item;if($item['assignedDate']>$date)$date=$item['assignedDate'];
 }
 foreach(policyRows() as $r)if(homeworkSharedSeriesId($r)===$series&&recordingDate($r['日付'])===$date&&groupRowTime($r,'終了')>$end)$end=groupRowTime($r,'終了');
 return ['student'=>'','students'=>[],'completionScope'=>'explanation','canPostpone'=>homeworkPostponementReady(),'date'=>$date,'endTime'=>$end,'endedAt'=>$date!==''&&$end!==''?$date.'T'.$end.':00+09:00':null,'serverNow'=>date('c'),'items'=>$items,'upcoming'=>$upcoming,'homework'=>implode("\n",array_column(array_filter($items,fn($i)=>!$i['checked']&&!$i['postponed']),'text')),'dueDate'=>$context['date']];
}
