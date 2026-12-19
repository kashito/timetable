const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {boundary}=require('./homework-detail-browser.cjs');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox']});
 try{
  for(const mobile of [false,true]){
   const c=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1280,height:900},isMobile:mobile,hasTouch:mobile,timezoneId:mobile?'America/Los_Angeles':'Asia/Tokyo'});
   const p=await c.newPage(), errors=[], writes=[];
   try{
    p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>d.accept());
    await p.clock.setFixedTime(new Date('2026-10-07T03:00:00Z'));
    await boundary(c,{linked:true});
    const teacher='検証講師', entries=[
      {teacher,date:'2026/10/8',slots:[],allDay:false,availabilitySubmitted:true,note:'既存勤務',updatedAt:'2026-10-06T18:24:00Z'},
      {teacher,date:'2026-10-09',slots:['②'],allDay:false},
      {teacher,date:'2026-10-10',slots:[],allDay:false},
      {teacher:'別の先生',date:'2026-10-07',slots:[],allDay:true,updatedAt:'2026-10-06T01:00:00Z'}
    ];
    let release;const hold=new Promise(resolve=>release=resolve);
    await c.route('**/teacher_ng_api.php*',async r=>{
     if(r.request().method()==='POST'){
      const data=r.request().postDataJSON();writes.push(data);
      if(writes.length===2)await hold;
      if(writes.length===3)return r.fulfill({status:500,json:{ok:false,error:'テスト通信エラー'}});
      for(const day of data.days){const i=entries.findIndex(e=>e.teacher===data.teacher&&e.date===day.date);if(i>=0)entries.splice(i,1);entries.push({...day,teacher:data.teacher,allDay:day.slots.length===11,availabilitySubmitted:true,updatedAt:'2026-10-07T03:00:00Z'});}
     }
     return r.fulfill({json:{ok:true,entries}});
    });
    await p.goto('https://test.local/availability.html?date=2026-10-07');
    const status=d=>p.locator('[data-shift-date="2026-10-'+d+'"] .shift-date-status');
    const updated=d=>p.locator('[data-shift-date="2026-10-'+d+'"] .shift-updated-at');
    const checkbox=(d,s)=>p.locator('input[data-date="2026-10-'+d+'"][data-slot="'+s+'"]');
    const press=el=>mobile?el.tap():el.click();
    async function pressSlot(el){
     if(mobile)await el.evaluate(input=>{
      const grid=input.closest('#availabilityGrid'),row=input.closest('tr');
      const view=grid.getBoundingClientRect(),sticky=row.querySelector('th').getBoundingClientRect();
      const r=input.getBoundingClientRect();grid.scrollLeft+=r.left+r.width/2-(sticky.right+view.right)/2;
      window.scrollBy(0,input.getBoundingClientRect().top-innerHeight/2);
     });
     return press(el);
    }
    await status('07').waitFor();
    assert.equal(await status('07').textContent(),'未定');
    assert.equal(await status('08').textContent(),'全コマOK');
    assert.equal(await status('09').textContent(),'一部NG');
    assert.equal(await status('10').textContent(),'未定');
    assert.match(await updated('08').textContent(),/2026\/10\/07 03:24/);
    assert.equal(await updated('09').textContent(),'更新時刻の記録なし');
    assert.equal(await updated('07').count(),0);
    assert.equal(await p.locator('#availabilitySave').count(),0);
    assert.equal(await p.locator('#availabilityRetry').isVisible(),false);
    const layout=()=>p.evaluate(()=>{
      const grid=document.getElementById('availabilityGrid'),r=grid.getBoundingClientRect();
      const row=grid.querySelector('[data-shift-date="2026-10-07"]');
      const button=row.querySelector('[data-day-mode="ok"]').getBoundingClientRect();
      return {scroll:grid.scrollLeft,visible:button.left>=r.left&&button.right<=r.right,
        left:button.right<=row.querySelector('.shift-date-info').getBoundingClientRect().left,
        columns:row.children.length};
    });
    const before=await layout();assert(before.visible&&before.left);assert.equal(before.columns,12);
    await p.locator('#availabilityGrid').evaluate(e=>e.scrollLeft=e.scrollWidth);
    const scrolled=await layout();assert(scrolled.scroll>0&&scrolled.visible&&scrolled.left);
    await press(p.getByRole('button',{name:'2026-10-12 終日NG',exact:true}));
    assert.equal((await layout()).scroll,scrolled.scroll);
    await status('12').getByText('終日NG',{exact:true}).waitFor();
    assert.equal(writes.length,1);assert.deepEqual(writes[0].days.map(x=>x.date),['2026-10-12']);
    await p.locator('#availabilityGrid').evaluate(e=>e.scrollLeft=0);
    await p.locator('#availabilityMode').selectOption('ok');
    assert.equal(await checkbox('07','①').isChecked(),false);
    assert.equal(await checkbox('08','①').isChecked(),true);
    await p.locator('#availabilityNote').fill('合成メモ');
    await pressSlot(checkbox('07','③'));
    assert.equal(await updated('07').count(),0);
    assert.equal(await checkbox('07','①').isChecked(),false);
    await status('07').getByText('一部NG（保存中）',{exact:true}).waitFor();
    assert.equal(writes[1].days[0].slots.length,10);
    assert.equal(writes[1].days[0].note,'合成メモ');
    await pressSlot(checkbox('07','④'));
    await press(p.getByRole('button',{name:'2026-10-10 全コマOK',exact:true}));
    release();
    await p.getByText(/自動保存できませんでした/).waitFor();
    assert.equal(await checkbox('07','③').isChecked(),true);
    assert.equal(await checkbox('07','④').isChecked(),true);
    assert.equal(await status('10').textContent(),'全コマOK（保存できていません）');
    await press(p.getByRole('button',{name:'保存を再試行',exact:true}));
    await p.getByText('2日分を保存しました。',{exact:true}).waitFor();
    for(const d of ['07','10'])assert.match(await updated(d).textContent(),/2026\/10\/07 12:00/);
    assert.match(await updated('08').textContent(),/03:24/);
    assert.deepEqual(writes[3].days.map(x=>x.date),['2026-10-07','2026-10-10']);
    assert.equal(writes[3].days[0].slots.length,9);
    assert(!writes[3].days[0].slots.includes('③')&&!writes[3].days[0].slots.includes('④'));
    assert.deepEqual(writes[3].days[1].slots,[]);
    assert.equal(await status('11').textContent(),'未定');
    assert.equal(await status('08').textContent(),'全コマOK');
    await p.reload();
    await status('10').waitFor();
    assert.equal(await status('10').textContent(),'全コマOK');
    assert.match(await updated('10').textContent(),/12:00/);
    assert.equal(await status('11').textContent(),'未定');
    await p.goto('https://test.local/schedule_generator.php');
    const date=p.locator('[data-availability-date="2026/10/11"]').first();
    await date.waitFor();
    await press(date);
    const shift=p.locator('#teacherAvailabilityPanel [data-availability-teacher="'+teacher+'"]');
    await shift.getByText('未定',{exact:true}).waitFor();
    assert.equal(await shift.locator('.teacher-av-slot.ok').count(),0);
    assert.equal(await shift.locator('.shift-updated-at').count(),0);
    await press(p.locator('#teacherAvailabilityPanel [data-close-availability]'));
    await press(p.locator('[data-availability-date="2026/10/07"]').first());
    await shift.locator('.teacher-av-slot.ok').first().waitFor();
    assert.equal(await shift.locator('.teacher-av-slot.ng').count(),9);
    assert.match(await shift.locator('.shift-updated-at').textContent(),/2026\/10\/07 12:00/);
    assert.equal(await shift.getByText('未定',{exact:true}).count(),0);
    await c.route('**/system_updates.php*',r=>r.fulfill({contentType:'text/html',body:fs.readFileSync(path.join(__dirname,'../system_updates.php'),'utf8').replace(/<\?php[\s\S]*?\?>/g,'')}));
    for(const endpoint of ['system_news_api','student_contact_api','lesson_tasks_api','incident_reports_api','shared_notes_api'])await c.route('**/'+endpoint+'.php*',r=>r.fulfill({json:{ok:true,articles:[],count:0,unread:0,pending:0}}));
    const notice={id:'fixture-notice',kind:'ng_change',author:teacher,createdAt:'2026-10-07T03:00:00Z',done:false,text:'2026-10-07：未定 → 一部NG\n2026-10-10：未定 → 全コマOK'};
    await c.route('**/staff_requests_api.php*',r=>{if(r.request().method()==='POST')notice.done=r.request().postDataJSON().done;return r.fulfill({json:{ok:true,items:[notice]}});});
    await p.goto('https://test.local/system_updates.php#staffRequestSection');
    await p.getByText(teacher+'先生がシフトを変更しました',{exact:true}).waitFor();
    assert.match(await p.locator('.shift-notice-detail').textContent(),/2026-10-07.*\n2026-10-10/);
    await p.waitForFunction(()=>document.getElementById('newsNoticeCount')?.textContent==='1');
    await press(p.locator('[data-request-id="fixture-notice"]'));
    await p.waitForFunction(()=>document.getElementById('newsNoticeCount')?.hidden);
    assert.deepEqual(errors,[]);

    console.log((mobile?'Mobile':'Desktop')+' shift grid and generator: autosave, in-flight changes, failed retry, reload, notices');
   }finally{await c.close();}
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
