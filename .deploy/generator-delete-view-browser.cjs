const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {boundary}=require('./homework-detail-browser.cjs');
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true});
 try{for(const width of [390,1280])for(const linked of [false,true]){
  const mobile=width===390,c=await b.newContext({viewport:{width,height:860},isMobile:mobile,hasTouch:mobile,timezoneId:'Asia/Tokyo'});
  try{
   const p=await c.newPage();p.setDefaultTimeout(10000);await p.clock.setFixedTime(new Date('2026-10-07T03:00:00Z'));await boundary(c,{linked});
   await c.route('**/lesson_add_api.php*',r=>r.request().method()==='POST'?r.fulfill({json:{ok:true}}):r.fallback());
   await c.route('**/lesson_group_api.php*',r=>r.request().method()==='POST'&&r.request().postDataJSON()?.action==='delete'?r.fulfill({json:{ok:true}}):r.fallback());
   p.on('dialog',d=>d.accept());
   const main='https://test.local/schedule_generator.php';
   await p.goto(main);
   // Select a prior week. The target is not the initial date.
   await p.locator('#historyEarlier').click();
   await p.locator('#whole-day-2026-09-30').waitFor();
   await p.evaluate(()=>document.getElementById('generatorMoreDays').click());
   await p.locator('#whole-day-2026-10-07').waitFor();
   const card=linked?p.locator('.generator-linked-card').first():p.locator('.lesson[data-source-key="fixture:2026-10-07①"]').first();
   await card.scrollIntoViewIfNeeded();
   const view=()=>p.evaluate(()=>({range:Generator.captureDisplay().range,days:Generator.captureDisplay().visibleDays,first:document.querySelector('.generator-day-info').dataset.infoDate,anchor:GeneratorView.capture().anchor?.date,y:scrollY}));
   const before=await view();
   assert.deepEqual(before.range,{anchor:'2026-10-07',days:7});
   assert(before.days>=14);assert(before.y>100);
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
   await p.locator('#whole-day-2026-09-30').waitFor();
   await p.waitForFunction(()=>window.Generator?.captureDisplay().visibleDays>=14);
   if(linked)await p.waitForFunction(()=>!JSON.parse(sessionStorage.getItem('timetable.scheduleReturnView.v1')||'null')?.pending);
   const after=await view();
   assert.deepEqual(after.range,before.range);assert.equal(after.first,before.first);
   assert(after.days>=before.days);assert(after.y>100);
   if(linked){
    await p.waitForFunction(a=>{const el=[...document.querySelectorAll('.generator-slot')].find(e=>e.dataset.date===a.date&&e.dataset.slot===a.slot&&e.dataset.room===a.room);return el&&Math.abs(el.getBoundingClientRect().top-a.top)<3;},stored.anchor);
   }else assert.equal(after.anchor,before.anchor);
   console.log('PASS '+width+'px '+(linked?'linked':'single')+' deletion: same first date, expanded range and scroll anchor');
  }finally{await c.close();}
 }}finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
