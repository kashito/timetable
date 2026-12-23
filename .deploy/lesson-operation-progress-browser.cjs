const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {boundary}=require('./homework-detail-browser.cjs');
const gate=()=>{let release;const promise=new Promise(resolve=>{release=resolve});return {promise,release};};
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true});
 try{
  for(const mode of ['whole','vertical','generator','group']){
   const context=await browser.newContext({viewport:{width:390,height:844},timezoneId:'Asia/Tokyo'});
   try{
    const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.clock.setFixedTime(new Date('2026-10-07T03:00:00Z'));
    await boundary(context,{linked:mode==='group'});
    const loadGate=gate(),saveGate=gate();let loading=false,posts=0;
    const group=mode==='group',generator=mode==='generator';
    const endpoint=group?'lesson_group_api.php':'lesson_record_api.php';
    await context.route('**/'+endpoint+'*',async route=>{
     const request=route.request(),url=new URL(request.url());
     if(loading&&request.method()==='GET'&&(group?url.searchParams.get('action')==='detail':url.searchParams.has('key'))){await loadGate.promise;}
     if(request.method()==='POST'&&(!group||request.postDataJSON().action==='save')){
      posts++;await saveGate.promise;return route.fulfill({status:500,json:{ok:false,error:'合成保存エラー'}});
     }
     return route.fallback();
    });
    const url='https://test.local/'+(group?'lesson_group.html?id='+'a'.repeat(24):generator?'schedule_generator.php':(mode==='whole'?'teacher2026summer.html':'teacher2026summer_vertical.html')+'?teacher='+encodeURIComponent('検証講師'));
    if(group)loading=true;
    await page.goto(url);
    const overlay=page.locator('.lesson-operation-overlay');
    if(!group){
     if(generator){await page.waitForFunction(()=>window.Generator?.rows().length>0);loading=true;await page.evaluate(()=>{void Generator.open(Generator.rows().find(r=>r['日付'].replaceAll('/','-')==='2026-10-07'));});}
     else{const card=page.locator('#schedule .event[data-date="2026-10-07"]').first();await card.waitFor();loading=true;await card.click();}
    }
    await overlay.getByRole('button',{name:'読み込み中…'}).waitFor();
    const root=group?'main':generator?'#modal':'#schedule';
    assert.equal(await page.locator(root).evaluate(el=>el.inert),true);
    assert.equal(await overlay.locator('progress').getAttribute('value'),null);
    loadGate.release();await overlay.waitFor({state:'detached'});
    const save=page.locator(group?'#groupSave':generator?'#saveAdd':'#opsSave');
    const memo=page.locator(group?'#groupMemo':generator?'#generatorRecordMemo':'#lessonRecordMemo');
    await save.waitFor();await memo.fill('保存前の入力');await save.click();
    await overlay.locator('progress').waitFor();
    await page.waitForFunction(()=>Number(document.querySelector('.lesson-operation-overlay progress')?.value)>0);
    const value=await overlay.locator('progress').evaluate(el=>el.value);
    assert(value>0&&value<100);assert.match(await overlay.locator('button').textContent(),/保存中… \d+%/);
    assert.equal(await save.isDisabled(),true);
    await page.evaluate(selector=>document.querySelector(selector).click(),group?'#groupSave':generator?'#saveAdd':'#opsSave');
    await page.waitForFunction(()=>document.querySelector('.lesson-operation-overlay progress').value>=35);
    saveGate.release();await overlay.waitFor({state:'detached'});
    assert.equal(posts,1);assert.equal(await memo.inputValue(),'保存前の入力');assert.equal(await save.isEnabled(),true);
    assert.deepEqual(errors,[]);console.log('PASS '+mode+' loading lock, progress, duplicate prevention and failed-save draft');
   }finally{await context.close();}
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
