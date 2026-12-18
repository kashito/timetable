const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {boundary}=require('./homework-detail-browser.cjs');
const compare=process.argv.includes('--compare');
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox']});
 try{for(const width of (process.argv[2]?[Number(process.argv[2])]:[390,1280]))for(const linked of [false,true]){
  const mobile=width===390,c=await b.newContext({viewport:{width,height:860},isMobile:mobile,hasTouch:mobile,timezoneId:'Asia/Tokyo'});
  try{
   const p=await c.newPage();p.setDefaultTimeout(10000);await p.clock.setFixedTime(new Date('2026-10-07T03:00:00Z'));await boundary(c,{linked});
   await c.route('**/lesson_add_api.php*',r=>r.request().method()==='POST'?r.fulfill({json:{ok:true}}):r.fallback());
   let removed=false;
   const target=linked?'2026-10-07':'2026-10-08';
   await c.route('**/lesson_group_api.php*',r=>{
    if(r.request().method()==='POST'&&r.request().postDataJSON()?.action==='delete'){removed=true;return r.fulfill({json:{ok:true}});}
    if(removed&&new URL(r.request().url()).searchParams.get('action')==='index')return r.fulfill({json:{ok:true,groups:[]}});
    return r.fallback();
   });
   await c.route('**/data_api.php*',async r=>{
    if(!removed)return r.fallback();
    const schedule=['06','08','09'].map(d=>({'日付':'2026-10-'+d,'時間番号':'①','クラス':'検証クラス','担当講師':'検証講師','教室':'青','開始':'13:30','終了':'14:10',_sourceKey:'fixture:2026-10-'+d+'①'}));
    return r.fulfill({json:{ok:true,initialized:true,schedule,students:[]}});
   });
   p.on('dialog',d=>d.accept());
   const main='https://test.local/schedule_generator.php';
   await p.goto(main);
   // Select a prior week. The target is not the initial date.
   await p.locator('#historyEarlier').click();
   await p.locator('#whole-day-2026-09-30').waitFor();
   await p.evaluate(()=>document.getElementById('generatorMoreDays').click());
   await p.locator('#whole-day-2026-10-07').waitFor();
   if(compare){
    await p.locator('#dayCompare summary').click();
    await p.locator('#compareFrom').fill('2026-10-06');await p.locator('#compareTo').fill(target);
    await p.locator('#compareShow').click();
   }
   const card=linked?p.locator('.generator-linked-card').first():p.locator('.lesson[data-source-key="fixture:2026-10-08①"]').first();
   await card.scrollIntoViewIfNeeded();await card.evaluate(e=>window.scrollBy(0,e.getBoundingClientRect().top-110));
   if(!compare)await p.waitForFunction(date=>GeneratorView.capture()?.anchor?.date===date.replaceAll('-','/'),target);
   const view=()=>p.evaluate(()=>({range:Generator.captureDisplay().range,days:Generator.captureDisplay().visibleDays,first:document.querySelector('.generator-day-info').dataset.infoDate,anchor:GeneratorView.capture().anchor?.date,y:scrollY}));
   const before=await view();
   assert.deepEqual(before.range,{anchor:'2026-10-07',days:7});
   assert(before.days>=14);assert(before.anchor);
   let stored=null;
   if(linked){
    await card.click();
    await p.waitForURL('**/lesson_group.html?**');
    stored=await p.evaluate(()=>JSON.parse(sessionStorage.getItem('timetable.scheduleReturnView.v1')||'null'));assert(stored?.anchor);
    await p.locator('#groupDelete').waitFor();await p.locator('#groupDelete').click();
    await p.waitForURL('**/schedule_generator.php?**');
   }else{
    await card.click();await p.locator('#deleteLesson').click();
    await p.locator('#modal').waitFor({state:'hidden'});
   }
   await p.locator(compare?'#whole-day-2026-10-06':'#whole-day-2026-09-30').waitFor();
   await p.waitForFunction(()=>window.Generator?.captureDisplay().visibleDays>=14);
   if(compare)assert.deepEqual(await p.evaluate(()=>DayCompare.dates()),['2026-10-06',target]);
   if(linked)await p.waitForFunction(()=>!JSON.parse(sessionStorage.getItem('timetable.scheduleReturnView.v1')||'null')?.pending);
   await p.waitForFunction(date=>GeneratorView.capture()?.anchor?.date===date,before.anchor);
   await p.waitForTimeout(1550);
   const after=await view();
   assert.deepEqual(after.range,before.range);assert.equal(after.first,before.first);
   assert(after.days>=before.days);
   await card.waitFor({state:'detached'});
   assert.equal(after.anchor,before.anchor);
   if(mobile)assert.equal(await p.locator('[data-lane="'+target.replaceAll('-','/')+'|青"]').getAttribute('aria-expanded'),'true');
   if(linked){
    const actual=await p.evaluate(()=>GeneratorView.capture().anchor);
    assert.equal(actual.date,stored.anchor.date);
   }else assert.equal(after.anchor,before.anchor);
   console.log('PASS '+width+'px '+(linked?'linked':'single')+' deletion: same first date, expanded range and scroll anchor');
  }finally{await c.close();}
 }}finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
