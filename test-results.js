(()=>{'use strict';
const $=id=>document.getElementById(id),esc=s=>Workspace.esc(s),params=new URLSearchParams(location.search),key=params.get('key')||'',testId=params.get('test')||'';
const labels={reported:'結果入力済み',unreported:'未報告',exempt:'免除',ungraded:'未採点'};
const state=(r,n)=>r.statuses?.[n]||(r.scores[n]===null?'ungraded':'reported');
const partial=(r,n)=>r.partialScores?.[n]||0;
const scoreValue=(r,n)=>r.scores[n]+(partial(r,n)?'-'+partial(r,n):'');
const rateText=(r,n)=>Math.round(r.scores[n]/r.total*100)+'%'+(partial(r,n)?'（'+Math.round((r.scores[n]+partial(r,n))/r.total*100)+'%）':'');
const scoreText=(r,n)=>state(r,n)==='reported'?scoreValue(r,n)+' / '+r.total+'問':labels[state(r,n)];
function parseScore(value,total){const text=value.normalize('NFKC').trim();if(!text)return {score:null,partial:0};const match=text.match(/^(\d+)\s*(?:-\s*(\d+))?$/);if(!match)return {error:'正解数、または正解数-△数（例：15-3）で入力してください。'};const score=Number(match[1]),partial=Number(match[2]||0);return Number.isSafeInteger(score)&&Number.isSafeInteger(partial)&&score+partial<=total?{score,partial}:{error:'正解数と△数の合計を問題数以下にしてください。'};}
let data=null,loading=false,newOpened=false;
async function load(){if(loading)return;loading=true;try{
 await Workspace.refresh();data=await Workspace.api('test_results_api.php'+(key?'?key='+encodeURIComponent(key):''));$('testNew').hidden=!data.context;
 $('testContext').textContent=data.context?`${data.context.date} ${data.context.slots} ${data.context.className} ／ 複数のテストを登録できます。`:'生徒ごとの結果を確認・入力できます。新しいテストは授業のカルテ付近から登録してください。';
 let back=$('testLesson');if(!back){back=document.createElement('a');back.id='testLesson';back.className='ws-button';back.textContent='授業の詳細に戻る';$('testNew').after(back);}back.hidden=!data.context;
 if(data.context){const c=data.context;back.href=c.groupId?'lesson_group.html?v=20260916-r53&id='+encodeURIComponent(c.groupId):'teacher2026summer_vertical.html?'+new URLSearchParams({teacher:c.teacher||'',date:c.date,openKey:c.key});}
 draw();$('testMessage').textContent='';if(testId){const selected=data.items.find(r=>r.id===testId);$('testContext').textContent=selected?'共有リンクのテスト結果を表示しています。':'このテスト結果は見つかりません。';}if(params.get('new')==='1'&&!newOpened&&!testId&&data.context){newOpened=true;await edit(null);}
 }catch(e){$('testMessage').textContent=e.message;}finally{loading=false;}}
function scoreNames(r){const direction=document.getElementById('testScoreOrder')?.value||'desc';return Object.keys(r.scores).filter(n=>!Workspace.withdrawnStudent(n)).sort((a,b)=>{if(direction==='name')return a.localeCompare(b,'ja');const aValid=state(r,a)==='reported',bValid=state(r,b)==='reported';if(aValid!==bValid)return aValid?-1:1;return (aValid?(direction==='asc'?1:-1)*(r.scores[a]-r.scores[b]):0)||a.localeCompare(b,'ja');});}
const selected={student:'',lesson:''};
function filterButton(type,value){
 if(!value)return '';
 return `<button type="button" class="test-filter-name" data-filter="${type}" aria-label="${type==='student'?'生徒':'授業'}：${esc(value)}で絞り込む">${esc(value)}</button>`;
}
function applyFilter(type,value){
 selected[type]=value;
 draw();
 const controls=$('testSelections');
 (controls.querySelector('[data-clear="'+type+'"]')||controls.querySelector('button')||$('testSearch')).focus({preventScroll:true});
 $('testSearch').closest('section').scrollIntoView({block:'nearest'});
}
$('testSelections').onclick=e=>{
 const button=e.target.closest('[data-clear]');
 if(button)applyFilter(button.dataset.clear,'');
};
const matching=n=>!selected.student||n===selected.student;
function draw(){if(!data)return;
 const chips=$('testSelections');
 chips.replaceChildren();
 for(const [type,name] of Object.entries(selected)){
  if(!name)continue;
  const button=document.createElement('button');
  button.type='button';button.className='ws-button';
  button.dataset.clear=type;
  button.textContent=(type==='student'?'生徒：':'授業：')+name+' ×';
  button.setAttribute('aria-label',name+'の絞り込みを解除');
  chips.append(button);
 }
 chips.hidden=!chips.childElementCount;
 const q=$('testSearch').value.trim().toLocaleLowerCase(),pending=$('testPending').checked;
 const pendingCount=r=>(r.pendingStudents||[]).filter(n=>matching(n)&&!Workspace.withdrawnStudent(n)).length;
 const rows=data.items.filter(r=>(!selected.lesson||r.className===selected.lesson)&&
  (!selected.student||(!Workspace.withdrawnStudent(selected.student)&&Object.prototype.hasOwnProperty.call(r.scores,selected.student)))&&(!testId||r.id===testId)&&(!r.archived||$('testHidden').checked||!!testId)&&(!pending||pendingCount(r))&&(!$('testFrom').value||r.date>=$('testFrom').value)&&(!$('testUntil').value||r.date<=$('testUntil').value)&&(!q||[r.name,r.className,...Object.keys(r.scores).filter(n=>!Workspace.withdrawnStudent(n))].join(' ').toLocaleLowerCase().includes(q)));
 $('testCount').textContent=rows.length+'件のテスト'+(pending?' ／ 未報告 '+rows.reduce((n,r)=>n+pendingCount(r),0)+'件':'');
 $('testList').innerHTML=rows.map(r=>`<article class="test-card ${r.archived?'is-archived':''}" data-test="${r.id}"><header><div><p class="test-meta">${esc(r.date)} ${esc(r.slots)} · ${filterButton('lesson',r.className)}</p><h2>${esc(r.name)} ${r.archived?'（非表示）':''}</h2></div><div><button type="button" class="ws-button" data-copy>結果をコピー</button><button type="button" class="ws-button" data-edit>結果を記録・修正</button>${data.canArchive?`<button type="button" class="ws-button" data-archive>${r.archived?'再表示':'非表示'}</button>`:''}</div></header><div class="test-scores">${scoreNames(r).filter(n=>matching(n)&&(!pending||r.pendingStudents.includes(n))).map(n=>`<div class="test-score" data-status="${state(r,n)}"><span>${filterButton('student',n)}</span><strong>${esc(scoreText(r,n))}${state(r,n)==='reported'?'<small>正答率 '+rateText(r,n)+'</small>':''}</strong>${r.pendingStudents?.includes(n)?`<button type="button" class="ws-button" data-student="${esc(n)}">結果を入力</button>`:''}</div>`).join('')||'<p>結果は未記録です。</p>'}</div>${r.note?'<p class="test-note">'+esc(r.note)+'</p>':''}<p class="test-meta">記録：${esc(r.updatedBy)} · ${esc(new Date(r.updatedAt).toLocaleString('ja-JP'))}</p>${r.history?.length?'<details class="test-history"><summary>変更履歴 '+r.history.length+'件</summary>'+r.history.map(h=>'<p>'+esc(h.by)+' · '+esc(h.at)+'</p>'+(h.previous?'<pre>'+esc(h.previous.name)+'\n'+esc(Object.keys(h.previous.scores).filter(n=>matching(n)&&!Workspace.withdrawnStudent(n)).map(n=>n+'：'+scoreText(h.previous,n)).join('\n'))+'</pre>':'')).join('')+'</details>':''}</article>`).join('')||'<p>条件に合うテスト結果はありません。</p>';
}
function resultText(r){const url=new URL('test_results.html',location.href);url.searchParams.set('test',r.id);return ['【テスト結果】'+r.name,r.date+' '+r.slots+' '+r.className,...scoreNames(r).map(n=>n+'：'+scoreText(r,n)+(state(r,n)==='reported'?' 正答率 '+rateText(r,n):'')),'結果の詳細：'+url.href].join('\n');}
async function copyResult(r){const text=resultText(r);try{await navigator.clipboard.writeText(text);$('testMessage').textContent='結果とリンクをコピーしました。授業のカルテに貼り付けて保存してください。';}catch{const d=document.createElement('dialog');d.className='test-dialog';d.setAttribute('aria-label','結果をコピー');d.innerHTML='<header><h2>結果をコピー</h2><button class="ws-button" type="button">閉じる</button></header><div class="test-edit-body"><p>下の内容をコピーして、授業のカルテに貼り付けてください。</p><textarea readonly rows="12" aria-label="コピーするテスト結果" style="width:100%"></textarea></div>';d.querySelector('textarea').value=text;d.querySelector('button').onclick=()=>d.close();d.onclose=()=>d.remove();document.body.append(d);d.showModal();d.querySelector('textarea').select();}}
async function edit(item,student=''){
 let context=data.context;try{if(!context||(item&&context.key!==item.key))context=(await Workspace.api('test_results_api.php?key='+encodeURIComponent(item.key))).context;}catch(e){$('testMessage').textContent=e.message;return;}if(!context)return;
 const d=document.createElement('dialog');d.className='test-dialog';d.setAttribute('aria-label','テスト結果を記録');const names=[...new Set([...context.students,...Object.keys(item?.scores||{})])].filter(n=>!Workspace.withdrawnStudent(n));let dirty=false,busy=false,requestId=crypto.randomUUID().replaceAll('-','');
 d.innerHTML=`<form><header><h2>${item?'テスト結果を修正':'成績・テスト結果入力'}</h2><button type="button" class="ws-button" data-close>閉じる</button></header><div class="test-edit-body ws-form"><p>${esc(context.date)} ${esc(context.className)}</p><label>テスト名（必須）<input name="name" required maxlength="200" value="${esc(item?.name||'')}" placeholder="例：英単語 第3回"></label><label>問題数（必須）<input name="total" type="number" min="1" max="100000" step="1" required value="${item?.total||''}"></label><p>正解数を直接入力できます。△がある場合は「15-3」のように正解数-△数を入力してください。0問正解は「0」、空欄は未採点です。欠席などで結果がない場合は「未報告」、受けなくてよい場合は「免除」を選べます。</p><p class="test-help">「未報告」は生徒の予定表にも案内します。「未採点」は採点待ちで、生徒への未報告の案内は表示しません。</p>${names.map((n,i)=>{const v=item&&Object.hasOwn(item.scores,n)?state(item,n):'ungraded';return `<div class="test-score-input"><strong>${esc(n)}</strong><select data-status="${i}" aria-label="${esc(n)}の報告状態">${Object.entries(labels).map(([value,label])=>`<option value="${value}" ${v===value?'selected':''}>${label}</option>`).join('')}</select><label><input type="text" inputmode="text" data-score="${i}" maxlength="30" placeholder="15 または 15-3" value="${item?.scores[n]!=null?scoreValue(item,n):''}" aria-label="${esc(n)}の正解数"> 正解数-△数</label></div>`;}).join('')}<label>補足<textarea name="note" rows="3" maxlength="4000">${esc(item?.note||'')}</textarea></label></div><footer><span role="status"></span><button class="ws-button primary" type="submit">結果を保存</button></footer></form>`;
 document.body.append(d);const form=d.querySelector('form'),message=d.querySelector('[role=status]');
 const limits=()=>d.querySelectorAll('[data-score]').forEach(e=>{const status=d.querySelector(`[data-status="${e.dataset.score}"]`).value;e.disabled=busy;e.required=status==='reported';const parsed=parseScore(e.value,Number(form.elements.total.value)||100000);e.setCustomValidity(parsed.error||'');});limits();
 const changed=event=>{dirty=true;requestId=crypto.randomUUID().replaceAll('-','');const e=event.target;if(e.matches('[data-score]')){const status=d.querySelector(`[data-status="${e.dataset.score}"]`);if(e.value.trim())status.value='reported';else if(status.value==='reported')status.value='ungraded';}else if(e.matches('[data-status]')&&e.value!=='reported')d.querySelector(`[data-score="${e.dataset.status}"]`).value='';limits();};form.oninput=changed;form.onchange=changed;
 const close=()=>{if(!busy&&(!dirty||confirm('未保存の入力を閉じますか？')))d.close();};d.querySelector('[data-close]').onclick=close;d.oncancel=e=>{e.preventDefault();close();};d.onclose=()=>d.remove();
 form.onsubmit=async e=>{e.preventDefault();if(busy)return;limits();if(!form.reportValidity())return;busy=true;message.textContent='保存中…';d.querySelectorAll('button,input,textarea,select').forEach(x=>x.disabled=true);const scores={},statuses={},partialScores={};d.querySelectorAll('[data-score]').forEach(el=>{const n=names[+el.dataset.score],status=d.querySelector(`[data-status="${el.dataset.score}"]`).value;statuses[n]=status;const parsed=parseScore(el.value,Number(form.elements.total.value));scores[n]=status==='reported'?parsed.score:null;partialScores[n]=status==='reported'?parsed.partial:0;});
 try{await Workspace.api('test_results_api.php',{action:'save',key:context.key,id:item?.id||'',version:item?.version||'',name:form.elements.name.value,total:Number(form.elements.total.value),scores,statuses,partialScores,note:form.elements.note.value,requestId});dirty=false;d.close();await load();}catch(err){message.textContent=err.message;}finally{busy=false;d.querySelectorAll('button,input,textarea,select').forEach(x=>x.disabled=false);limits();}};
 d.showModal();const i=names.indexOf(student);if(i>=0){const field=d.querySelector(`[data-score="${i}"]`);field.focus();field.closest('.test-score-input').scrollIntoView({block:'center'});}else form.elements.name.focus();
}
$('testPending').checked=params.get('pending')==='1';$('testNew').onclick=()=>edit(null);$('testReload').onclick=load;
for(const id of ['testSearch','testFrom','testUntil','testHidden','testPending','testScoreOrder'])$(id).oninput=draw;
$('testList').onclick=async e=>{const card=e.target.closest('[data-test]'),item=data?.items.find(r=>r.id===card?.dataset.test);if(!item)return;
 const filter=e.target.closest('[data-filter]');
 if(filter){
  const type=filter.dataset.filter;
  applyFilter(type,type==='student'?filter.textContent:item.className);
  return;
 }
 if(e.target.closest('[data-copy]')){await copyResult(item);return;}const entry=e.target.closest('[data-student]');if(entry)edit(item,entry.dataset.student);else if(e.target.closest('[data-edit]'))edit(item);
 if(e.target.closest('[data-archive]')){if(!confirm(item.name+'を'+(item.archived?'再表示':'非表示')+'にしますか？記録は残ります。'))return;try{await Workspace.api('test_results_api.php',{action:'archive',key:item.key,id:item.id,version:item.version,archived:!item.archived});await load();}catch(err){$('testMessage').textContent=err.message;}}
};StaffAuth.ready.then(()=>Workspace.ready).then(load);
})();
