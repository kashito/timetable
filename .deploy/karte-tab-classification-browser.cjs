const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {boundary}=require('./homework-detail-browser.cjs');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox']});
 try{for(const mode of ['whole','vertical','group','generator'])for(const width of [1280,390]){
  const context=await browser.newContext({viewport:{width,height:900},timezoneId:'Asia/Tokyo'});try{
  const page=await context.newPage();await page.clock.setFixedTime(new Date('2026-10-07T03:00:00Z'));await boundary(context,{linked:mode==='group'});
  const memo=mode==='group'?'共通カルテ':'授業カルテ';let subject='';const rows=()=>[{key:'current',current:true,memo,date:'2026-10-07',slot:'①',by:'検証講師',subject,revision:'r'}];
  await context.route('**/lesson_subject_api.php*',r=>r.fulfill({json:{ok:true,subjects:['理科','数学'],suggestions:[],entry:{memo:'',message:'',revision:''},history:[]}}));
  await context.route('**/lesson_karte_classification_api.php*',r=>{if(r.request().method()==='POST'){const body=r.request().postDataJSON();assert.equal(body.from,subject);subject=body.subject;}return r.fulfill({json:{ok:true,rows:rows()}});});
  await page.goto('https://test.local/'+(mode==='group'?'lesson_group.html?id='+'a'.repeat(24):mode==='generator'?'schedule_generator.php':(mode==='whole'?'teacher2026summer.html':'teacher2026summer_vertical.html')+'?teacher='+encodeURIComponent('検証講師')));
  if(mode==='whole'||mode==='vertical')await page.locator('#schedule .event[data-date="2026-10-07"]').first().click();
  if(mode==='generator'){await page.waitForFunction(()=>window.Generator?.rows().length>0);await page.evaluate(()=>Generator.open(Generator.rows().find(r=>r['日付'].replaceAll('/','-')==='2026-10-07')));}
  const tabs=page.locator('.lesson-subject-tabs:visible'),box=page.locator('.lesson-karte-classification:visible');const tab=name=>tabs.getByRole('tab',{name,exact:true});
  const original=page.locator(mode==='group'?'#groupMemo':mode==='generator'?'#generatorRecordMemo':'#lessonRecordMemo');
  await original.waitFor();await page.waitForFunction(([id,memo])=>document.querySelector(id)?.value===memo,[mode==='group'?'#groupMemo':mode==='generator'?'#generatorRecordMemo':'#lessonRecordMemo',memo]);
  await box.locator('summary').click();await box.getByRole('combobox').selectOption('理科');await box.getByRole('button',{name:'移動'}).click();
  await original.waitFor({state:'hidden'});assert.equal(await original.inputValue(),memo);assert.equal(subject,'理科');
  await tab('理科').click();await box.getByText(memo,{exact:true}).waitFor();await box.getByRole('combobox').selectOption('数学');await box.getByRole('button',{name:'移動'}).click();await box.getByText(memo,{exact:true}).waitFor({state:'hidden'});
  await tab('数学').click();await box.getByText(memo,{exact:true}).waitFor();await box.getByRole('combobox').selectOption('');await box.getByRole('button',{name:'移動'}).click();await tab('共通').click();await original.waitFor();assert.equal(await original.inputValue(),memo);console.log(mode,width,'ok');
  }finally{await context.close();}
 }}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
