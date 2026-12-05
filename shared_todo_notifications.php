<?php
// The settings file and notification outcomes are server-side, never deployed as source.
const SN_TODO_NOTICE_URL = 'https://224236.com/2026summer/shared_todos.html?status=done';
function snNoticeSettings(){
 $path=__DIR__.'/data/shared_todo_notify.php';
 if(!is_file($path))return ['email'=>'','from'=>''];
 // An unreadable config must not block a teacher from completing their work.
 $raw=@file_get_contents($path);$data=is_string($raw)&&strncmp($raw,'<?php exit; ?>',14)===0?json_decode(substr($raw,14),true):null;
 return ['email'=>snNoticeAddress($data['email']??''),'from'=>snNoticeAddress($data['from']??'')];
}
function snNoticeAddress($value){
 if(!is_string($value))return '';
 $value=trim($value);
 return strlen($value)<=254 && preg_match('/^[A-Za-z0-9._+%-]+@[A-Za-z0-9.-]+$/D',$value) && filter_var($value,FILTER_VALIDATE_EMAIL)?$value:'';
}
function snNoticeSave($in){
 $config=[];
 foreach(['email','from'] as $field){
  $value=$in[$field]??null;$config[$field]=snNoticeAddress($value);
  if(!is_string($value)||(trim($value)!==''&&$config[$field]===''))staffFail('メールアドレスの形式を確認してください。',400);
 }
 $path=__DIR__.'/data/shared_todo_notify.php';
 // Keep the PHP suffix even on transient files and backups: never rely on
 // deploying Apache rules into the protected server-owned data directory.
 $tmp=__DIR__.'/data/.shared_todo_notify_'.bin2hex(random_bytes(12)).'.php';
 $body="<?php exit; ?>\n".json_encode($config);
 if(!safeDataBackup($path)||@file_put_contents($tmp,$body,LOCK_EX)!==strlen($body)||!@chmod($tmp,0600)||!@rename($tmp,$path)){
  @unlink($tmp);staffFail('通知設定を保存できませんでした。',500);
 }
 return $config;
}
function snNoticeSend($config,$at){
 if($config['email']==='')return 'disabled';
 $subject='=?UTF-8?B?'.base64_encode('【志学館・時間割】先生のToDoが完了しました').'?=';
 // Do not send class names, task text, individual names, or private IDs by email.
 $body="先生がToDoを完了しました。\n時刻：".date('Y/m/d H:i',strtotime($at))."\n\n管理者でログインして「完了済み」をご確認ください。\n".SN_TODO_NOTICE_URL."\n";
 $headers="MIME-Version: 1.0\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\nAuto-Submitted: auto-generated";
 try{
  if($config['from']!==''){
   $headers.="\r\nFrom: ".$config['from'];
   $ok=@mail($config['email'],$subject,chunk_split(base64_encode($body)),$headers,'-f'.$config['from']);
  }else $ok=@mail($config['email'],$subject,chunk_split(base64_encode($body)),$headers);
 }catch(Throwable $e){$ok=false;}
 return $ok?'accepted':'failed';
}
