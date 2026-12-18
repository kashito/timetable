<?php
require_once __DIR__.'/staff_security.php';
if(($_SERVER['REQUEST_METHOD']??'GET')!=='GET') staffRequire(true);
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
require_once __DIR__.'/data_safety.php';

$dir=__DIR__.'/data';
$file=$dir.'/lesson_visibility.json';
if(!is_dir($dir) && !@mkdir($dir,0775,true) && !is_dir($dir)){
  http_response_code(500);
  echo json_encode(['ok'=>false,'error'=>'dataフォルダを作成できません'],JSON_UNESCAPED_UNICODE);
  exit;
}
function lv_read($file){
  if(!is_file($file)) return [];
  $j=readJsonStrict($file);
  $src=isset($j['hidden'])&&is_array($j['hidden'])?$j['hidden']:$j;
  $out=[];
  foreach($src as $v){if(!is_string($v))continue;$v=trim($v);if($v!==''&&!in_array($v,$out,true))$out[]=$v;}
  return $out;
}
if($_SERVER['REQUEST_METHOD']==='GET'){
  echo json_encode(['ok'=>true,'hidden'=>lv_read($file)],JSON_UNESCAPED_UNICODE);
  exit;
}
if($_SERVER['REQUEST_METHOD']!=='POST'){
  http_response_code(405);
  echo json_encode(['ok'=>false,'error'=>'Method not allowed'],JSON_UNESCAPED_UNICODE);
  exit;
}
$in=json_decode(file_get_contents('php://input'),true);
if(is_array($in)&&($in['action']??null)==='visibility'){
  $name=is_string($in['name']??null)?trim($in['name']):'';
  if($name===''||strlen($name)>300||!is_bool($in['hidden']??null))staffFail('クラス名と表示状態を確認してください。',400);
  $out=array_values(array_filter(lv_read($file),fn($v)=>$v!==$name));
  if($in['hidden'])$out[]=$name;
}else{
  if(!is_array($in)||!isset($in['hidden'])||!is_array($in['hidden']))staffFail('hidden配列が必要です',400);
  $out=[];
  foreach($in['hidden'] as $v){if(!is_string($v))continue;$v=trim($v);if($v!==''&&!in_array($v,$out,true))$out[]=$v;}
}
if(!safeJsonWriteAtomic($file,['hidden'=>$out,'updatedAt'=>date('c')])){
  http_response_code(500);
  echo json_encode(['ok'=>false,'error'=>'表示設定を保存できません'],JSON_UNESCAPED_UNICODE);
  exit;
}
echo json_encode(['ok'=>true,'hidden'=>$out],JSON_UNESCAPED_UNICODE);
