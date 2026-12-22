<?php
// Staff-only metadata. The task itself and student projections are unchanged.
function homeworkSubjectFile(){return __DIR__.'/data/lesson_records_homework_subjects.php';}
function homeworkSubjectClass($class){
 $aliases=readJsonStrict(__DIR__.'/data/directory_state.json')['classNameAliases']??[];$seen=[];
 while(isset($aliases[$class])&&is_string($aliases[$class])&&!isset($seen[$class])){$seen[$class]=true;$class=$aliases[$class];}
 return $class;
}
function homeworkSubjectMap($class){
 $class=homeworkSubjectClass($class);$out=[];
 foreach(readJsonStrict(homeworkSubjectFile()) as $record)if(is_array($record)&&homeworkSubjectClass($record['className']??'')===$class){
  foreach($record['assignments']??[] as $id=>$value)if(is_string($value))$out[$id]=$value;
 }
 return $out;
}
function homeworkSubjectForItem($item,$map){
 foreach(array_merge([$item['id']],$item['aliases']??[]) as $id)if(isset($map[$id]))return $map[$id];
 return '';
}
function homeworkSubjectLabelsForClass($className){
 $map=homeworkSubjectMap($className);
 if(!$map)return [];
 $labels=[];
 foreach(homeworkSharedAssignments(true) as $item)if(empty($item['checked'])&&($label=homeworkSubjectForItem($item,$map))!=='')$labels[]=$label;
 return array_values(array_unique($labels));
}
function homeworkSubjectAssign($class,$item,$target,$expected){
 $id=$item['id'];$aliases=array_unique(array_merge([$id],$item['aliases']??[]));
 $canonical=homeworkSubjectClass($class);$all=readJsonStrict(homeworkSubjectFile());$current=homeworkSubjectForItem($item,homeworkSubjectMap($class));
 if($current!==$expected)staffFail('別の画面で分類が変更されました。宿題を再読み込みしてください。',409);
 if($current===$target)return true;
 foreach($all as &$entry)if(homeworkSubjectClass($entry['className']??'')===$canonical)foreach($aliases as $alias)unset($entry['assignments'][$alias]);unset($entry);
 $k=hash('sha256',$canonical);$all[$k]['className']=$canonical;
 if($target!=='')$all[$k]['assignments'][$id]=$target;
 return safeJsonWriteAtomic(homeworkSubjectFile(),$all);
}
