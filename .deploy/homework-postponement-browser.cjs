const {test}=require('node:test'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {boundary}=require('./homework-detail-browser.cjs');
const now=new Date('2026-10-07T03:00:00Z');
const task='前回の宿題',id='hwx_'+'a'.repeat(32);
test('講師の先送り・復活：単独詳細、連結詳細、生徒画面',async()=>{
 const browser=await chromium.launch({executablePath:process.env.BROWSER_EXE||undefined,headless:true});
 try{
  for(const linked of [false,true]){
   const width=linked?360:1280;
   const c=await browser.newContext({viewport:{width,height:844},timezoneId:'Asia/Tokyo'}),t=await c.newPage();
   await t.clock.setFixedTime(now);await boundary(c,{linked});
   let item={id,text:task,revision:'0',checked:false,postponed:false,kind:'next',className:'検証クラス',dueDate:'2026-10-07',assignedDate:'2026-10-06',attachments:[]};
   let writes=0,failOnce=true;
   const response=()=>({ok:true,canPostpone:true,date:'2026-10-06',endTime:'14:10',serverNow:now.toISOString(),items:[item]});
   await c.route('**/lesson_record_api.php?action=previous_homework&*',r=>r.fulfill({json:response()}));
   await c.route('**/homework_explanation_api.php',r=>{
     const data=r.request().postDataJSON();
     if(failOnce){failOnce=false;return r.fulfill({status:500,json:{ok:false,error:'保存を再試行してください'}});}
     assert.equal(data.taskId,id);assert.equal(data.expectedRevision,item.revision);
     item={...item,revision:String(++writes),postponed:data.action==='postpone',checked:data.checked??false};
     return r.fulfill({json:{ok:true,item}});
   });
   await t.goto(linked?'https://test.local/lesson_group.html?id='+'a'.repeat(24):'https://test.local/teacher2026summer_vertical.html?teacher='+encodeURIComponent('検証講師'));
   if(!linked)await t.locator('#schedule .event[data-date="2026-10-07"]').first().click();
   const box=t.locator('.recording-previous:visible').first(),move=box.getByRole('button',{name:task+'を先送り'}),restore=box.getByRole('button',{name:task+'を復活'});
   await move.click();await box.getByRole('alert').waitFor();assert.equal(await move.isVisible(),true);
   await move.click();await restore.waitFor({timeout:6000});assert.equal(await box.locator('.recording-homework-list input').count(),0);
   assert.match(await box.locator('.recording-homework-postponed summary').innerText(),/1件/);
   assert.equal(await box.evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
   const sc=await browser.newContext({viewport:{width,height:844},timezoneId:'Asia/Tokyo'}),s=await sc.newPage();
   await s.clock.setFixedTime(now);await boundary(sc,{student:true,linked});
   await sc.route('**/student_homework_api.php?*',r=>r.fulfill({json:{ok:true,items:item.postponed?[]:[{...item,targetKeys:[]}]}}));
   await sc.route('**/lesson_record_api.php?action=homework*',r=>r.fulfill({json:{ok:true,records:{}}}));
   await s.goto('https://test.local/student.html?name='+encodeURIComponent('検証生徒'));await s.locator('#studentConfirmOk').click();
   await s.locator('#studentHomeworkToggle').click();
   assert.doesNotMatch(await s.locator('#studentHomeworkBody').textContent(),new RegExp(task));
   assert.equal(await s.getByRole('button',{name:/先送り|復活/}).count(),0);
   await restore.click();await move.waitFor();assert.equal(writes,2);
   assert.equal(await box.getByRole('checkbox',{name:new RegExp(task)}).isChecked(),false);
   await s.evaluate(()=>StudentHomeworkHub.refresh());
   await s.locator('#studentHomeworkBody').getByText(task,{exact:true}).waitFor();
   await sc.close();await c.close();
  }
 }finally{await browser.close();}
});
