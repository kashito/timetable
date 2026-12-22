<?php
require_once __DIR__.'/lesson_subject_classification.php';
$actor=staffRequire();
header('Content-Type: application/json; charset=utf-8');header('Cache-Control: no-store, private');
$method=$_SERVER['REQUEST_METHOD']??'GET';if(!in_array($method,['GET','POST'],true))staffFail('Method not allowed',405);
$in=$method==='GET'?$_GET:json_decode(file_get_contents('php://input'),true);
if(!is_array($in)||!is_string($in['key']??null)||strlen($in['key'])>1200)staffFail('授業の指定を確認してください。',400);
$ctx=lessonSubjectClassificationContext($in['key']);
$all=groupRecordList(currentLessonEntries(readJsonStrict(__DIR__.'/data/lesson_records.json')));
$map=lessonSubjectKarteMap();$rows=[];
foreach($all as $key=>$r){
 if(lessonSubjectClassName($r['className']??'')!==$ctx['className']||trim((string)($r['memo']??''))===''||in_array(trim($r['memo']),['未定','入力不要'],true))continue;
 $rows[$key]=['key'=>$key,'memo'=>$r['memo'],'date'=>$r['date']??'','slot'=>$r['slot']??'','by'=>$r['editedBy']??$r['author']??'','subject'=>lessonSubjectKarteLabel($key,$r,$map),'revision'=>recordRevision($r),'current'=>$key===$ctx['key']];
}
if($method==='POST'){
 $target=$in['recordKey']??null;$dest=$in['subject']??null;$from=$in['from']??null;$revision=$in['revision']??null;
 if(!is_string($target)||!isset($rows[$target])||!is_string($dest)||!is_string($from)||!is_string($revision))staffFail('カルテを確認してください。',400);
 if($dest!==''&&!in_array($dest,$ctx['subjects'],true))staffFail('追加済みのタブを選んでください。',400);
 $item=$rows[$target];if($item['subject']!==$from||!hash_equals($item['revision'],$revision))staffFail('別の画面でカルテが変更されました。再読み込みして確認してください。',409);
 // Classify rather than copy, delete or rewrite the original record.
 $map[$target]=['className'=>$ctx['className'],'subject'=>$dest,'by'=>$actor['name'],'at'=>date('c')];
 if(!safeJsonWriteAtomic(__DIR__.'/data/lesson_records_karte_classification.php',$map))staffFail('カルテの分類を保存できませんでした。',500);
 $rows[$target]['subject']=$dest;
}
usort($rows,fn($a,$b)=>(int)$b['current']<=>(int)$a['current']?:strcmp($b['date'],$a['date'])?:strcmp($b['slot'],$a['slot']));
echo json_encode(['ok'=>true,'rows'=>array_values($rows)],JSON_UNESCAPED_UNICODE|JSON_INVALID_UTF8_SUBSTITUTE);
