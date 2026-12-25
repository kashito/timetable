<?php
require_once __DIR__.'/api_response.php';
function snRespond($value,$flags=JSON_UNESCAPED_UNICODE){
 $json=json_encode($value,$flags);if($json===false)throw new RuntimeException('Shared-note response encoding failed');echo $json;
}
try {
require_once __DIR__.'/lesson_policy.php';$actor=staffRequire();header('Content-Type: application/json; charset=utf-8');header('Cache-Control: private, no-store');
$file=__DIR__.'/data/shared_notes.php';$data=readJsonStrict($file,['notes'=>[]]);if(!isset($data['notes'])||!is_array($data['notes']))dataError('先生共有メモの形式を確認してください。上書きせず停止しました。');
$directory=readJsonStrict(__DIR__.'/data/directory_state.json');
function snClass($s){global $directory;$seen=[];while(isset($directory['classNameAliases'][$s])&&!isset($seen[$s])){$seen[$s]=true;$s=$directory['classNameAliases'][$s];}return $s;}
function snVersion($r){unset($r['reads'],$r['todoNotice']);return hash('sha256',json_encode($r,JSON_UNESCAPED_UNICODE));}
function snText($in,$k,$max,$required=true){$s=$in[$k]??'';if(!is_string($s)||strlen($s)>$max||($required&&trim($s)===''))staffFail('入力内容・文字数を確認してください。',400);return trim($s);}
function snProjection($r){global $actor;unset($r['requestId'],$r['requestHash']);$r['version']=snVersion($r);if($actor['role']!=='admin')unset($r['todoNotice']);return snExtraProjection($r);}
require_once __DIR__.'/shared_notes_data.php';
require_once __DIR__.'/shared_todo_notifications.php';
if(isset($_GET['todoNoticeSettings'])){
 if($actor['role']!=='admin')staffFail('管理者のみ操作できます。');
 if($_SERVER['REQUEST_METHOD']==='GET')$settings=snNoticeSettings();
 elseif($_SERVER['REQUEST_METHOD']==='POST'){
  $input=json_decode(file_get_contents('php://input'),true);
  if(!is_array($input))staffFail('入力形式を確認してください。',400);
  $settings=snNoticeSave($input);
 }else staffFail('Method not allowed',405);
 snRespond(['ok'=>true,'settings'=>$settings]);exit;
}
if($_SERVER['REQUEST_METHOD']==='GET'&&isset($_GET['timeline'])){snRespond(['ok'=>true,'notes'=>snTimeline(),'classNameAliases'=>(object)($directory['classNameAliases']??[])]);exit;}
// Dedicated assigned-ToDo projection; do not widen this using a client-supplied staff ID.
if($_SERVER['REQUEST_METHOD']==='GET'&&isset($_GET['todos'])){
 $scope=(string)($_GET['scope']??'mine');
 if(!in_array($scope,['mine','all'],true))staffFail('表示対象を確認してください。',400);
 if($scope==='all'&&$actor['role']!=='admin')staffFail('全担当のTODOは管理者のみ確認できます。',403);
 $countOnly=isset($_GET['countOnly']);$items=snTodoInbox($scope,!$countOnly);
 $pending=count(array_filter($items,fn($r)=>empty($r['done'])));
 $staff=$actor['role']==='admin'?snStaff():array_values(array_filter(snStaff(),fn($u)=>$u['id']===$actor['id']));
 snRespond(['ok'=>true,'scope'=>$scope,'items'=>$countOnly?[]:$items,'pending'=>$pending,'staff'=>$countOnly?[]:$staff]);exit;
}
if($_SERVER['REQUEST_METHOD']==='GET'&&isset($_GET['inbox'])){$items=snInbox();$unread=count(array_filter($items,fn($r)=>$r['unread']));$pending=count(array_filter($items,fn($r)=>$r['mine']&&$r['todo']&&empty($r['done'])));snRespond(['ok'=>true,'items'=>isset($_GET['countOnly'])?[]:$items,'unread'=>$unread,'pending'=>$pending,'staff'=>isset($_GET['countOnly'])?[]:snStaff()]);exit;}
if($_SERVER['REQUEST_METHOD']==='GET'&&isset($_GET['summary'])){$out=[];foreach($data['notes'] as $r){if(!empty($r['done']))continue;$cls=snClass($r['className']);$out[$cls]=($out[$cls]??0)+1;}snRespond(['ok'=>true,'counts'=>(object)$out],JSON_UNESCAPED_UNICODE);exit;}
$in=$_SERVER['REQUEST_METHOD']==='GET'?$_GET:json_decode(file_get_contents('php://input'),true);if(!is_array($in))staffFail('入力形式を確認してください。',400);
$class=snClass(snText($in,'className',600));$exists=false;foreach(policyRows() as $r)if(snClass($r['クラス']??'')===$class){$exists=true;break;}
if(!$exists){$base=readJsonStrict(__DIR__.'/data/schedule_data.json');foreach(readJsonStrict(__DIR__.'/data/student_master.json',$base['students']??[]) as $r)if(snClass($r['クラス']??'')===$class){$exists=true;break;}}
if(!$exists)foreach($data['notes'] as $note)if(snClass($note['className'])===$class){$exists=true;break;}
if(!$exists)staffFail('クラスが見つかりません。詳細を開き直してください。',404);
// Older shared text is exposed as a virtual note; it is never overwritten or assigned a guessed author/time.
$legacy=[];$states=readJsonStrict(__DIR__.'/data/class_state.json');$memos=readJsonStrict(__DIR__.'/data/class_memos.json');
foreach($states as $key=>$st)if(strpos((string)$key,'__CLASS_MEMO__|')===0&&snClass(substr($key,15))===$class){$text=trim((string)($st['teacherMemo']??''));if($text!=='')$legacy[$text]=true;}
foreach($memos as $key=>$v)if(snClass((string)$key)===$class&&is_string($v)&&trim($v)!=='')$legacy[trim($v)]=true;
$virtual=[];foreach(array_keys($legacy) as $text){$text=(string)$text;$id='legacy_'.hash('sha256',$class.'|'.$text);$already=false;foreach($data['notes'] as $n)if(!empty($n['legacy'])&&snClass($n['className'])===$class&&($n['legacyOriginal']??$n['text'])===$text){$already=true;break;}if(!$already)$virtual[$id]=['id'=>$id,'className'=>$class,'text'=>$text,'legacy'=>true,'author'=>null,'authorId'=>null,'createdAt'=>null,'done'=>false,'completionHistory'=>[]];}
function snList(){global $data,$virtual,$class;$out=[];foreach(array_merge($virtual,$data['notes']) as $r)if(snClass($r['className'])===$class)$out[]=snProjection($r);usort($out,fn($a,$b)=>(int)$a['done']<=>(int)$b['done']?:strcmp($b['createdAt']??'',$a['createdAt']??'')?:strcmp($b['id'],$a['id']));return $out;}
if($_SERVER['REQUEST_METHOD']==='GET'){snRespond(['ok'=>true,'className'=>$class,'notes'=>snList(),'staff'=>snStaff(),'classRecipients'=>snClassRecipients($class)],JSON_UNESCAPED_UNICODE);exit;}
if($_SERVER['REQUEST_METHOD']!=='POST')staffFail('Method not allowed',405);
$action=snText($in,'action',20);$now=date('c');
if($action==='post'){
 $text=snText($in,'text',30000);$requestId=snText($in,'requestId',80);if(!preg_match('/^[a-zA-Z0-9_-]{16,80}$/',$requestId))staffFail('詳細を開き直してください。',400);$todo=$in['todo']??false;if(!is_bool($todo))staffFail('TODOの状態を確認してください。',400);$hash=hash('sha256',$class.'|'.$text.($todo?'|TODO|'.json_encode($in['assigneeIds']??null):''));
 foreach($data['notes'] as $n)if(($n['requestId']??'')===$requestId&&($n['authorId']??'')===$actor['id']){if(($n['requestHash']??'')!==$hash)staffFail('前の発言は保存済みです。一覧を確認してください。入力は残しています。',409);snRespond(['ok'=>true,'notes'=>snList(),'duplicate'=>true],JSON_UNESCAPED_UNICODE);exit;}
 $targets=$todo?snTargets($in,$class):snClassRecipients($class);$id=bin2hex(random_bytes(12));$data['notes'][$id]=['id'=>$id,'className'=>$class,'text'=>$text,'author'=>$actor['name'],'authorId'=>$actor['id'],'createdAt'=>$now,'done'=>false,'todo'=>$todo,'recipientIds'=>$targets,'recipientNames'=>snRecipientNames($targets),'reads'=>[$actor['id']=>$now],'completionHistory'=>[],'requestId'=>$requestId,'requestHash'=>$hash];
}elseif($action==='classify'){
 $id=snText($in,'id',80);$r=$data['notes'][$id]??$virtual[$id]??null;
 if(!$r||snClass($r['className'])!==$class)staffFail('このクラスの共有メモが見つかりません。',404);
 if(!empty($r['todo'])&&!snCanManage($r))staffFail('投稿者または管理者がTODOのタブを変更できます。',403);
 if(!hash_equals(snVersion($r),snText($in,'version',64)))staffFail('共有メモが更新されました。再読み込みしてください。',409);
 $label=snText($in,'subjectTab',90,false);
 require_once __DIR__.'/lesson_subject_classification.php';
 $context=lessonSubjectClassificationContext(snText($in,'lessonKey',1200));
 if(snClass($context['className'])!==$class)staffFail('この授業と共有メモのクラスが一致しません。',403);
 if($label!==''&&!in_array($label,$context['subjects'],true))staffFail('この授業にその科目タブはありません。',400);
 if($label==='')unset($r['subjectTab']);else $r['subjectTab']=$label;
 $data['notes'][$id]=$r;unset($virtual[$id]);
}elseif($action==='editTodo'||$action==='editNote'){
 if($actor['role']!=='admin')staffFail('先生への連絡・TODOを編集できるのは管理者のみです。',403);
 $id=snText($in,'id',80);$r=$data['notes'][$id]??$virtual[$id]??null;
 $todo=$action==='editTodo';
 if(!$r||(!empty($r['todo']))!==$todo||snClass($r['className'])!==$class)staffFail('対象の連絡またはTODOが見つかりません。',404);
 if(!hash_equals(snProjection($r)['version'],snText($in,'version',64)))staffFail('別の画面で更新されています。入力内容を控えて一覧を再読み込みしてください。',409);
 $text=snText($in,'text',30000);
 if(preg_match('//u',$text)!==1)staffFail('入力内容を確認してください。',400);
 $changed=$r['text']!==$text;
 if(array_key_exists('assigneeIds',$in)){
  if(!$todo||!empty($r['done']))staffFail('担当の変更は未完了のTODOで行ってください。',400);
  $targets=snTargets($in,$class);
  if($targets!==($r['recipientIds']??[])){
   $r['recipientIds']=$targets;$r['recipientNames']=snRecipientNames($targets);
   $r['reads']=[$actor['id']=>$now];
   $r['assignmentHistory'][]=['todo'=>true,'assigneeIds'=>$targets,'at'=>$now,'by'=>$actor['name'],'byId'=>$actor['id']];
   $changed=true;
  }
 }
 if($changed){
  if(!empty($r['legacy'])&&!isset($r['legacyOriginal']))$r['legacyOriginal']=$r['text'];
  $r['text']=$text;$r['editedAt']=$now;
  $data['notes'][$id]=$r;unset($virtual[$id]);
  if(!safeJsonWriteAtomic($file,$data))staffFail('編集を保存できませんでした。入力は残しています。',500);
 }
 $note=snProjection($r);$note['className']=$class;
 if(!empty($in['includeList']))snRespond(['ok'=>true,'changed'=>$changed,'notes'=>snList()]);
 else snRespond(['ok'=>true,'changed'=>$changed,'note'=>$note]);
 exit;
}elseif($action==='done'){
 $id=snText($in,'id',80);$r=$data['notes'][$id]??$virtual[$id]??null;if(!$r||snClass($r['className'])!==$class)staffFail('共有メモが見つかりません。',404);$done=$in['done']??null;if(!is_bool($done))staffFail('完了状態を確認してください。',400);
 if(!empty($r['todo'])&&!snExtraProjection($r)['canComplete'])staffFail('このTODOの担当者または管理者が完了を操作できます。');
 if($r['done']===$done){snRespond(['ok'=>true,'notes'=>snList()],JSON_UNESCAPED_UNICODE);exit;}
 if(!hash_equals(snProjection($r)['version'],snText($in,'version',64)))staffFail('完了状態が更新されました。再読み込みして確認してください。',409);
 $r['done']=$done;$r['completionHistory'][]=['done'=>$done,'at'=>$now,'by'=>$actor['name'],'byId'=>$actor['id']];$r['doneAt']=$done?$now:null;$r['doneBy']=$done?$actor['name']:null;
 unset($r['todoNotice']);
 // The existing exclusive lock makes duplicate clicks and concurrent completions idempotent.
 if($done&&!empty($r['todo'])&&$actor['role']!=='admin'){
  $noticeConfig=snNoticeSettings();
  $r['todoNotice']=['status'=>$noticeConfig['email']!==''?'unknown':'disabled','at'=>$now];
 }
 $data['notes'][$id]=$r;unset($virtual[$id]);
}elseif($action==='read'||$action==='todo'){
 $id=snText($in,'id',80);$r=$data['notes'][$id]??$virtual[$id]??null;if(!$r||snClass($r['className'])!==$class)staffFail('共有メモが見つかりません。',404);
 if($action==='read'){if(!snMine($r))staffFail('自分宛てのメモを確認してください。');$r['reads'][$actor['id']]=$now;}
 else{if(!snCanManage($r))staffFail('投稿者または管理者がTODOを設定できます。');if(!empty($r['done']))staffFail('先に未完了・再表示に戻してください。',409);if(!hash_equals(snProjection($r)['version'],snText($in,'version',64)))staffFail('メモが更新されています。再読み込みしてください。',409);$todo=$in['todo']??null;if(!is_bool($todo))staffFail('TODOの状態を確認してください。',400);$targets=$todo?snTargets($in,$class):snClassRecipients($class);$r['todo']=$todo;$r['recipientIds']=$targets;$r['recipientNames']=snRecipientNames($targets);$r['reads']=[$actor['id']=>$now];$r['assignmentHistory'][]=['todo'=>$todo,'assigneeIds'=>$targets,'at'=>$now,'by'=>$actor['name'],'byId'=>$actor['id']];}
 $data['notes'][$id]=$r;unset($virtual[$id]);
}else staffFail('不明な操作です。',400);
if(!safeJsonWriteAtomic($file,$data))staffFail('共有メモを保存できませんでした。入力は残しています。',500);
if(isset($noticeConfig)&&$noticeConfig['email']!==''){
 // The Local MTA accepts or rejects; it cannot confirm inbox delivery. Never
 // roll back a completed task or resend an ambiguous attempt automatically.
 $noticeStatus=snNoticeSend($noticeConfig,$now);
 $data['notes'][$id]['todoNotice']['status']=$noticeStatus;
 try{
  if(!safeJsonWriteAtomic($file,$data))$data['notes'][$id]['todoNotice']['status']='unknown';
 }catch(Throwable $e){$data['notes'][$id]['todoNotice']['status']='unknown';}
}

snRespond(['ok'=>true,'notes'=>snList()],JSON_UNESCAPED_UNICODE);

}catch(Throwable $e){
 error_log('[shared_notes_api] '.get_class($e).' at '.basename($e->getFile()).':'.$e->getLine());
 http_response_code(500);header('Content-Type: application/json; charset=utf-8');header('Cache-Control: no-store');
 snRespond(['ok'=>false,'error'=>(($_SERVER['REQUEST_METHOD']??'GET')==='GET'?'共有メモを読み込めませんでした。':'共有メモの保存結果を確認できませんでした。').'入力を残して「共有メモを再読み込み」を押してください。繰り返す場合は管理者にお知らせください。（SN_SERVER）']);
}
