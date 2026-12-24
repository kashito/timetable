<?php
require_once __DIR__.'/staff_security.php';
function lessonBySource($source){
  $dir=__DIR__.'/data';$row=null;
  if(strpos($source,'ADD:')===0){foreach(readJsonStrict($dir.'/added_lessons.json') as $r)if('ADD:'.($r['_追加ID']??'')===$source){$row=$r;break;}}
  elseif(preg_match('/^XLSX:(\d+)\|/',$source,$m)){$d=readJsonStrict($dir.'/schedule_data.json');$row=$d['schedule'][(int)$m[1]]??null;}
  $edits=readJsonStrict($dir.'/edited_lessons.json');if(isset($edits[$source]))$row=$edits[$source];
  if(is_array($row)&&empty($row['_deleted'])&&function_exists('policyKey')){$rooms=readJsonStrict($dir.'/room_overrides.json');$key=canonicalLessonKey(policyKey($row));if(isset($rooms[$key]['room']))$row['教室']=$rooms[$key]['room'];}
  return is_array($row)&&empty($row['_deleted'])?$row:null;
}
// Diagnostics contain only fixed stage names and data-file basenames, never
// server paths or lesson/learner contents. The optional output preserves the
// boolean contract used by existing callers.
function safeDataTransactionFileName($file){
  $name=basename($file);return preg_match('/^[A-Za-z0-9_.-]{1,120}$/D',$name)?$name:'data-file';
}
function safeDataTransactionFailureMessage($failure){
  $stages=['encode'=>'保存内容の変換','backup'=>'バックアップ作成','read_original'=>'元ファイルの読み込み','prepare'=>'一時ファイルの作成','commit'=>'ファイルの差し替え'];
  $state=$failure['recovery']??'unverified';
  if($state==='not_started')$message='移動前の記録を変更せずに停止しました。';
  elseif($state==='verified')$message='移動前の記録に戻ったことを確認して停止しました。';
  else $message='一部の記録を移動前の状態に戻せたか確認できません。再試行せず、管理者がバックアップと記録を確認してください。';
  $detail='保存段階: '.($stages[$failure['stage']??'']??'不明').' / 対象: '.safeDataTransactionFileName($failure['file']??'data-file');
  if($state==='unverified'&&!empty($failure['recoveryFiles']))$detail.=' / 復旧確認: '.implode(', ',array_map('safeDataTransactionFileName',$failure['recoveryFiles']));
  return $message.'（'.$detail.'）';
}
function safeDataTransaction($changes,&$failure=null){
  $failure=null;
  studentNgBeforeWrite($changes);
  $prepared=[];$original=[];
  $cleanup=function()use(&$prepared){foreach($prepared as $p)if(is_file($p))@unlink($p);};
  $fail=function($stage,$file,$recovery='not_started',$recoveryFiles=[])use(&$failure,$cleanup){
    $cleanup();
    $failure=['stage'=>$stage,'file'=>safeDataTransactionFileName($file),'recovery'=>$recovery,'recoveryFiles'=>array_map('safeDataTransactionFileName',$recoveryFiles)];
    error_log('timetable transaction failure: '.json_encode($failure,JSON_UNESCAPED_UNICODE));
    return false;
  };
  // Validate every original before creating any temporary files.
  foreach($changes as $file=>$value)if(is_file($file))readJsonStrict($file);
  foreach($changes as $file=>$value){
    $original[$file]=is_file($file)?@file_get_contents($file):null;
    if($original[$file]===false)return $fail('read_original',$file);
  }
  foreach($changes as $file=>$value){
    $json=json_encode($value,JSON_UNESCAPED_UNICODE|JSON_PRETTY_PRINT);if($json!==false&&substr($file,-4)==='.php')$json="<?php exit; ?>\n".$json;
    if($json===false)return $fail('encode',$file);
    if(!safeDataBackup($file))return $fail('backup',$file);
    $tmp=$file.'.tmp.'.bin2hex(random_bytes(8));
    if(@file_put_contents($tmp,$json,LOCK_EX)!==strlen($json)){@unlink($tmp);return $fail('prepare',$file);}
    $prepared[$file]=$tmp;
  }
  $done=[];
  foreach($prepared as $file=>$tmp){
    if(!@rename($tmp,$file)){
      foreach(array_reverse($done) as $prior){
        if($original[$prior]!==null){
          $restore=$prior.'.restore.'.bin2hex(random_bytes(8));
          if(@file_put_contents($restore,$original[$prior],LOCK_EX)===strlen($original[$prior])){
            // If replacement fails, retain this complete recovery copy as
            // well as the ordinary backup. Partial copies are not usable.
            @rename($restore,$prior);
          }elseif(is_file($restore))@unlink($restore);
        }
        else @unlink($prior); // Only files created by this failed transaction.
      }
      // A failed rollback must never be reported as a protected original.
      // Verify every destination, including those not yet replaced.
      $unverified=[];
      foreach($original as $prior=>$raw){
        clearstatcache(true,$prior);
        if($raw===null?(file_exists($prior)||is_link($prior)):@file_get_contents($prior)!==$raw)$unverified[]=$prior;
      }
      return $fail('commit',$file,$unverified?'unverified':'verified',$unverified);
    }
    @chmod($file,0664);$done[]=$file;
  }
  return true;
}
// Release a vacant occurrence's historical pointer without moving the record it points to.
function detachFormerMoveKey($key,&$aliases,&$files,&$log,$actor){
 if(!array_key_exists($key,$aliases))return;
 $resolveChecked=function($start)use($aliases){
  $seen=[];
  while(array_key_exists($start,$aliases)){
   if(isset($seen[$start])||!is_string($aliases[$start])||$aliases[$start]==='')return null;
   $seen[$start]=true;$start=$aliases[$start];
  }
  return $start;
 };
 $canonical=$resolveChecked($key);
 if($canonical===null||$canonical===$key)staffFail('移動先の記録の紐づけを確認できません。元の授業の履歴を確認してください。',409);
 $passesThrough=function($candidate)use($key,$aliases){
  $seen=[];
  while(is_string($candidate)&&array_key_exists($candidate,$aliases)&&!isset($seen[$candidate])){
   if($candidate===$key)return true;
   $seen[$candidate]=true;$candidate=$aliases[$candidate];
  }
  return false;
 };
 foreach($aliases as $alias=>$value)if($alias!==$key&&$passesThrough($alias))$aliases[$alias]=$canonical;
 foreach($files as &$file)if($passesThrough($file['key']??''))$file['key']=$canonical;
 unset($file,$aliases[$key]);
 $log['ARCHIVE:'.bin2hex(random_bytes(12))]=['fromKey'=>$key,'at'=>date('c'),'by'=>$actor,'movedTo'=>$canonical];
}
function saveLessonMove($oldRow,$newRow,$edits,$input=[],$replacement=[],$replacementKeys=[]){
  $dir=__DIR__.'/data';$old=canonicalLessonKey(occurrenceKeyForRow($oldRow));$next=occurrenceKeyForRow($newRow);
  $changes=[$dir.'/edited_lessons.json'=>$edits];
  if($old===$next){
   $rooms=readJsonStrict($dir.'/room_overrides.json');
   if(isset($rooms[$old])){$rooms[$old]['room']=$newRow['教室']??'';$changes[$dir.'/room_overrides.json']=$rooms;}
   return safeDataTransaction($changes);
  }
  $aliases=readJsonStrict($dir.'/lesson_key_aliases.json');
  $resolve=function($key)use(&$aliases){$seen=[];while(isset($aliases[$key])&&!isset($seen[$key])){$seen[$key]=true;$key=$aliases[$key];}return $key;};
  $returning=$resolve($next)===$old;
  foreach(policyRows() as $other)if(empty($other['日区分'])&&!isset($replacement[$other['_sourceKey']??''])&&($other['_sourceKey']??'')!==($newRow['_sourceKey']??'')&&policyKey($other)===$next)staffFail('移動先に同じ日時・クラス・講師の授業があります。一覧の絞り込みを解除して確認してください。',409);
  $files=readJsonStrict($dir.'/student_attachments.json');
  $beforeFiles=$files;$log=null;
  if(!$returning&&array_key_exists($next,$aliases)){
    $log=readJsonStrict($dir.'/lesson_move_archive.json');
    detachFormerMoveKey($next,$aliases,$files,$log,staffCurrent()['name']??'');
  }
  $names=['lesson_records.json','class_state.json','room_overrides.json','lesson_fixed.json'];$archive=[];
  if(!$returning)foreach($names as $name){$values=readJsonStrict($dir.'/'.$name);if(isset($values[$next]))$archive[$name]=$values[$next];}
  $historical=$resolve($next)===$next;
  if(!$returning&&$historical){$attached=array_values(array_filter($files,function($f)use($resolve,$next){return $resolve($f['key']??'')===$next;}));if($attached)$archive['student_attachments.json']=$attached;}
  $record=$archive['lesson_records.json']??[];$state=$archive['class_state.json']??[];
  $meaningful=trim((string)($record['memo']??''))!==''||trim((string)($record['homework']??''))!==''||!empty($record['replies'])||!empty($state['attendance'])||trim((string)($state['publicNote']??''))!==''||!empty($archive['student_attachments.json']);
  if($archive&&$historical&&$meaningful&&empty($input['archiveDestination'])&&!isset($replacementKeys[$next]))policyConflict('recordConflict','移動先の枠は空いていますが、以前のカルテ・出席・連絡が残っています。以前の記録を別に保管して、この授業を移動しますか？');
  $archiveKey='ARCHIVE:'.bin2hex(random_bytes(12));
  if($archive){if($log===null)$log=readJsonStrict($dir.'/lesson_move_archive.json');$log[$archiveKey]=['fromKey'=>$next,'at'=>date('c'),'by'=>staffCurrent()['name']??'','records'=>$archive];}
  if($log!==null)$changes[$dir.'/lesson_move_archive.json']=$log;

  foreach(['lesson_records.json','class_state.json','room_overrides.json','lesson_fixed.json'] as $name){
    $file=$dir.'/'.$name;$data=readJsonStrict($file);
    if(isset($archive[$name])&&$historical){$data[$archiveKey]=$archive[$name];if($name==='lesson_records.json'){$data[$archiveKey]['eventKey']=$archiveKey;$data[$archiveKey]['archivedFrom']=$next;}}
    unset($data[$next]);
    if(isset($data[$old])){
      $data[$next]=$data[$old];
      if($name==='room_overrides.json')$data[$next]['room']=$newRow['教室']??'';
      if($name==='lesson_records.json'){
        $data[$next]['eventKey']=$next;$data[$next]['date']=normalizeDateKey($newRow['日付']??'');
        $data[$next]['slot']=$newRow['時間番号']??'';$data[$next]['className']=$newRow['クラス']??'';
        if(empty($data[$next]['author']))$data[$next]['author']=$data[$next]['teacher']??'';
        $data[$next]['teacher']=$newRow['担当講師']??'';$data[$next]['room']=$newRow['教室']??'';
      }
    }
    unset($data[$old]);$changes[$file]=$data;
  }
  $changed=$beforeFiles!==$files;
  foreach($files as &$f){$k=$resolve($f['key']??'');if($k===$old){$f['key']=$next;$changed=true;}elseif($k===$next&&$historical&&$archive){$f['key']=$archiveKey;$changed=true;}elseif($k!==($f['key']??'')){$f['key']=$k;$changed=true;}}unset($f);
  if($changed)$changes[$dir.'/student_attachments.json']=$files;
  foreach($aliases as $k=>$v){$resolved=$resolve($k);$aliases[$k]=$resolved===$old?$next:($historical&&$archive&&$resolved===$next?$archiveKey:$resolved);}
  unset($aliases[$next]);$aliases[$old]=$next;$changes[$dir.'/lesson_key_aliases.json']=$aliases;
  return safeDataTransaction($changes);
}

// Only recognized, content-free saves may be replaced without confirmation.
// Unknown fields, attendance, readiness, notes, replies and homework progress
// are deliberately not treated as empty.
function placementStateIsEmpty($state){
 if(!is_array($state)||array_diff(array_keys($state),['publicNote','ready','attendance','updatedAt','updatedBy']))return false;
 if(array_key_exists('publicNote',$state)&&(!is_string($state['publicNote'])||trim($state['publicNote'])!==''))return false;
 if(array_key_exists('ready',$state)&&$state['ready']!==false)return false;
 if(array_key_exists('attendance',$state)&&$state['attendance']!==[])return false;
 foreach(['updatedAt','updatedBy'] as $field)if(array_key_exists($field,$state)&&!is_string($state[$field]))return false;
 return true;
}
function placementRecordIsEmpty($record,$key){
 if(!is_array($record))return false;
 $metadata=['eventKey','date','slot','className','teacher','subject','room','author','editedBy','createdAt','updatedAt'];
 $text=['memo','homework','dueHomework'];
 $lists=['replies','reads','homeworkChecks','reactions'];
 if(array_diff(array_keys($record),array_merge($metadata,$text,$lists,['homeworkTaskRefs'])))return false;
 foreach($metadata as $field)if(array_key_exists($field,$record)&&!is_string($record[$field]))return false;
 if(isset($record['eventKey'])&&$record['eventKey']!==''&&$record['eventKey']!==$key)return false;
 foreach($text as $field)if(array_key_exists($field,$record)&&(!is_string($record[$field])||trim($record[$field])!==''))return false;
 foreach($lists as $field)if(array_key_exists($field,$record)&&$record[$field]!==[])return false;
 if(array_key_exists('homeworkTaskRefs',$record)){
  $refs=$record['homeworkTaskRefs'];
  if(!is_array($refs)||array_diff(array_keys($refs),['next','due']))return false;
  foreach($refs as $items)if($items!==[])return false;
 }
 return true;
}
// Archive prior occurrence data before reusing destination keys. Does not
// write anything until the caller commits all new rows and metadata together.
function preserveLessonPlacementConflicts($dir,$conflicts,$removed,$actor,&$records,&$states,&$fixed,&$rooms,&$aliases,&$files,&$changes){
if($conflicts){
 $log=readJsonStrict($dir.'/lesson_move_archive.json');
 $maps=['lesson_records.json'=>&$records,'class_state.json'=>&$states,'lesson_fixed.json'=>&$fixed,'room_overrides.json'=>&$rooms];
 $fileChanged=false;$aliasChanged=false;
 foreach($conflicts as $key=>$info){
  $canonical=$info['prior'][5];
  if($canonical!==$key){
   // The canonical occurrence belongs to the moved lesson. Keep that data,
   // and flatten earlier links before freeing this old slot for a new lesson.
   foreach($aliases as $alias=>$value)if($alias!==$key&&canonicalLessonKey($alias)===$canonical)$aliases[$alias]=$canonical;
   foreach($files as &$f)if(($f['key']??'')===$key){$f['key']=$canonical;$fileChanged=true;}unset($f);
   $log['ARCHIVE:'.bin2hex(random_bytes(12))]=['fromKey'=>$key,'at'=>date('c'),'by'=>$actor['name'],'movedTo'=>$canonical];
   unset($aliases[$key]);$aliasChanged=true;
  }
  $beforeFiles=$files;$beforeAliases=$aliases;
  foreach($files as $i=>$f)if(isset($aliases[$f['key']??''])&&canonicalLessonKey($f['key'])===$key)$files[$i]['key']=$key;
  placementArchiveKey($key,$maps,$files,$aliases,$log,$actor['name']);
  $fileChanged=$fileChanged||$beforeFiles!==$files;$aliasChanged=$aliasChanged||$beforeAliases!==$aliases;
 }
 foreach($maps as $name=>$map)$changes[$dir.'/'.$name]=$map;
 $changes[$dir.'/lesson_move_archive.json']=$log;
 if($fileChanged)$changes[$dir.'/student_attachments.json']=$files;
 if($aliasChanged)$changes[$dir.'/lesson_key_aliases.json']=$aliases;
 if($removed)$changes[$dir.'/edited_lessons.json']=placementMarkRemoved(readJsonStrict($dir.'/edited_lessons.json'),$removed);
}
}
