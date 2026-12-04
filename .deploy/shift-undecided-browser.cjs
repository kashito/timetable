const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {boundary}=require('./homework-detail-browser.cjs');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true});
 try{
  for(const mobile of [false,true]){
   const c=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1280,height:900},isMobile:mobile,hasTouch:mobile,timezoneId:'Asia/Tokyo'});
   const p=await c.newPage(), errors=[], writes=[];
   try{
    p.on('pageerror',e=>errors.push(e.message));
    await p.clock.setFixedTime(new Date('2026-10-07T03:00:00Z'));
    await boundary(c,{linked:true});
    const teacher='検証講師', entries=[
      {teacher,date:'2026/10/8',slots:[],allDay:false,availabilitySubmitted:true,note:'既存勤務'},
      {teacher,date:'2026-10-09',slots:['②'],allDay:false},
      {teacher,date:'2026-10-10',slots:[],allDay:false},
      {teacher:'別の先生',date:'2026-10-07',slots:[],allDay:true}
    ];
    await c.route('**/teacher_ng_api.php*',r=>{
     if(r.request().method()==='POST'){
      const data=r.request().postDataJSON();writes.push(data);
      for(const day of data.days)entries.push({...day,teacher:data.teacher,allDay:day.slots.length===11,availabilitySubmitted:true});
     }
     return r.fulfill({json:{ok:true,entries}});
    });
    await p.goto('https://test.local/availability.html?date=2026-10-07');
    const status=d=>p.locator('[data-shift-date="2026-10-'+d+'"] .shift-date-status');
    const checkbox=(d,s)=>p.locator('input[data-date="2026-10-'+d+'"][data-slot="'+s+'"]');
    const press=el=>mobile?el.tap():el.click();
    await status('07').waitFor();
    assert.equal(await status('07').textContent(),'未定');
    assert.equal(await status('08').textContent(),'全コマOK');
    assert.equal(await status('09').textContent(),'一部NG');
    assert.equal(await status('10').textContent(),'未定');
    assert.equal(await p.locator('#availabilitySave').isEnabled(),false);
    await p.locator('#availabilityMode').selectOption('ok');
    assert.equal(await checkbox('07','①').isChecked(),false);
    assert.equal(await checkbox('08','①').isChecked(),true);
    await press(checkbox('07','③'));
    assert.equal(await status('07').textContent(),'一部NG（未保存）');
    assert.equal(await checkbox('07','①').isChecked(),false);
    await press(p.getByRole('button',{name:'2026-10-10 全コマOK',exact:true}));
    assert.equal(await status('10').textContent(),'全コマOK（未保存）');
    await press(p.locator('#availabilitySave'));
    await p.getByText('2日分を保存しました。',{exact:true}).waitFor();
    assert.deepEqual(writes[0].days.map(x=>x.date),['2026-10-07','2026-10-10']);
    assert.equal(writes[0].days[0].slots.length,10);
    assert(!writes[0].days[0].slots.includes('③'));
    assert.deepEqual(writes[0].days[1].slots,[]);
    assert.equal(await status('11').textContent(),'未定');
    assert.equal(await status('08').textContent(),'全コマOK');
    await p.reload();
    await status('10').waitFor();
    assert.equal(await status('10').textContent(),'全コマOK');
    assert.equal(await status('11').textContent(),'未定');
    await p.goto('https://test.local/schedule_generator.php');
    const date=p.locator('[data-availability-date="2026/10/11"]').first();
    await date.waitFor();
    await press(date);
    const shift=p.locator('#teacherAvailabilityPanel [data-availability-teacher="'+teacher+'"]');
    await shift.getByText('未定',{exact:true}).waitFor();
    assert.equal(await shift.locator('.teacher-av-slot.ok').count(),0);
    await press(p.locator('#teacherAvailabilityPanel [data-close-availability]'));
    await press(p.locator('[data-availability-date="2026/10/07"]').first());
    await shift.locator('.teacher-av-slot.ok').waitFor();
    assert.equal(await shift.locator('.teacher-av-slot.ng').count(),10);
    assert.equal(await shift.getByText('未定',{exact:true}).count(),0);
    assert.deepEqual(errors,[]);
    console.log((mobile?'Mobile':'Desktop')+' shift grid and generator: undecided, legacy/explicit OK–NG, touched-only save and reload');
   }finally{await c.close();}
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
