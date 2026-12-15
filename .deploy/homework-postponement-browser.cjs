const {test}=require('node:test'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {boundary}=require('./homework-detail-browser.cjs');
const now=new Date('2026-10-07T07:59:00Z'),expired=new Date('2026-10-07T08:01:00Z');
const dueAt='2026-10-07T17:00:00+09:00',lessonKey='2026-10-07|①|検証クラス|検証講師|授業|英語';
const task='前回の宿題',id='hwx_'+'a'.repeat(32);
test('講師の先送り・復活：単独詳細、連結詳細、生徒画面',{timeout:25000},async()=>{
 const browser=await chromium.launch({executablePath:process.env.BROWSER_EXE||undefined,headless:true});
 try{
  for(const linked of [false,true]){
   const width=linked?360:1280;
   const c=await browser.newContext({viewport:{width,height:844},timezoneId:'Asia/Tokyo'}),t=await c.newPage();
   await t.clock.setFixedTime(now);await boundary(c,{linked});
   let item={id,text:task,revision:'0',checked:false,postponed:false,kind:'next',className:'検証クラス',dueDate:'2026-10-07',dueAt,dueTime:'17:00',assignedDate:'2026-10-06',attachments:[]};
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
   const sc=await browser.newContext({viewport:{width,height:844},timezoneId:'Asia/Tokyo'}),s=await sc.newPage();
   s.setDefaultTimeout(5000);await s.clock.setFixedTime(now);await boundary(sc,{student:true,linked});
   const locallyHidden={...item,id:'hwx_'+'b'.repeat(32),text:'生徒だけが非表示にした宿題',targetKeys:[]};
   await sc.route('**/student_homework_api.php?*',r=>r.fulfill({json:{ok:true,items:[locallyHidden,...(item.postponed?[]:[{...item,targetKeys:[lessonKey]}])]}}));
   await sc.route('**/lesson_record_api.php?action=homework*',r=>r.fulfill({json:{ok:true,records:{}}}));
   await s.goto('https://test.local/student.html?name='+encodeURIComponent('検証生徒'));await s.locator('#studentConfirmOk').click();
   await s.locator('#studentHomeworkToggle').click();
   await s.evaluate(()=>StudentHomeworkHub.refresh());
   const body=s.locator('#studentHomeworkBody');
   await body.locator('[data-homework-hide="'+locallyHidden.id+'"]').click();
   await body.locator('[data-homework-hide="'+id+'"]').click();
   assert.equal(await body.locator('[data-homework-restore="'+id+'"]').count(),1);
   await s.locator('.event-card[data-date="2026-10-07"]').first().click();
   const detail=s.locator('#modalBody .detail-homework');
   await detail.locator("[data-student-homework-complete="+id+"]").waitFor();

   await move.click();await restore.waitFor({timeout:6000});assert.equal(await box.locator('.recording-homework-list input').count(),0);
   assert.match(await box.locator('.recording-homework-postponed summary').innerText(),/1件/);
   assert.equal(await box.evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
   await s.evaluate(()=>StudentHomeworkHub.refresh());
   assert.doesNotMatch(await body.textContent(),new RegExp(task));
   assert.equal(await body.locator('[data-homework-restore="'+locallyHidden.id+'"]').count(),1);
   assert.equal(await body.locator('[data-homework-restore="'+id+'"]').count(),0);
   assert.equal(await detail.isVisible(),false);
   assert.doesNotMatch(await s.locator('#modalBody').textContent(),new RegExp(task));
   assert.equal(await s.getByRole('button',{name:/先送り|復活/}).count(),0);

   await t.clock.setFixedTime(expired);await s.clock.setFixedTime(expired);
   await restore.click();await move.waitFor();assert.equal(writes,2);
   assert.equal(item.dueAt,dueAt);
   assert.equal(await box.getByRole('checkbox',{name:new RegExp(task)}).isChecked(),false);
   await s.evaluate(()=>StudentHomeworkHub.refresh());
   await detail.locator("[data-student-homework-complete="+id+"]").waitFor();
   assert.equal(await detail.locator("[data-student-homework-complete="+id+"]").count(),1);
   assert.match(await detail.innerText(),/17:00/);
   assert.equal(await detail.getByRole('checkbox').isChecked(),false);
   assert.equal(await body.locator('[data-homework-restore="'+id+'"]').count(),1);
   await s.keyboard.press('Escape');
   if(await s.locator('#modal').isVisible())await s.locator('#modalClose').click();
   await body.locator('details').filter({has:s.locator('[data-homework-restore="'+id+'"]')}).locator('summary').click();
   await body.locator('[data-homework-restore="'+id+'"]').click();
   const row=body.locator('.student-homework-hub-item').filter({hasText:task});
   assert.equal(await row.count(),1);
   assert.match(await row.innerText(),/17:00.*期限を過ぎています/);
   assert.equal(await row.getByRole('checkbox').isChecked(),false);
   await sc.close();await c.close();
  }
 }finally{await browser.close();}
});
