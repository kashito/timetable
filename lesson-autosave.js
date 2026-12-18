(()=>{
'use strict';
function create({active, changed, save, status=()=>{}}){
 let timer=0,running=null,requeue=false,enabled=true;
 const cancel=()=>{clearTimeout(timer);timer=0;requeue=false;};
 function schedule(delay=650){if(!enabled||!active())return;clearTimeout(timer);timer=setTimeout(()=>{timer=0;void flush();},delay);}
 async function flush(){
  if(!enabled||!active())return false;
  if(running){requeue=true;return running;}
  clearTimeout(timer);timer=0;
  if(!changed())return true;
  running=(async()=>{
   try{status('自動保存中…');await save();if(enabled&&active())status('自動保存しました');return true;}
   catch(error){if(enabled&&active())status('自動保存できませんでした。入力は残っています。'+(error?.message||''));return false;}
  })();
  const ok=await running;running=null;
  if(requeue&&ok&&enabled){requeue=false;schedule(0);}else requeue=false;
  return ok;
 }
 return {schedule,flush,async saveNow(){if(running&&!await running)return false;return flush();},cancel,async wait(){cancel();if(running)await running;cancel();},stop(){enabled=false;cancel();}};
}
function watch(root,selector,change){
 const handle=e=>{
  if(!e.target.matches(selector)||e.isComposing||e.target.closest('.homework-item-editor')&&e.target.matches('.homework-item-text'))return;
  change(e,e.type==='change'&&e.target.matches('select,input[type=checkbox]')?0:650);
 };
 root.addEventListener('input',handle);
 root.addEventListener('change',handle);
 root.addEventListener('compositionend',handle);
 return ()=>{for(const type of ['input','change','compositionend'])root.removeEventListener(type,handle);};
}
window.LessonAutosave={create,watch};
})();
