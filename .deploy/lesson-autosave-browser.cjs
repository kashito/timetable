// Actual pages with local synthetic API fixtures only.
const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {boundary}=require('./homework-detail-browser.cjs');
const group='a'.repeat(24);
(async()=>{const b=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,headless:true,args:['--no-sandbox']}:{channel:'msedge',headless:true});
 try{for(const mobile of [false,true])for(const entry of ['whole','vertical','generator','group']){
  const c=await b.newContext({viewport:mobile?{width:390,height:844}:{width:1280,height:1000},isMobile:mobile,timezoneId:'Asia/Tokyo',hasTouch:mobile}),p=await c.newPage();
  const errors=[];p.on('pageerror',e=>errors.push(e.message));await p.clock.setFixedTime(new Date('2026-10-07T03:00:00Z'));
  const f=await boundary(c,{linked:entry==='group'});const teacherPage=entry==='whole'||entry==='vertical';
  if(teacherPage){
   await p.goto('https://test.local/teacher2026summer'+(entry==='vertical'?'_vertical':'')+'.html?teacher='+encodeURIComponent('検証講師'));
   await p.locator('#schedule .event[data-date="2026-10-07"]').first().click();
   await p.locator('#teacherOpsModal:not(.hidden)').waitFor();
  }else if(entry==='group'){await p.goto('https://test.local/lesson_group.html?id='+group);await p.locator('#groupContent:not([hidden])').waitFor();}
  else{
   await p.goto('https://test.local/schedule_generator.php');await p.waitForFunction(()=>window.Generator?.rows().length>0);
   await p.evaluate(()=>Generator.open(Generator.rows().find(r=>r['日付'].replaceAll('/','-')==='2026-10-07')));
   await p.waitForFunction(()=>window.GeneratorExtras?.loaded&&window.Generator?.attendanceReady());
  }
  const selector=teacherPage?'.attSel':entry==='group'?'[data-group-attendance]':'.generator-att-select';
  const field=teacherPage?'lessonDueHomework':entry==='group'?'groupDueHomework':'generatorDueHomework';
  const status=teacherPage?'opsMsg':entry==='group'?'groupMessage':'generatorRecordStatus';
  await p.locator(selector).first().selectOption('欠席');
  await p.waitForFunction(id=>document.getElementById(id)?.textContent.includes('自動保存しました'),status);
  const att=f.posts.find(ob=>(entry==='group'?ob.file==='lesson_group_api.php':ob.file==='state_api.php')&&ob.body.attendance?.['検証生徒']==='欠席');
  assert(att,JSON.stringify(f.posts));
  assert.equal(Object.hasOwn(att.body,'invitedStudents'),false);
  if(entry!=='group')assert.equal(att.body.mergeAttendance,true);
  await p.waitForFunction(id=>!!document.getElementById(id)?._homeworkItems,field);
  const input=p.locator('#'+field+' + .homework-item-editor .homework-item-text').first();
  const target='自動保存する予習 '+entry+' '+mobile;
  const response=p.waitForResponse(r=>r.request().method()==='POST'&&r.request().postDataJSON().dueHomework?.startsWith(target));
  await input.fill(target);
  assert.equal((await response).status(),200);
  await p.waitForFunction(({id,text})=>document.getElementById(id)?.value.startsWith(text),{id:field,text:target});
  await p.waitForFunction(id=>document.getElementById(id)?.textContent.includes('自動保存しました'),status);
  const saved=f.posts.filter(ob=>ob.body.dueHomework?.startsWith(target)).at(-1);
  assert(saved,JSON.stringify(f.posts));
  assert.equal(await input.inputValue(),target);
  assert.deepEqual(errors,[]);
  await c.close();console.log('PASS',entry,mobile?'mobile':'desktop');
 }}finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
