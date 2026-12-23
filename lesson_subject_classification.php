<?php
// Class-scoped tab labels and staff-only classification metadata.
require_once __DIR__.'/recording_context.php';
function lessonSubjectClassName($name){
 static $aliases=null;if($aliases===null)$aliases=readJsonStrict(__DIR__.'/data/directory_state.json')['classNameAliases']??[];$name=trim((string)$name);$seen=[];
 while(isset($aliases[$name])&&!isset($seen[$name])){$seen[$name]=true;$name=(string)$aliases[$name];}return $name;
}
function lessonSubjectValidLabel($value){
 if(!is_string($value))return '';
 $value=trim(str_replace("\xE3\x80\x80",' ',$value));
 return $value!==''&&strlen($value)<=90&&preg_match('/^[^\x00-\x1f\x7f|]{1,30}$/uD',$value)?$value:'';
}
function lessonSubjectKarteMap(){return readJsonStrict(__DIR__.'/data/lesson_records_karte_classification.php');}
function lessonSubjectSettingsFile(){return __DIR__.'/data/lesson_records_subject_settings.php';}
function lessonSubjectSettings($class,$all=null){
 $name=lessonSubjectClassName($class);$result=['renamed'=>[],'archived'=>[],'restored'=>[]];
 foreach($all??readJsonStrict(lessonSubjectSettingsFile()) as $entry){
  if(lessonSubjectClassName($entry['className']??'')!==$name)continue;
  foreach(array_keys($result) as $field)$result[$field]=array_replace($result[$field],$entry[$field]??[]);
 }
 return $result;
}
function lessonSubjectHidden($label,$settings){return isset($settings['archived'][$label])||isset($settings['renamed'][$label]);}
function lessonSubjectKarteLabel($key,$record,$map){
 $entry=$map[$key]??null;$class=lessonSubjectClassName($record['className']??'');
 // Alias-aware lookup permits moving a lesson while rejecting an unrelated class.
 if(!$entry)foreach($map as $old=>$candidate)if(canonicalLessonKey((string)$old)===$key&&lessonSubjectClassName($candidate['className']??'')===$class){$entry=$candidate;break;}
 return $entry&&lessonSubjectClassName($entry['className']??'')===$class?lessonSubjectValidLabel($entry['subject']??''):'';
}
function lessonSubjectClassificationContext($key){
 $c=recordingContext($key);$name=lessonSubjectClassName($c['className']);$context=$c['groupId']?$c['key']:($c['sources'][0]??$c['key']);$all=readJsonStrict(__DIR__.'/data/lesson_records_subjects.php');
 $scope=hash('sha256',$context);$lesson=$all[$scope]??[];
 if($lesson&&lessonSubjectClassName($lesson['className']??'')!==$name){$scope=hash('sha256',$context."\0".$c['className']);$lesson=$all[$scope]??[];}
 $subjects=array_values(array_filter(array_map(fn($v)=>lessonSubjectValidLabel($v['label']??''),$lesson['subjects']??[])));
 // Existing categorized class records remain accessible on later lessons.
 foreach(lessonSubjectKarteMap() as $entry)if(lessonSubjectClassName($entry['className']??'')===$name)$subjects[]=lessonSubjectValidLabel($entry['subject']??'');
 foreach(readJsonStrict(__DIR__.'/data/shared_notes.php')['notes']??[] as $entry)if(lessonSubjectClassName($entry['className']??'')===$name)$subjects[]=lessonSubjectValidLabel($entry['subjectTab']??'');
 if(is_file(__DIR__.'/homework_subject_data.php')){require_once __DIR__.'/homework_explanation.php';require_once __DIR__.'/homework_subject_data.php';if(function_exists('homeworkSubjectLabelsForClass'))$subjects=array_merge($subjects,homeworkSubjectLabelsForClass($name));}
 $settings=lessonSubjectSettings($name);
 $subjects=array_merge($subjects,array_values($settings['renamed']),array_keys($settings['restored']));
 $subjects=array_filter($subjects,fn($label)=>!lessonSubjectHidden($label,$settings));
 return ['className'=>$name,'key'=>$c['key'],'scope'=>$scope,'subjects'=>array_values(array_unique(array_filter($subjects)))];
}
