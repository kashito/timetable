const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {boundary}=require('./homework-detail-browser.cjs');
const iso=d=>d.replaceAll('/','-');
const row=(d,s)=>({'日付':d,'時間番号':s,'クラス':'検証クラス','担当講師':'検証講師','種別':'授業','科目':'英語','教室':'青','開始':s==='②'?'14:20':'13:30','終了':s==='②'?'15:00':'14:10','_sourceKey':'fixture:'+d+s});
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,headless:true,args:['--no-sandbox']});
 try{for(const width of [390,1280])for(const linked of [false,true]){
  const mobile=width===390,c=await b.newContext({viewport:{width,height:870},isMobile:mobile,hasTouch:mobile,timezoneId:'Asia/Tokyo'});
  try{
   const p=await c.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>d.accept());
   p.setDefaultTimeout(9000);await p.clock.setFixedTime(new Date('2026-10-07T03:00:00Z'));await boundary(c,{linked});
   const source='2026-10-07',target=source;const from=[row(source,'①'),...(linked?[row(source,'②')]:[])],other=row('2026-10-08','①');
   const entry={id:'b'.repeat(32),sourceKey:from[0]._sourceKey,linked,date:source,slots:linked?'①②':'①',className:'検証クラス',subject:'英語',teacher:'検証講師',room:'青'};
   let parked=false,restored=false,failed=false;
   const dest=[{...from[0],'日付':target,'時間番号':'③','開始':'15:10','終了':'15:50'},...(linked?[{...from[1],'日付':target,'時間番号':'④','開始':'16:00','終了':'16:40'}]:[])];
   await c.route('**/data_api.php*',r=>r.fulfill({json:{ok:true,initialized:true,schedule:[other,...(parked?[]:restored?dest:from)],students:[]}}));
   await c.route('**/lesson_transfer_api.php*',r=>{
    const action=r.request().postDataJSON();
    if(r.request().method()==='POST'){assert.equal(action.action,'park');assert.equal(action.sourceKey,entry.sourceKey);parked=true;restored=false;return r.fulfill({json:{ok:true}});}
    return r.fulfill({json:{ok:true,entries:parked?[entry]:[]}});
   });
   const complete=r=>{
    assert(parked);const a=r.request().postDataJSON();
    assert.deepEqual([a.date,a.slot,a.room,a.sourceKey,a.transferId],[target,'③','青',entry.sourceKey,entry.id]);
    if(!failed){failed=true;return r.fulfill({status:400,json:{ok:false,error:'配置エラーの検証'}});}
    parked=false;restored=true;
    return r.fulfill({json:{ok:true}});
   };
   await c.route('**/lesson_add_api.php*',r=>r.request().postDataJSON()?.action==='restoreTransfer'?complete(r):r.fallback());
   await c.route('**/lesson_group_api.php*',r=>{
    if(!linked||new URL(r.request().url()).searchParams.get('action')!=='index'||!parked&&!restored)return r.fallback();
    const groups=parked?[]:[{id:'a'.repeat(24),key:'GROUP:'+'a'.repeat(24),sources:from.map(x=>x._sourceKey),active:true,date:target,slots:'③④',lessonKeys:dest.map(r=>[r['日付'],r['時間番号'],r['クラス'],r['担当講師'],r['種別'],r['科目']].join('|')),className:'検証クラス',teacher:'検証講師',room:'青',start:'15:10',end:'16:40'}];
    return r.fulfill({json:{ok:true,groups}});
   });
   await c.route('**/lesson_group_move_api.php*',r=>r.request().method()==='POST'?complete(r):r.fulfill({json:{ok:true,version:'fixture',rows:dest}}));
   await p.goto('https://test.local/schedule_generator.php');await p.waitForFunction(()=>window.Generator?.rows().length>=2);
   const open=p.locator('.lesson[data-source-key="'+entry.sourceKey+'"]').first();
   await open.click();
   if(linked){await p.locator('#groupParkLesson').click();await p.waitForURL('**/schedule_generator.php?**');}
   else await p.locator('#generatorParkLesson').click();
   await open.waitFor({state:'detached'});
   await p.reload();
   await p.waitForFunction(()=>window.Generator?.rows().length===1);
   await p.locator('#generatorTransferList').click();
   await p.locator('[data-transfer-items]').getByText('検証クラス',{exact:false}).waitFor();
   await p.locator('[data-transfer-close]').click();
   const lane=p.locator('[data-lane="'+target.replaceAll('-','/')+'|青"]');
   if(mobile&&await lane.getAttribute('aria-expanded')==='false')await lane.click();
   const plus=p.locator('.add-cell[data-date="'+target.replaceAll('-','/')+'"][data-slot="③"][data-room="青"]');
   await plus.click();await p.locator('#generatorPickTransfer').click();
   await p.locator('[data-transfer-items] input').check();
   if(linked)assert.match(await p.locator('[data-transfer-message]').textContent(),/③④/);
   await p.locator('[data-transfer-place]').click();
   await p.getByText('配置エラーの検証',{exact:true}).waitFor();
   assert(parked);assert.equal(await p.locator('[data-transfer-items] input:checked').count(),1);
   await p.locator('[data-transfer-place]').click();
   await p.waitForFunction(()=>document.getElementById('status').textContent==='振替授業を配置しました。').catch(async e=>{console.error(await p.locator('#status').textContent(),errors,await p.locator('[data-transfer-message]').textContent());throw e;});
   await p.waitForFunction(()=>Generator.rows().some(r=>r['時間番号']==='③'));
   await p.locator('#generatorTransferList').click();
   await p.getByText('振替待ちの授業はありません。',{exact:true}).waitFor();
   assert(!parked&&restored);assert.deepEqual(errors,[]);
   console.log('PASS '+width+'px '+(linked?'linked':'single')+' park, reload, plus, retry, restore');
  }finally{await c.close();}
 }}finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
