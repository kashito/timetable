// Actual attendance views in a browser; requests intercepted with isolated synthetic data.
const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {boundary}=require('./homework-detail-browser.cjs');
(async()=>{
const browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,headless:true,args:['--no-sandbox']}:{channel:'msedge',headless:true});
try{
 for(const [mode,width] of [['vertical',390],['whole',1280],['group',390],['generator',390]]){
  const context=await browser.newContext({viewport:{width,height:845},timezoneId:'Asia/Tokyo',isMobile:width<600,hasTouch:width<600});
  const f=await boundary(context,{linked:mode==='group'}),page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));await page.clock.setFixedTime(new Date('2026-10-07T03:00:00Z'));
  const generator=mode==='generator',group=mode==='group',name='検証生徒';
  await page.goto('https://test.local/'+(generator?'schedule_generator.php':group?'lesson_group.html?id='+'a'.repeat(24):'teacher2026summer'+(mode==='vertical'?'_vertical':'')+'.html?teacher='+encodeURIComponent('検証講師')));
  const reopen=async()=>{
   if(generator){await page.waitForFunction(()=>window.Generator?.rows().length>0);await page.evaluate(()=>Generator.open(Generator.rows().find(r=>r['日付'].replaceAll('/','-')==='2026-10-07')));}
   else if(!group){await page.locator('#schedule .event[data-date="2026-10-07"]').first().click();await page.locator('#teacherOpsModal:not(.hidden)').waitFor();}
  };
  await reopen();
  const select=page.locator(group?'[data-group-attendance]':generator?'.generator-att-select':'.attSel').first();
  await select.waitFor();
  const minutes=select.locator('..').locator('[data-att-minutes]');
  assert.equal(await minutes.isVisible(),false);
  await select.selectOption('遅刻');await minutes.fill('12');assert.equal(await minutes.isVisible(),true);
  await select.selectOption('早退');assert.equal(await minutes.inputValue(),'');
  await minutes.fill('17');
  const save=page.locator(generator?'#saveGeneratorAttendance':group?'#groupSave':'#opsSave');
  await save.click();
  if(group)await page.waitForURL(/schedule_generator\.html/);else await page.waitForFunction(id=>id!=='teacher'?document.querySelector(id)?.textContent.includes('保存しました'):document.querySelector('#teacherOpsModal')?.classList.contains('hidden'),generator?'#generatorAttendanceMsg':group?'#groupMessage':'teacher');
  const payload=f.posts.filter(p=>p.file===(group?'lesson_group_api.php':'state_api.php')).at(-1).body;
  assert.equal(payload.attendance[name],'早退');assert.equal(payload.attendanceMinutes[name],17);
  if(!group&&!generator){await reopen();assert.equal(await select.inputValue(),'早退');assert.equal(await minutes.inputValue(),'17');}
  assert.deepEqual(errors,[]);
  if(width===390)assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,mode);
  await context.close();console.log(mode+' '+width+': conditional minutes, reset and save OK');
 }
}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
