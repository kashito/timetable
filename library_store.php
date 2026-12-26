<?php
// data_safety.php holds the write lock. Transient login grants need no backup history.
function saveLibraryGrants($entries){
  $file=__DIR__.'/data/library_access.php';
  $temp=$file.'.'.bin2hex(random_bytes(12)).'.php';
  $json=json_encode($entries);
  if($json===false)return false;
  $bytes="<?php exit; ?>\n".$json;
  if(@file_put_contents($temp,$bytes,LOCK_EX)!==strlen($bytes)||!@rename($temp,$file)){
    @unlink($temp);
    return false;
  }
  return true;
}
