const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {boundary}=require('./homework-detail-browser.cjs');

function gate(){
 let release;
 const promise=new Promise(resolve=>{release=resolve;});
 return {promise,release};
}

(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true});
 try{
  for(const mode of ['whole','vertical','generator','group']){
   const context=await browser.newContext({viewport:{width:390,height:844},timezoneId:'Asia/Tokyo'});
   const state=gate(),attachments=gate(),refresh=gate();
   try{
    const page=await context.newPage(),errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.clock.setFixedTime(new Date('2026-10-07T03:00:00Z'));
    const linked=mode==='group',generator=mode==='generator';
    const fixture=await boundary(context,{linked});
    let phase=linked?'load':'initial',records=0;
    await context.route('**/state_api.php*',async route=>{
     if(route.request().method()==='GET'){
      if(phase==='load'&&!linked)await state.promise;
      if(phase==='save')await refresh.promise;
     }
     return route.fallback();
    });
    await context.route('**/student_attachment_api.php?action=all*',async route=>{
     if(linked)await attachments.promise;
     return route.fallback();
    });
    page.on('request',request=>{
     const url=new URL(request.url());
     if(phase==='load'&&url.pathname.endsWith('/lesson_record_api.php')&&url.searchParams.has('key')&&!url.searchParams.has('action'))records++;
    });
    const path=linked?'lesson_group.html?id='+'a'.repeat(24):generator?'schedule_generator.php':
     (mode==='whole'?'teacher2026summer.html':'teacher2026summer_vertical.html')+'?teacher='+encodeURIComponent('検証講師');
    await page.goto('https://test.local/'+path);
    if(!linked){
     const card=page.locator('#schedule .event[data-date="2026-10-07"]').first();
     if(generator)await page.waitForFunction(()=>window.Generator?.rows().length>0);
     else await card.waitFor();
     phase='load';
     const stateStarted=page.waitForRequest(request=>request.url().includes('/state_api.php?v='));
     const recordStarted=page.waitForRequest(request=>request.url().includes('/lesson_record_api.php?key=')&&!new URL(request.url()).searchParams.has('action'));
     if(generator)await page.evaluate(()=>{void Generator.open(Generator.rows().find(row=>row['日付'].replaceAll('/','-')==='2026-10-07'));});
     else await card.click();
     await Promise.all([stateStarted,recordStarted]);
     state.release();
    }
    await page.locator('.lesson-operation-overlay').waitFor({state:'detached'});
    if(linked){
     await page.locator('#groupMemo').waitFor();
     assert.equal(await page.locator('#groupMemo').isEditable(),true);
     assert.equal(await page.locator('#groupFileCount').textContent(),'読み込み中…');
     attachments.release();
     await page.waitForFunction(()=>document.getElementById('groupFileCount').textContent==='0件');
    }else{
     assert.equal(records,1);
     if(generator){
      assert.equal(await page.locator('#generatorRecordMemo').isEditable(),true);
     }else{
      phase='save';
      await page.locator('#lessonRecordMemo').fill('高速化の保存テスト');
      const refreshStarted=page.waitForRequest(request=>request.url().includes('/state_api.php?v='));
      await page.locator('#opsSave').click();
      await refreshStarted;
      await page.locator('#teacherOpsModal').waitFor({state:'hidden'});
      assert.equal(fixture.posts.filter(post=>post.file==='lesson_record_api.php').at(-1).body.memo,'高速化の保存テスト');
      refresh.release();
     }
    }
    assert.deepEqual(errors,[]);
    console.log('PASS '+mode+' detail and save critical path');
   }finally{
    state.release();attachments.release();refresh.release();
    await context.close();
   }
  }
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
