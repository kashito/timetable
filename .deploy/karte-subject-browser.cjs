// Actual timetable views under synthetic HTTP with no production reads or writes.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {boundary}=require('./homework-detail-browser.cjs');
const root=path.resolve(__dirname,'..'),now=new Date('2026-11-07T10:00:00Z');
const cls='中3総合';
const record=(id,subject,date,teacher,className=cls)=>({eventKey:id,subject,date,className,teacher,memo:teacher+'・'+subject,slot:'①',replies:[]});
const mathKey='2026-10-23|①|中3総合|講師B|授業|数学';
const mixed='GROUP:'+'9'.repeat(24);
const records=[record('math-A','数学','2026-10-30','講師A'),record(mathKey,'','2026-10-23','講師B'),record('english','英語','2026-11-06','講師C'),record('other-class','数学','2026-11-06','講師D','中2総合'),record('japanese','国語','2026-11-06','講師E'),{...record(mixed,'英語、数学','2026-10-28','講師F'),groupId:'9'.repeat(24)}];
async function subjects(browser,width){
 const ctx=await browser.newContext({viewport:{width,height:950},isMobile:width<600,hasTouch:width<600,timezoneId:'Asia/Tokyo'}),page=await ctx.newPage(),errors=[];
 page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});page.on('console',m=>{if(m.type()==='error')console.error(m.text())});page.setDefaultTimeout(8000);
 const keyList=selector=>page.locator(selector).evaluateAll(nodes=>nodes.map(e=>e.dataset.key));
 const loaded=()=>page.waitForFunction(()=>document.querySelector('#recordLoadingText').textContent.includes('読込完了'));
 await page.clock.setFixedTime(now);
 await ctx.route('https://fixture/**',async route=>{
  const request=route.request(),u=new URL(request.url()),name=u.pathname.slice(1);
  assert.equal(request.method(),'GET');
  if(name==='lesson_record_api.php'){
   if(u.searchParams.get('action')==='list_context')return route.fulfill({json:{ok:true,attendance:{}}});
   return route.fulfill({json:{ok:true,records,timings:{}}});
  }
  if(name==='shared_notes_api.php')return route.fulfill({json:{ok:true,notes:[{id:'note',className:cls,text:'講座全体への連絡',author:'講師A',createdAt:'2026-11-06T03:00:00Z'}],classNameAliases:{}}});
  if(name==='staff-auth.js')return route.fulfill({contentType:'application/javascript',body:'window.StaffAuth={ready:Promise.resolve({recordDisplay:{}}),user:{name:"講師A"}};'});
  if(name==='workspace-ui.js')return route.fulfill({contentType:'application/javascript',body:'window.Workspace={today:()=>"2026-11-07",esc:String};'});
  if(name.endsWith('.js')&&!['record-history.js','record-teacher-notes.js','karte-tools.js'].includes(name))return route.fulfill({contentType:'application/javascript',body:''});
  const file=path.join(root,name);
  if(!fs.existsSync(file))return route.fulfill({status:404,body:''});
  return route.fulfill({body:fs.readFileSync(file),contentType:name.endsWith('.html')?'text/html':name.endsWith('.js')?'application/javascript':'text/css'});
 });
 const url='https://fixture/lesson_records.html?class='+encodeURIComponent(cls);
 await page.goto(url+'&subject='+encodeURIComponent('数学'));await loaded();
 assert.equal(await page.locator('#recordSubject').inputValue(),'数学');
 assert.ok((await keyList('.card:not(.teacher-note)')).includes('math-A'),'latest finished Maths is reachable even after seven days');
 await page.locator('#recordsEarlier').click();
 assert.ok((await keyList('.card:not(.teacher-note)')).includes(mathKey),'old single record uses key fallback regardless of teacher');
 assert.ok((await keyList('.card:not(.teacher-note)')).includes(mixed),'explicit multiple subjects match by token');
 assert.equal(await page.locator('.card[data-key="english"], .card[data-key="other-class"]').count(),0);
 assert.equal(await page.locator('.card.teacher-note').count(),1,'class-wide notice stays visible');
 assert.equal(await page.locator('.card[data-key="math-A"] .record-subject').textContent(),'科目：数学');
 assert.deepEqual(await page.locator('.card[data-key="'+mixed+'"] .record-subject').allTextContents(),['科目：英語','科目：数学']);
 await page.locator('#recordSubject').selectOption('英語');
 assert.equal(new URL(page.url()).searchParams.get('subject'),'英語');
 assert.equal(await page.locator('.card[data-key="english"]').count(),1);
 assert.equal(await page.locator('.card[data-key="math-A"]').count(),0);
 await page.locator('#recordSubject').selectOption('');
 assert.equal(new URL(page.url()).searchParams.has('subject'),false);
 assert.equal(await page.locator('.card[data-key="math-A"]').count(),1);
 await page.goto(url+'&subject='+encodeURIComponent('英語+数学'));await loaded();
 assert.equal(await page.locator('#recordSubject').inputValue(),'英語+数学');
 assert.equal(await page.locator('.card[data-key="english"]').count(),1);
 assert.equal(await page.locator('.card[data-key="japanese"]').count(),0);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
 assert.deepEqual(errors,[]);
 await ctx.close();
 console.log('PASS '+width+'px: scope, handoff, seven-day lookback, mixed subjects, shared note, URL persistence');
}
async function generator(browser){
 const ctx=await browser.newContext({viewport:{width:390,height:900},isMobile:true,hasTouch:true,timezoneId:'Asia/Tokyo'}),page=await ctx.newPage();
 await page.clock.setFixedTime(new Date('2026-10-07T03:00:00Z'));
 await boundary(ctx);
 await page.goto('https://test.local/schedule_generator.php');
 await page.waitForFunction(()=>window.Generator?.rows().length>0);
 await page.locator('.generator-slot[data-date="2026/10/07"][data-slot="①"] .lesson').first().tap();
 await page.locator('#modal .lesson-detail-shortcuts a[href^="lesson_records.html"]').waitFor();
 for(const href of [await page.locator('#modal .lesson-detail-shortcuts a[href^="lesson_records.html"]').getAttribute('href'),await page.locator('#generatorRecordListLink').getAttribute('href')]){
  const u=new URL(href,page.url());assert.equal(u.searchParams.get('class'),'検証クラス');assert.equal(u.searchParams.get('subject'),'英語');
 }
 await ctx.close();
 console.log('PASS 390px generator detail: new and legacy links open class + subject');
}
async function lessonDetails(browser){
 const day='2026-10-07', expected='検証クラス';
 for(const entry of ['teacher2026summer.html','teacher2026summer_vertical.html','lesson_group.html']){
  const ctx=await browser.newContext({viewport:{width:390,height:900},isMobile:true,hasTouch:true,timezoneId:'Asia/Tokyo'}),page=await ctx.newPage();
  const checked=async locator=>{
   await locator.first().waitFor();
   const urls=await locator.evaluateAll(nodes=>nodes.map(e=>e.href));
   assert(urls.length>0);
   for(const href of urls){const u=new URL(href);assert.equal(u.searchParams.get('class'),expected);assert.equal(u.searchParams.get('subject'),'英語');}
  };
  try{
   await page.clock.setFixedTime(new Date('2026-10-07T03:00:00Z'));
   const group=entry==='lesson_group.html';
   await boundary(ctx,{linked:group});
   await page.goto('https://test.local/'+entry+(group?'?id='+'a'.repeat(24):'?teacher='+encodeURIComponent('検証講師')));
   if(group){await page.waitForFunction(()=>new URL(document.getElementById('groupRecords').href,location.href).searchParams.has('subject'));await checked(page.locator('#groupRecords'));}
   else{await page.locator('#schedule .event[data-date="'+day+'"]').first().click();await checked(page.locator('#teacherOpsModal .lesson-detail-shortcuts a[href^="lesson_records.html?class="]'));}
  }finally{await ctx.close();}
 }
 console.log('PASS 390px single/linked lesson detail: current class and subject passed');
}
(async()=>{const browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,headless:true,args:['--no-sandbox']}:{channel:'msedge',headless:true});try{for(const width of [390,1280])await subjects(browser,width);await generator(browser);await lessonDetails(browser);}finally{await browser.close();}})().catch(error=>{console.error(error);process.exitCode=1;});
