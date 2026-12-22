const {test}=require('node:test'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {boundary}=require('./homework-detail-browser.cjs');
test('同じ詳細の宿題欄で科目分類・再分類・共通に戻す', {timeout:70000},async()=>{
 const browser=await chromium.launch({executablePath:process.env.BROWSER_EXE||undefined,headless:true,args:['--no-sandbox']});
 try{
  for(const mode of ['vertical','group','generator']){
   const context=await browser.newContext({viewport:{width:mode==='group'?390:1280,height:920},timezoneId:'Asia/Tokyo'});
   const page=await context.newPage();
   await page.clock.setFixedTime(new Date('2026-10-07T03:00:00Z'));
   await boundary(context,{linked:mode==='group'});
   const id='hwx_'+'a'.repeat(32),text='分類する宿題',labels=['理科','数学'];let subjectTab='',nextTab='';const nextId='hwx_'+'b'.repeat(32),nextText='次回までの宿題';
   await context.route('**/lesson_subject_api.php*',r=>r.fulfill({json:{ok:true,subjects:labels,suggestions:[],entry:{memo:'',message:'',revision:''},history:[]}}));
   await context.route('**/lesson_record_api.php?action=previous_homework&*',r=>r.fulfill({json:{ok:true,completionScope:'explanation',items:[{id,text,subjectTab,checked:false,postponed:false,attachments:[]}],upcoming:[{id:nextId,text:nextText,subjectTab:nextTab,targetDate:'2026-10-08'}]}}));
   await context.route('**/homework_subject_api.php',r=>{
    const body=r.request().postDataJSON();
    if(body.taskId===nextId){assert.equal(body.expected,nextTab);nextTab=body.subject;return r.fulfill({json:{ok:true,subject:nextTab}});}
    assert.equal(body.taskId,id);assert.equal(body.expected,subjectTab);
    subjectTab=body.subject;return r.fulfill({json:{ok:true,subject:subjectTab}});
   });
   await page.goto('https://test.local/'+(mode==='group'?'lesson_group.html?id='+'a'.repeat(24):mode==='generator'?'schedule_generator.php':'teacher2026summer_vertical.html?teacher='+encodeURIComponent('検証講師')));
   if(mode==='vertical')await page.locator('#schedule .event[data-date="2026-10-07"]').first().click();
   if(mode==='generator'){
    await page.waitForFunction(()=>window.Generator?.rows().length>0);
    await page.evaluate(()=>Generator.open(Generator.rows().find(r=>r['日付'].replaceAll('/','-')==='2026-10-07')));
   }
   const tabs=page.locator('.lesson-subject-tabs:visible'),box=page.locator('.recording-previous:visible').first();
   const tab=name=>tabs.getByRole('tab',{name,exact:true});
   const assignment=box.getByText(text,{exact:true}),select=box.getByRole('combobox',{name:text+'の分類先'});
   await select.selectOption('理科');await assignment.waitFor({state:'hidden'});
   await tab('理科').click();await assignment.waitFor();
   await select.selectOption('数学');await assignment.waitFor({state:'hidden'});
   await tab('数学').click();await assignment.waitFor();
   await select.selectOption('');await assignment.waitFor({state:'hidden'});
   await tab('共通').click();await assignment.waitFor();
   assert.equal(subjectTab,'');
   const upcoming=box.locator('.recording-homework-upcoming');
   await upcoming.locator('summary').click();
   const next=upcoming.getByText(nextText,{exact:false});
   await next.waitFor();
   await upcoming.getByRole('combobox',{name:nextText+'の分類先'}).selectOption('理科');
   await next.waitFor({state:'hidden'});
   assert.equal(nextTab,'理科');
   await tab('理科').click();await next.waitFor();
   await tab('共通').click();await next.waitFor({state:'hidden'});

   await context.close();
  }
 }finally{await browser.close();}
});
