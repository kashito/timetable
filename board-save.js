// Optimistic board saves: replay only the user's changes against the latest state.
// The API still enforces the version, administrator rights and validation.
const canonical=v=>Array.isArray(v)?v.map(canonical):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v??null;
const same=(a,b)=>JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
const byId=rows=>new Map((rows||[]).map(r=>[r.id,r]));
const has=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
function mergeFields(base,draft,latest,conflicts,label,fields){
 const out={...latest};
 for(const key of fields||Object.keys({...base,...draft})){
  if(same(base[key],draft[key]))continue;
  if(!same(base[key],latest[key])&&!same(draft[key],latest[key]))conflicts.push(label+'：'+key);
  if(has(draft,key))out[key]=draft[key];else delete out[key];
 }
 return out;
}
function mergeRows(base,draft,latest,conflicts,normalize,fields){
 const b=byId(base),d=byId(draft),l=byId(latest),out=new Map(l);
 for(const [id,old] of b){
  const next=d.get(id),current=l.get(id);
  if(!next){
   if(current&&!same(normalize(old),normalize(current)))conflicts.push('削除する記事が別画面で変更されました');
   out.delete(id);continue;
  }
  const before=normalize(old),after=normalize(next);
  if(same(before,after))continue;
  if(!current){conflicts.push('編集する記事が別画面で削除されました');out.set(id,next);continue;}
  out.set(id,mergeFields(before,after,normalize(current),conflicts,'同じ記事',fields));
 }
 for(const [id,next] of d)if(!b.has(id)){
  const current=l.get(id);
  if(current&&!same(normalize(next),normalize(current)))conflicts.push('同じ記事が別画面で登録されました');
  if(!current||!same(normalize(next),normalize(current)))out.set(id,next);
 }
 const common=base.filter(r=>d.has(r.id)&&l.has(r.id)).map(r=>r.id),commonSet=new Set(common);
 const localOrder=draft.filter(r=>commonSet.has(r.id)).map(r=>r.id);
 const remoteOrder=latest.filter(r=>commonSet.has(r.id)).map(r=>r.id);
 const localReorder=!same(common,localOrder);
 if(localReorder&&!same(common,remoteOrder)&&!same(localOrder,remoteOrder))conflicts.push('並び順が別画面でも変更されました');
 // Keep remote-only additions and their positions; reorder only shared items.
 let order=latest.map(r=>r.id).filter(id=>out.has(id));
 if(localReorder){let i=0;order=order.map(id=>commonSet.has(id)?localOrder[i++]:id);}
 // Insert local-only new or restored rows next to their closest local predecessor.
 for(let i=0;i<draft.length;i++){
  const id=draft[i].id;if(!out.has(id)||order.includes(id))continue;
  const prev=draft.slice(0,i).reverse().find(r=>order.includes(r.id));
  const next=draft.slice(i+1).find(r=>order.includes(r.id));
  // A normal append follows all existing/remote additions.
  if(!next)order.push(id);
  else if(prev)order.splice(order.indexOf(prev.id)+1,0,id);
  else order.splice(order.indexOf(next.id),0,id);
 }
 return order.map(id=>out.get(id));
}
const dailyFields=['kind','visible','advanceNotice','displayStartAt','highlight','animation','time','target','place','instruction'];
const normalizeDaily=r=>({...r,kind:r.kind??'instruction',visible:r.visible!==false,advanceNotice:r.advanceNotice===true,displayStartAt:r.advanceNotice?r.displayStartAt||'':'',highlight:r.highlight===true,animation:r.animation||'none',time:r.time||'',target:r.target||'',place:r.place||'',instruction:r.instruction||''});
const slideFields=['kind','visible','title','body','seconds','imageSelection'];
function normalizeSlide(r){
 const {image,imageData,...rest}=r;
 return {...rest,kind:r.kind??'notice',title:(r.title||'').trim()||'案内',body:(r.body||'').trim(),visible:r.visible===true,seconds:Number(r.seconds),imageSelection:imageData?{imageData}:{image:image||null}};
}
function restoreSlide(r){if(!has(r,'imageSelection'))return r;const {imageSelection,...rest}=r;return {...rest,image:imageSelection.image||null,...(imageSelection.imageData?{imageData:imageSelection.imageData}:{})};}
const rotation=p=>({mainSeconds:p.mainSeconds,slides:(p.slides||[]).filter(s=>s.kind==='countdown').map(normalizeSlide)});
export function rebaseBoard(base,payload,latest,kind){
 const conflicts=[];
 if(!latest?.canEdit||latest.date!==base.date||(kind==='daily'?latest.boardId!==base.boardId:latest.board!==base.board))throw Error('編集権限または対象日を確認できません。入力は残しています。');
 const next={...payload,version:latest.version};
 if(kind==='daily'){
  next.rows=mergeRows(base.rows,payload.rows,latest.rows,conflicts,normalizeDaily,dailyFields);
  if(payload.settings){
   const normalize=s=>({...s,title:s.title==='今日の動き'?'掲示板':s.title==='青教室の指示'?'PC':s.title});
   next.settings=mergeFields(normalize(base.settings),normalize(payload.settings),normalize(latest.settings),conflicts,'掲示板の設定');
  }
 }else{
  next.slides=mergeRows(base.slides,payload.slides,latest.slides,conflicts,normalizeSlide,slideFields).map(restoreSlide);
  next.mainSeconds=mergeFields({mainSeconds:base.mainSeconds},{mainSeconds:payload.mainSeconds},{mainSeconds:latest.mainSeconds},conflicts,'表示時間').mainSeconds;
  // A stale notice-only edit must not restore an outdated shared rotation.
  if(payload.saveDefaults&&same(rotation(base),rotation(payload)))next.saveDefaults=false;
 }
 return {next,conflicts};
}
export async function saveBoardWithRebase(base,payload,send,read,kind,ask=globalThis.confirm){
 let current=base,next=payload,networkRetried=false;
 for(let attempt=0;attempt<5;attempt++){
  try{return await send(next);}
  catch(err){
   if(err.status!==409){
    if(!networkRetried&&(err.retryable||err.unconfirmedWrite)){networkRetried=true;continue;}
    throw err;
   }
   const latest=await read();
   const merged=rebaseBoard(current,next,latest,kind);
   if(merged.conflicts.length&&!ask('同じ内容が別の画面で変更されています。今回の入力・操作を優先して保存しますか？\n変更が重なっていない記事はそのまま残ります。')){
    throw Error('保存を中止しました。入力は残っています。');
   }
   current=latest;next=merged.next;
  }
 }
 throw Error('更新が続いています。入力は残っていますので、もう一度保存してください。');
}
