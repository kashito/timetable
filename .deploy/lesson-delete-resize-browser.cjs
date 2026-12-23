const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {boundary}=require('./homework-detail-browser.cjs');
const date='2027-01-04',id='b'.repeat(24);
const members=[['④','16:00','16:40'],['⑤','16:50','17:30'],['⑥','17:40','18:20']].map(([slot,start,end])=>({'日付':date,'時間番号':slot,'クラス':'合成入試過去問演習','担当講師':'検証講師','教室':'黄','種別':'授業','科目':'数学','開始':start,'終了':end,_sourceKey:'ADD:fixture-'+slot}));
const key=r=>['日付','時間番号','クラス','担当講師','種別','科目'].map(f=>r[f]).join('|');
const makeGroup=rows=>({id,key:'GROUP:'+id,active:true,date,slots:rows.map(r=>r['時間番号']).join(''),className:rows[0]['クラス'],teacher:'検証講師',room:'黄',start:rows[0]['開始'],end:rows.at(-1)['終了'],sources:rows.map(r=>r._sourceKey),lessonKeys:rows.map(key)});
const gate=()=>{let release;const promise=new Promise(r=>release=r);return {promise,release};};
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,headless:true,args:['--no-sandbox']});
 try{
  for(const mode of ['whole','generator']){
   const context=await browser.newContext({viewport:{width:1440,height:900},timezoneId:'Asia/Tokyo'});
   try{
    const p=await context.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
    await p.clock.setFixedTime(new Date('2027-01-04T03:00:00Z'));await boundary(context);
    let rows=members.slice(),calls=[],dialogs=[];
    p.on('dialog',d=>{dialogs.push(d.message());return d.accept();});
    await context.route('**/data_api.php*',r=>r.fulfill({json:{ok:true,initialized:true,schedule:rows,students:[]}}));
    await context.route('**/lesson_group_api.php*',r=>new URL(r.request().url()).searchParams.get('action')==='index'?r.fulfill({json:{ok:true,groups:[makeGroup(rows)]}}):r.fallback());
    await context.route('**/lesson_resize_api.php',r=>{calls.push(r.request().postDataJSON());rows=rows.slice(0,2);return r.fulfill({json:{ok:true,grouped:true,start:'16:00',end:'17:30',group:makeGroup(rows)}});});
    await p.goto('https://test.local/'+(mode==='whole'?'teacher2026summer.html':'schedule_generator.php')+'?date='+date);
    const card=p.locator('[data-source-key="ADD:fixture-④"][data-linked-id]').first();await card.waitFor();
    const handle=card.locator('.lesson-resize-end');await handle.waitFor();await handle.scrollIntoViewIfNeeded();
    const exact=p.locator('.generator-slot[data-room="黄"][data-slot="⑤"]').evaluateAll((els,date)=>{const e=els.find(el=>el.dataset.date.replaceAll('/','-')===date);const r=e.getBoundingClientRect(),s=getComputedStyle(e);return {x:r.right-parseFloat(s.paddingRight)-2,y:r.y+r.height/2};},date);
    const box=await handle.boundingBox(),end=await exact;await p.mouse.move(box.x+box.width/2,box.y+box.height/2);await p.mouse.down();await p.mouse.move(end.x,box.y+box.height/2,{steps:10});await p.mouse.up();
    await p.waitForFunction(()=>document.querySelector('[data-source-key="ADD:fixture-④"][data-linked-id]')?.dataset.linkedSlots==='["④","⑤"]');
    assert.equal(calls.length,1);assert.deepEqual(calls[0].removeSlots,['⑥']);assert.equal(calls[0].time,'17:30');assert.match(dialogs[0],/⑥.*取り消し/);assert.equal(await card.getAttribute('data-end'),'17:30');assert.deepEqual(errors,[]);console.log(mode+' real pointer drag: ④⑤⑥ → ④⑤, 17:30');
   }finally{await context.close();}
  }
  for(const mode of ['whole','generator','group']){
   for(const width of mode==='group'?[1440,1024,768,390]:[1280]){
    const context=await browser.newContext({viewport:{width,height:900},timezoneId:'Asia/Tokyo'});
    try{
     const p=await context.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>d.accept());await p.clock.setFixedTime(new Date('2026-10-07T03:00:00Z'));await boundary(context,{linked:mode==='group'});
     const held=gate();let posts=0;const group=mode==='group',generator=mode==='generator';
     await context.route('**/'+(group?'lesson_group_api.php':'lesson_add_api.php')+'*',async r=>{if(r.request().method()==='POST'&&r.request().postDataJSON().action==='delete'){posts++;if(posts===1){await held.promise;return r.fulfill({status:500,json:{ok:false,error:'合成削除失敗'}});}return r.fulfill({json:{ok:true}});}return r.fallback();});
     await p.goto('https://test.local/'+(group?'lesson_group.html?id='+'a'.repeat(24):generator?'schedule_generator.php':'teacher2026summer.html?teacher='+encodeURIComponent('検証講師')));
     if(!group){if(generator){await p.waitForFunction(()=>window.Generator?.rows().length>0);await p.evaluate(()=>void Generator.open(Generator.rows().find(r=>r['日付'].replaceAll('/','-')==='2026-10-07')));}else await p.locator('#schedule .event[data-date="2026-10-07"]').first().click();}
     const remove=group?p.locator('#groupDelete'):generator?p.locator('#deleteLesson'):p.locator('#teacherOpsModal .ops-footer button').first();await remove.waitFor();await p.locator('.lesson-operation-overlay').waitFor({state:'detached'});
     if(group){const bounds=await p.locator('.group-link-controls').evaluate(e=>{const panel=e.getBoundingClientRect();return [...e.querySelectorAll('button:not([hidden])')].map(b=>{const r=b.getBoundingClientRect();return r.left>=panel.left&&r.right<=panel.right+1;});});assert(bounds.length>0&&bounds.every(Boolean));}
     await remove.click();const overlay=p.locator('.lesson-operation-overlay');await overlay.getByRole('button',{name:'削除中…'}).waitFor();assert.equal(await overlay.locator('progress').getAttribute('value'),null);assert.equal(await remove.isDisabled(),true);const root=p.locator(group?'main':generator?'#modal':'#teacherOpsModal');assert.equal(await root.evaluate(e=>e.inert),true);
     await remove.evaluate(e=>e.click());held.release();await overlay.waitFor({state:'detached'});assert.equal(posts,1);assert.equal(await root.evaluate(e=>e.inert),false);assert.equal(await remove.isEnabled(),true);
     if(width>=1280){await remove.click();if(group)await p.waitForURL(/schedule_generator\.(?:html|php)/);else await root.waitFor({state:'hidden'});await overlay.waitFor({state:'detached'});assert.equal(posts,2);}
     assert.deepEqual(errors,[]);console.log(mode+' '+width+'px: deletion overlay, operation lock, error recovery and panel bounds');
    }finally{await context.close();}
   }
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
