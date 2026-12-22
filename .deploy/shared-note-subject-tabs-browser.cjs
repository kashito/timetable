const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {boundary}=require('./homework-detail-browser.cjs');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try{
  for(const mode of ['whole','group','generator'])for(const mobile of [false,true]){
   const context=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1280,height:920},isMobile:mobile,hasTouch:mobile,timezoneId:'Asia/Tokyo'});
   await boundary(context,{linked:mode==='group'});
   let subjectTab='',writes=0;const tabs=new Set();
   await context.route('**/lesson_subject_api.php*',async route=>{
    const req=route.request(), data=req.postDataJSON?.();
    if(data?.action==='add')tabs.add(data.subject);
    await route.fulfill({json:{ok:true,subjects:[...tabs],suggestions:['理科','数学'],entry:{memo:'',message:'',revision:'saved'},history:[]}});
   });
   await context.route('**/shared_notes_api.php*',async route=>{
    const req=route.request();
    if(req.method()==='POST'){
     const p=req.postDataJSON();assert.equal(p.action,'classify');assert.equal(p.id,'test-note');assert.equal(p.version,'v'+writes);
     assert.ok(p.lessonKey);subjectTab=p.subjectTab;writes++;
    }
    await route.fulfill({json:{ok:true,notes:[{id:'test-note',text:'分類対象メモ',version:'v'+writes,subjectTab,author:'検証講師',completionHistory:[],done:false}],counts:{}}});
   });
   const page=await context.newPage();await page.clock.setFixedTime(new Date('2026-10-07T03:00:00Z'));
   await page.goto('https://test.local/'+(mode==='group'?'lesson_group.html?id='+'a'.repeat(24):mode==='generator'?'schedule_generator.php':'teacher2026summer.html?teacher='+encodeURIComponent('検証講師')));
   if(mode==='whole')await page.locator('#schedule .event[data-date="2026-10-07"]').first().click();
   if(mode==='generator'){
    await page.waitForFunction(()=>window.Generator?.rows().length>0);
    await page.evaluate(()=>Generator.open(Generator.rows().find(r=>r['日付'].replaceAll('/','-')==='2026-10-07')));
   }
   const shell=page.locator('.lesson-subject-tabs:visible'),tab=name=>shell.getByRole('tab',{name,exact:true});
   const add=async name=>{await shell.getByRole('button',{name:'＋ タブを追加',exact:true}).click();await shell.getByRole('button',{name,exact:true}).click();await tab(name).waitFor();};
   await add('理科');await add('数学');
   const note=page.getByText('分類対象メモ',{exact:true});assert.equal(await note.count(),0);
   await tab('共通').click();await note.waitFor();
   const select=page.getByRole('combobox',{name:'共有メモの分類'});
   await select.selectOption('理科');await note.waitFor({state:'hidden'});
   await tab('理科').click();await note.waitFor();await select.selectOption('数学');await note.waitFor({state:'hidden'});
   await tab('数学').click();await note.waitFor();await select.selectOption('');await note.waitFor({state:'hidden'});
   await tab('共通').click();await note.waitFor();assert.equal(writes,3);
   await context.close();console.log(mode,mobile?'mobile':'desktop','OK');
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
