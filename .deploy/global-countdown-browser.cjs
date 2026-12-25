// Browser regression with isolated route fixtures; real authorization is tested in test_events_group.py.
const {test}=require('node:test'),assert=require('node:assert/strict');
const {spawn}=require('node:child_process'),net=require('node:net'),path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');

test('全塾生カウントダウン：掲示板で公開し、対象不明の個人予定から除外',async()=>{
 const socket=net.createServer();await new Promise(r=>socket.listen(0,'127.0.0.1',r));
 const port=socket.address().port;await new Promise(r=>socket.close(r));
 const url='http://127.0.0.1:'+port;
 const server=spawn(process.env.PYTHON_BIN||'python3',['-m','http.server',String(port),'--bind','127.0.0.1','--directory',path.resolve(__dirname,'..')],{stdio:'ignore'});
 let browser;
 try{
  for(let i=0;;i++){try{await fetch(url+'/notices.html');break;}catch(e){if(i>=60)throw e;await new Promise(r=>setTimeout(r,50));}}
  browser=await chromium.launch({executablePath:process.env.BROWSER_EXE||undefined,headless:true});
  let published=[],role='admin',posted=[];
  const setup=async page=>{
   await page.clock.install({time:new Date('2026-12-14T14:59:00Z')});
   await page.route('**/staff_auth_api.php',r=>r.fulfill({json:{ok:true,user:role?{id:role,role,name:'検証'}:null,csrf:'synthetic-test'}}));
   await page.route('**/calendar_events_api.php*',async r=>{
    if(r.request().method()==='POST'){
     assert.equal(role,'admin');assert.equal(r.request().headers()['x-csrf-token'],'synthetic-test');
     const data=r.request().postDataJSON();posted.push(data);
     if(posted.length===1)return r.fulfill({status:500,json:{ok:false,error:'検証：通信失敗'}});
     published=[{...data,id:'a'.repeat(24),schoolName:'',version:'fixture'}];
     return r.fulfill({json:{ok:true,event:published[0]}});
    }
    return r.fulfill({json:{ok:true,events:published,schools:[{id:'school-a',name:'検証学園'}],classes:['検証組']}});
   });
  };
  const page=await browser.newPage({viewport:{width:360,height:760}});await setup(page);
  await page.goto(url+'/notices.html');
  await page.getByRole('button',{name:'＋ 全塾生カウントダウン'}).click();
  const form=page.locator('#ceEditorForm');
  assert.deepEqual(await form.locator('input').evaluateAll(a=>a.map(x=>x.name)),['title','date']);
  assert.equal(await form.locator('[name=date]').inputValue(),'');
  assert.equal(await form.locator('[name=date]').getAttribute('min'),'2026-12-14');
  await form.locator('[name=title]').fill('私立高校入試');
  await form.locator('[name=date]').fill('2026-12-15');
  await page.getByRole('button',{name:'公開して作成'}).click();
  await page.getByText('検証：通信失敗').waitFor();
  assert.equal(await form.locator('[name=title]').inputValue(),'私立高校入試');
  await page.getByRole('button',{name:'公開して作成'}).click();
  await page.getByText('掲示板向けに公開しました。').waitFor();
  assert.deepEqual(posted[0],posted[1]);
  const {requestId,...event}=posted[1];assert.match(requestId,/^[0-9a-f]{32}$/);
  assert.deepEqual(event,{action:'event_save',kind:'notice',category:'event',title:'私立高校入試',startDate:'2026-12-15',endDate:'2026-12-15',body:'',targetClasses:[],published:true,archived:false,removeImage:false});
  assert.equal(await page.locator('#calendarManageList h3').innerText(),'私立高校入試');
  await page.locator('#calendarManageList [data-event-edit]').click();
  assert.equal(await page.locator('#ceEditorForm [name=startDate]').inputValue(),'2026-12-15');
  await page.getByRole('button',{name:'閉じる',exact:true}).click();
  await page.goto(url+'/countdown.html?school=school-a');
  await page.locator('#countdownRows h2').waitFor();
  assert.equal(await page.locator('#countdownRows h2').innerText(),'私立高校入試');

  role=null;const student=await browser.newPage({viewport:{width:360,height:760}});await setup(student);
  published.push({...published[0],id:'b'.repeat(24),title:'クラス別',targetClasses:['検証組']},
   {...published[0],id:'c'.repeat(24),title:'学校別',kind:'school',schoolId:'school-a'},
   {...published[0],id:'d'.repeat(24),title:'終了済み',startDate:'2026-12-13'});
  await student.goto(url+'/student.html');
  await student.waitForFunction(()=>window.CalendarView?.loaded);
  assert.equal(await student.locator('.ce-countdown').count(),0);
  assert.equal(await student.locator('#studentGlobalCountdowns').count(),0);
  await student.evaluate(()=>{
   window.StudentSchedule={getStudentName:()=>'検証生徒'};
   const host=document.querySelector('#schedule');
   for(const d of ['2026-12-14','2026-12-15']){
    const div=document.createElement('div');div.dataset.calendarDate=d;host.append(div);
   }
   document.dispatchEvent(new Event('student-selection-changed'));
  });
  const days=student.locator('[data-calendar-date]');
  await days.getByRole('link',{name:/クラス別/}).first().waitFor({timeout:5000});
  assert.equal(await days.getByRole('link',{name:/私立高校入試/}).count(),0);
  assert.equal(await days.getByRole('link',{name:/学校別/}).count(),0);
  await student.clock.fastForward(61000);
  assert.equal(await days.getByRole('link',{name:/私立高校入試/}).count(),0);
  await student.evaluate(()=>{window.StudentSchedule.getStudentName=()=>'';document.dispatchEvent(new Event('student-selection-changed'));});
  await student.waitForFunction(()=>window.CalendarView.loaded);
  assert.equal(await days.locator('.ce-countdown').count(),0);
  role='teacher';await page.goto(url+'/notices.html');await page.locator('#noticeSchool').waitFor();
  assert.equal(await page.locator('#calendarCountdownNew').isVisible(),false);
 }finally{await browser?.close();server.kill();}
});
