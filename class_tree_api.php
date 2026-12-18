<?php
require_once __DIR__.'/lesson_policy.php';
$method=$_SERVER['REQUEST_METHOD']??'GET';
staffRequire($method!=='GET');
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
$file=__DIR__.'/data/lesson_records_class_picker_categories.php';
$paths=readJsonStrict($file);
function classPickerReply($paths){
 echo json_encode(['ok'=>true,'paths'=>(object)$paths],JSON_UNESCAPED_UNICODE);exit;
}
if($method==='GET')classPickerReply($paths);
if($method!=='POST')staffFail('不明な操作です。',405);
$body=json_decode(file_get_contents('php://input'),true);
$name=is_string($body['name']??null)?trim($body['name']):'';
$path=$body['path']??null;
if($name===''||strlen($name)>300||!array_key_exists('path',is_array($body)?$body:[]))staffFail('クラスを確認してください。',400);
if($path!==null){
 if(!is_array($path)||array_values($path)!==$path||count($path)<1||count($path)>2)staffFail('分類名を確認してください。',400);
 foreach($path as &$label){
  if(!is_string($label)||strlen($label)>120||preg_match('/[\x00-\x1f\x7f]/',$label)||trim($label)==='')staffFail('分類名は改行なしで入力してください。',400);
  $label=trim($label);
 }
 unset($label);
}
$base=readJsonStrict(__DIR__.'/data/schedule_data.json');
$students=readJsonStrict(__DIR__.'/data/student_master.json',$base['students']??[]);
$exists=false;
foreach(array_merge($students,policyRows()) as $row){if(trim((string)($row['クラス']??''))===$name){$exists=true;break;}}
if(!$exists)staffFail('クラスが見つかりません。一覧を再読み込みしてください。',409);
if($path===null)unset($paths[$name]);else $paths[$name]=$path;
if(!safeJsonWriteAtomic($file,$paths))staffFail('分類の保存に失敗しました。',500);
classPickerReply($paths);
