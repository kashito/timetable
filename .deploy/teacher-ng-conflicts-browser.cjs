const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {boundary}=require('./homework-detail-browser.cjs');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true});
 try{for(const width of [390,1280])for(const file of ['teacher2026summer.html','teacher2026summer_vertical.html','schedule_generator.php']){
  const date='2026-10-07',ctx=await browser.newContext({viewport:{width,height:900},isMobile:width===390,hasTouch:width===390,timezoneId:'Asia/Tokyo'});
  try{
   const page=await ctx.newPage();page.setDefaultTimeout(12000);await page.clock.setFixedTime(new Date('2026-10-07T03:00:00Z'));await boundary(ctx,{linked:true});
   let conflict=true;
   await ctx.route('**/teacher_ng_conflicts_api.php?*',route=>{
    const dates=new URL(route.request().url()).searchParams.get('dates').split(',');
    return route.fulfill({json:{ok:true,days:Object.fromEntries(dates.map(d=>[d,d===date&&conflict?[{key:date+'|②|検証クラス|検証講師|授業|英語',slots:['②']}]:[]]))}});
   });
   await page.goto('https://test.local/'+file+(file.includes('_vertical')?'?teacher='+encodeURIComponent('検証講師'):''));
   const badge=page.getByText('勤務NG ②',{exact:true});
   await badge.waitFor();
   const rendering=await badge.evaluate(el=>({color:getComputedStyle(el).color,bg:getComputedStyle(el).backgroundColor,marked:el.parentElement.classList.contains('teacher-ng-conflict'),linked:el.parentElement.dataset.linkedSlots,date:el.parentElement.dataset.date}));
   assert.equal(rendering.date,date);
   assert.equal(rendering.color,'rgb(118, 32, 24)');assert.equal(rendering.bg,'rgb(255, 235, 233)');assert.equal(rendering.marked,true);
   assert.deepEqual(JSON.parse(rendering.linked),['①','②']);
   assert.equal(await page.locator('.teacher-ng-badge').count(),1);
   if(file==='teacher2026summer.html')assert.equal(await badge.evaluate(el=>{
    const card=el.parentElement,title=card.querySelector('.event-title').getBoundingClientRect(),teacher=card.querySelector('.event-teacher').getBoundingClientRect(),mark=el.getBoundingClientRect(),end=card.getBoundingClientRect().bottom;
    return title.bottom<=teacher.top&&title.bottom<=mark.top&&teacher.right<=mark.left&&Math.max(teacher.bottom,mark.bottom)<=end;
   }),true,'Compact card retains class and teacher without covering the badge');

   const refresh=()=>page.evaluate(()=>document.dispatchEvent(new Event('teacher-open-slots-saved')));
   conflict=false;await refresh();await badge.waitFor({state:'detached'});
   assert.equal(await page.locator('.teacher-ng-conflict').count(),0);
   if(file==='teacher2026summer.html'){
    conflict=true;await page.locator('#viewSelect').selectOption('list',{force:true});await page.locator('.list-item .teacher-ng-badge').waitFor();
    assert.equal(await page.locator('.list-item .teacher-ng-badge').textContent(),'勤務NG ②');
   }
   console.log('PASS '+file+' '+width+'px: scoped conflict badge, color, update and no false positives');
  }finally{await ctx.close();}
 }}finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
