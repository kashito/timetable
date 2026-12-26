<?php
require_once __DIR__.'/staff_security.php';
require_once __DIR__.'/library_store.php';
header('Cache-Control: private, no-store');
header('Content-Type: application/json; charset=utf-8');
if($_SERVER['REQUEST_METHOD']!=='POST')staffFail('POST required',405);
$input=json_decode(file_get_contents('php://input'),true);
$action=$input['action']??'';
$file=__DIR__.'/data/library_access.php';
$entries=readJsonStrict($file);
$now=time();
foreach($entries as $key=>$entry)if($entry['expires']<=$now)unset($entries[$key]);
function librarySave(){
  global $entries;
  if(!saveLibraryGrants($entries))staffFail('連携情報を保存できません',503);
}
function libraryReply($result){
  echo json_encode($result,JSON_UNESCAPED_UNICODE);
  exit;
}
if($action==='issue'){
  $staff=staffRequire();
  $state=$input['state']??'';
  if(!is_string($state)||!preg_match('/^[a-f0-9]{64}$/D',$state))staffFail('連携をやり直してください',400);
  $code=bin2hex(random_bytes(32));
  if(empty($_SESSION['libraryLogin']))$_SESSION['libraryLogin']=bin2hex(random_bytes(32));
  $entries[hash('sha256',$code)]=[
    'id'=>$staff['id'],'version'=>$_SESSION['staffVersion'],'login'=>$_SESSION['libraryLogin'],
    'until'=>$_SESSION['loginAt']+43200,'state'=>$state,'expires'=>$now+60
  ];
  librarySave();
  libraryReply(['code'=>$code]);
}
// Only the library server redeems the short-lived code. No browser CORS access.
$token=$input['token']??'';
if(!is_string($token)||!preg_match('/^[a-f0-9]{64}$/D',$token))staffFail('認証が必要です',401);
$key=hash('sha256',$token);
$entry=$entries[$key]??null;
if(!$entry||$entry['until']<=$now)staffFail('有効期限が切れました',401);
$account=staffAccounts()[$entry['id']]??null;
if(empty($account['active'])||!empty($account['mustChange'])||
   ($account['version']??1)!==$entry['version']||!in_array($account['role'],['admin','teacher'],true)){
  staffFail('利用権限がありません');
}
if($action==='exchange' && isset($entry['state']) && is_string($input['state']??null)
   && hash_equals($entry['state'],$input['state'])){
  unset($entries[$key],$entry['state']);
  $session=bin2hex(random_bytes(32));
  $entry['expires']=$entry['until'];
  $entries[hash('sha256',$session)]=$entry;
  librarySave();
  libraryReply(['session'=>$session,'expires'=>$entry['expires']]);
}
if($action==='revoke' && !isset($entry['state'])){
  unset($entries[$key]);
  librarySave();
  libraryReply(['ok'=>true]);
}
if($action==='check' && !isset($entry['state'])){
  libraryReply(['id'=>(string)$entry['id'],'name'=>$account['name']]);
}
staffFail('連携をやり直してください',401);
