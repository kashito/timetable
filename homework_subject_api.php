<?php
require_once __DIR__.'/api_response.php';
require_once __DIR__.'/recording_context.php';
require_once __DIR__.'/homework_explanation.php';
require_once __DIR__.'/homework_subject_data.php';
require_once __DIR__.'/lesson_subject_classification.php';
staffRequire();
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: private, no-store');
header('Vary: Cookie');
if(($_SERVER['REQUEST_METHOD']??'GET')!=='POST')staffFail('Method not allowed',405);
$in=json_decode(file_get_contents('php://input'),true);
if(!is_array($in))staffFail('入力内容を確認してください。',400);
foreach(['key'=>1200,'taskId'=>80,'subject'=>90,'expected'=>90] as $field=>$max)if(!is_string($in[$field]??null)||strlen($in[$field])>$max)staffFail('分類先を確認してください。',400);
$context=lessonSubjectClassificationContext($in['key']);
if($in['subject']!==''&&!in_array($in['subject'],$context['subjects'],true))staffFail('対象の科目タブがありません。詳細を開き直してください。',409);
$known=null;
$homework=recordingSharedHomework($in['key']);
foreach(array_merge($homework['items'],$homework['upcoming']) as $item)if($item['id']===$in['taskId']){$known=$item;break;}
if(!$known||!empty($known['checked'])||!empty($known['postponed']))staffFail('表示中の未完了の宿題を選んでください。',409);
if(!homeworkSubjectAssign($context['className'],$known,$in['subject'],$in['expected']))staffFail('宿題の分類を保存できませんでした。',500);
echo json_encode(['ok'=>true,'subject'=>$in['subject']],JSON_UNESCAPED_UNICODE);
