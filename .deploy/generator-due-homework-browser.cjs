// Actual generator markup and scripts with a fictional, isolated record endpoint.
const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {boundary}=require('./homework-detail-browser.cjs');
(async()=>{
 const browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,headless:true,args:['--no-sandbox']}:{channel:'msedge',headless:true});
 try{for(const width of [390,1280])for(const whole of [false,true]){
  const context=await browser.newContext({viewport:{width,height:900},timezoneId:'Asia/Tokyo',isMobile:width===390,hasTouch:width===390});
  try{
   const page=await context.newPage(),errors=[];
   page.on('pageerror',error=>errors.push(error.message));
   await page.clock.setFixedTime(new Date('2026-10-07T03:00:00Z'));
   await boundary(context,{linked:true});
   const item=(text,dueTime='',explicit=false,assignmentSources)=>({className:'検証クラス',text,dueTime,explicit,assignmentSources});
   const days={'2026-10-07':[item('前回からの宿題'),item('当日までの予習')],'2026-10-08':[item('当日に出した宿題')],'2026-10-10':[item('授業がない日の期限','18:30',true,[{teachers:['前回の先生'],assignedOn:'2026-10-06',lessonOn:'2026-10-05',lessonTeachers:['出題元担当講師']}])]};
   let reads=0;
   const endpoint=whole?'whole_due_homework':'generator_due_homework';
   await context.route('**/lesson_record_api.php?action='+endpoint+'*',route=>{reads++;return route.fulfill({json:{ok:true,days}});});
   await page.goto('https://test.local/'+(whole?'teacher2026summer.html':'schedule_generator.php'));
   const summary=date=>page.locator('[data-homework-date="'+date+'"]');
   await page.waitForFunction(()=>document.querySelector('[data-homework-date="2026-10-07"]')?.textContent.includes('前回からの宿題'));
   const details=page.locator('[data-day-expand="2026-10-07"]');
   assert.equal(await details.getAttribute('aria-expanded'),'false','homework must show without opening 詳しく');
   const today=summary('2026-10-07');
   assert(await today.isVisible());
   assert.match(await today.innerText(),/この日までの宿題/);
   assert.equal(await today.locator('.whole-day-homework-item').count(),2);
   assert.doesNotMatch(await today.innerText(),/当日に出した宿題/);
   assert.match(await summary('2026-10-08').textContent(),/当日に出した宿題/);
   assert.match(await summary('2026-10-10').textContent(),/授業がない日の期限（18:30まで）/);
   assert.equal(await summary('2026-10-10').locator('small.homework-assignment-meta').textContent(),'出題元の授業：2026/10/05　出題元担当講師 ／ 出題：2026/10/06　前回の先生');
   if(whole&&!(await page.locator('#teacherFilter').isVisible()))await page.getByText('絞り込み条件',{exact:true}).click();
   await page.locator('#teacherFilter').selectOption('検証講師');
   await page.waitForFunction(()=>document.querySelector('[data-homework-date="2026-10-10"]')?.hidden===true);
   await page.locator('#teacherFilter').selectOption('');
   await page.waitForFunction(()=>document.querySelector('[data-homework-date="2026-10-10"]')?.hidden===false);
   const before=reads;days['2026-10-07']=[item('更新した宿題')];
   await page.evaluate(()=>document.dispatchEvent(new Event('lesson-recording-saved')));
   await page.waitForFunction(()=>document.querySelector('[data-homework-date="2026-10-07"]')?.textContent.includes('更新した宿題'));
   assert(reads>before);assert.equal(await today.locator('.whole-day-homework-item').count(),1);
   assert.deepEqual(errors,[]);
   console.log('PASS '+(whole?'whole timetable':'generator')+' '+width+' px: due-day display, linked periods, filters and refresh');
  }finally{await context.close();}
 }}finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
