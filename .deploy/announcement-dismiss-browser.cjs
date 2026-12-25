// Regression: per-browser notice display preference, never a publication change.
const {test}=require('node:test'),assert=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs'),http=require('node:http');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');

test('お知らせを時間割だけで非表示にする（PC・スマホ）',async()=>{
 const root=path.resolve(__dirname,'..'),notice='a'.repeat(24);
 const events=[
  {id:notice,title:'12月24日（木）より冬期講習時間割',kind:'notice',category:'announcement',body:'各自の予定表をご確認ください。',startDate:'2026-12-24',endDate:'2026-12-25',targetClasses:[]},
  {id:'b'.repeat(24),title:'別のお知らせ',kind:'notice',category:'announcement',body:'',startDate:'2026-12-24',endDate:'2026-12-24',targetClasses:[]},
  {id:'c'.repeat(24),title:'模試のお知らせ',kind:'notice',category:'mock',body:'',startDate:'2026-12-24',endDate:'2026-12-24',targetClasses:['対象クラス']},
 ];
 let writes=0;
 const schedule=(student)=>`<!doctype html><html lang="ja"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="calendar-events.css"><body>
 <section id="studentGlobalCountdowns" hidden></section>
 <div id="${student?'schedule':'gridWrap'}"><section><strong class="whole-day-events-label"></strong><div class="ce-day-events" data-calendar-date="2026-12-24" data-calendar-full="1"></div></section><section><strong class="whole-day-events-label"></strong><div class="ce-day-events" data-calendar-date="2026-12-25" data-calendar-full="1"></div></section></div>
 <script>window.currentStudent=sessionStorage.getItem('fiction-student')||'検証A';window.StudentSchedule={getStudentName:()=>window.currentStudent};
 window.Workspace={esc:s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;'),api:p=>fetch(p).then(r=>r.json())};
 window.StaffAuth={ready:Promise.resolve(),user:${student?'null':'{id:"fictional-teacher",role:"teacher"}'}};</script><script src="calendar-view.js"></script></body></html>`;
 const server=http.createServer((req,res)=>{
  const u=new URL(req.url,'http://localhost');
  if(u.pathname==='/student.html'||u.pathname==='/teacher2026summer.html'){res.setHeader('Content-Type','text/html; charset=utf-8');return res.end(schedule(u.pathname==='/student.html'));}
  if(u.pathname==='/calendar_events_api.php'||u.pathname==='/staff_auth_api.php'){
   if(req.method!=='GET')writes++;
   res.setHeader('Content-Type','application/json');
   return res.end(JSON.stringify(u.pathname==='/staff_auth_api.php'?{ok:true,user:null,csrf:''}:u.searchParams.has('id')?{ok:true,event:events.find(e=>e.id===u.searchParams.get('id'))}:{ok:true,events,schools:[]}));
  }
  const f=path.join(root,path.basename(u.pathname));
  if(!fs.existsSync(f)){res.statusCode=404;return res.end();}
  const ext=path.extname(f);
  res.setHeader('Content-Type',({'html':'text/html','js':'application/javascript','css':'text/css'})[ext.slice(1)]||'text/plain');
  fs.createReadStream(f).pipe(res);
 });
 let browser;
 try{
  await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port;
  browser=await chromium.launch({executablePath:process.env.BROWSER_EXE||undefined,headless:true});
  for(const width of [360,1280]){
   const page=await browser.newPage({viewport:{width,height:740}});
   await page.goto(url+'/student.html');const cards=page.locator('[data-calendar-date]');
   const target=cards.getByRole('button',{name:'この情報を表示しない：'+events[0].title,exact:true});
   await target.first().waitFor();assert.equal(await target.count(),2);
   assert(await target.first().evaluate(e=>e.getBoundingClientRect().right<=innerWidth&&e.getBoundingClientRect().height>=28));
   await target.first().click();
   assert.equal(await target.count(),0);
   assert.equal(await cards.getByRole('link',{name:/別のお知らせ/}).count(),1);
   assert.equal(await cards.getByRole('link',{name:/模試のお知らせ/}).count(),1);
   assert.equal(await cards.getByRole('button',{name:/模試/}).count(),0);
   await page.reload();await cards.getByRole('link',{name:/別のお知らせ/}).waitFor();assert.equal(await target.count(),0);
   await page.evaluate(()=>{window.currentStudent='検証B';document.dispatchEvent(new Event('student-selection-changed'));});
   await target.first().waitFor();
   await page.evaluate(()=>{window.currentStudent='検証A';document.dispatchEvent(new Event('student-selection-changed'));});
   await cards.getByRole('link',{name:/別のお知らせ/}).waitFor();assert.equal(await target.count(),0);
   await page.getByRole('link',{name:'学校行事・塾のお知らせ一覧',exact:true}).click();
   await page.getByRole('heading',{name:events[0].title,exact:true}).waitFor();
   await page.locator('a[href="notices.html?id='+notice+'"]').click();
   await page.getByText(events[0].body,{exact:true}).waitFor();
   await page.goto(url+'/teacher2026summer.html');await target.first().waitFor();
   await target.first().click();assert.equal(await target.count(),0);
   await page.goto(url+'/student.html');await page.getByRole('button',{name:'非表示のお知らせを戻す'}).click();
   await target.first().waitFor();assert.equal(await target.count(),2);
   await page.goto(url+'/teacher2026summer.html');await cards.getByRole('link',{name:/別のお知らせ/}).waitFor();assert.equal(await target.count(),0);
   await page.close();
  }
  assert.equal(writes,0);
 }finally{await browser?.close();server.close();}
});
