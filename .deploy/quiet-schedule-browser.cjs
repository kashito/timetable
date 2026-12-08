// Test the production entry pages against isolated public/staff schedule fixtures.
const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {boundary}=require('./homework-detail-browser.cjs');
const notice='スケジュールに変更が入る可能性があります';
const fixed='2026-10-08|①|検証クラス|検証講師|授業|英語';

(async()=>{
 const browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,headless:true,args:['--no-sandbox']}:{channel:'msedge',headless:true});
 try{
  for(const [entry,width] of [['student',390],['student',1280],['teacher2026summer_vertical',390],['teacher2026summer',1280],['class_schedule',390]]){
   const student=entry==='student', classView=entry==='class_schedule', context=await browser.newContext({viewport:{width,height:844},timezoneId:'Asia/Tokyo',isMobile:width<600,hasTouch:width<600});
   await boundary(context,{student});
   for(const [name,data] of Object.entries({
    schedule_confirmed:{date:'2026-10-07',privateFrom:'2026-10-08'},
    school_holiday:{holidays:{'2026-10-10':true}},
    lesson_fixed:{lessons:{[fixed]:{fixed:true}}},
   }))await context.route(new RegExp('/'+name+'_api\\.php(?:\\?|$)'),route=>route.fulfill({json:{ok:true,...data}}));
   const page=await context.newPage(),errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   await page.clock.setFixedTime(new Date('2026-10-07T03:00:00Z'));
   await page.goto(`https://test.local/${entry}.html?${student?'name':classView?'class':'teacher'}=${encodeURIComponent(student?'検証生徒':classView?'検証クラス':'検証講師')}`);
   if(student)await page.locator('#studentConfirmOk').click();
   await page.locator(classView?'#classScheduleList .ws-card':'#schedule .lesson-fixed-badge.is-fixed').first().waitFor({state:'attached'});
   const note=page.locator('.schedule-change-note');
   assert.equal(await note.count(),1);
   assert.equal(await note.isVisible(),true);
   assert.equal(await note.textContent(),notice);
   assert.doesNotMatch(await page.locator('body').innerText(),/現在調整中|予定は変更の可能性|未確定のコマは変更の可能性/);
   assert.equal(await page.locator('#schedule .lesson-fixed-badge.is-tentative').count(),0);
   if(student||entry.endsWith('_vertical')){
    const day=d=>page.locator(student?`[data-date="2026-10-${d}"].day-group`:`[data-mobile-date="2026-10-${d}"]`);
    const state=student?'.day-state':'.teacher-mobile-day-state';
    assert.equal(await day('08').locator(state).textContent(),'授業あり');
    assert.equal(await day('10').locator(state).textContent(),'OFF（授業なし）');
    assert.equal(await day('11').locator(state+',.teacher-mobile-off').count(),0);
    assert.equal(await day('25').locator(state+',.teacher-mobile-off').count(),0);
    if(student)assert.equal(await day('09').locator('.event-card').count(),0,'Private tentative lesson stays hidden for students');
    else assert.ok(await day('09').locator('.event').count(),'Private tentative lesson remains available to staff');
   }
   assert.deepEqual(errors,[]);
   await context.close();
   console.log(`${entry} ${width}px: single note, no per-day or per-card warning, confirmed badge intact`);
  }
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
