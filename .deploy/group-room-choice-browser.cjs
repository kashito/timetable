// Real linked-detail page and scripts. All HTTP responses are synthetic; no production API is contacted.
const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {boundary}=require('./homework-detail-browser.cjs');
const standardRooms=['','青','黄','白','PC','ガラス','緑','自宅可','自由','その他'];
const cases=[
 {name:'literal unset to white, including failed-save retry',room:'未設定',target:'白',retry:true},
 {name:'literal unset preserved without selecting another room',room:'未設定'},
 {name:'empty room preserved with no room catalog',room:''},
 {name:'existing custom room preserved exactly',room:' 別館 & "A"<室> '},
 {name:'custom sentinel stored as a real room is preserved',room:'__CUSTOM__'},
 {name:'new custom room requires an explicit nonempty name',room:'',custom:'特別教室 <A>&'},
 {name:'literal unset can explicitly change to the empty room',room:'未設定',target:''},
];
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true});
 try{for(const width of [1280,390])for(const scenario of cases){
  const context=await browser.newContext({viewport:{width,height:900},isMobile:width<500,hasTouch:width<500,timezoneId:'Asia/Tokyo'});
  try{
   await context.route('**/*',route=>route.abort('blockedbyclient'));
   await boundary(context,{linked:true});
   const id='a'.repeat(24),date='2026-12-25',teacher='検証講師',className='入試過去問実践';
   const slots=['③','④'],start=['15:10','16:10'],end=['16:00','17:00'],sources=['fixture-group:third','fixture-group:fourth'];
   const record={memo:'保護する連結カルテ',homework:'保護する宿題',dueHomework:'保護する予習'};
   let room=scenario.room;const writes=[],pageErrors=[];
   const rows=()=>slots.map((slot,i)=>({'日付':date,'時間番号':slot,'クラス':className,'担当講師':teacher,'教室':room,'開始':start[i],'終了':end[i],'種別':'授業','科目':'英語','給与区分':i?'高校生':'中学生',_sourceKey:sources[i]}));
   const group=()=>({id,key:'GROUP:'+id,date,teacher,className,sources,slots:slots.join(''),room,start:start[0],end:end[1],active:true,mealBreak:true,lessonKeys:slots.map(s=>[date,s,className,teacher,'授業','英語'].join('|'))});
   await context.route('**/lesson_group_api.php?*',route=>{
    if(new URL(route.request().url()).searchParams.get('id')!==id)return route.fallback();
    return route.fulfill({json:{ok:true,group:group(),record,members:rows().map((row,i)=>({row,key:group().lessonKeys[i],state:{attendance:{'検証生徒':'出席'}},record:{memo:'個別カルテ'}})),students:['検証生徒'],regularStudents:['検証生徒'],invitedStudents:[],availableStudents:['検証生徒'],version:'fixture'}});
   });
   await context.route('**/lesson_group_move_api.php*',route=>{
    if(route.request().method()==='POST'){
     const payload=route.request().postDataJSON();writes.push(payload);
     if(scenario.retry&&writes.length===1)return route.fulfill({status:500,json:{ok:false,error:'保存エラーの検証'}});
     room=payload.room;return route.fulfill({json:{ok:true,group:group()}});
    }
    // In particular, there is no room catalog. Every standard room must still be available.
    return route.fulfill({json:{ok:true,version:'fixture',group:group(),rows:rows(),teachers:[teacher],options:{}}});
   });
   const page=await context.newPage();page.setDefaultTimeout(7000);page.on('pageerror',e=>pageErrors.push(e.message));
   await page.clock.setFixedTime(new Date('2026-12-25T03:00:00Z'));
   await page.goto('https://test.local/lesson_group.html?id='+id);
   await page.getByRole('button',{name:'授業を変更',exact:true}).click();
   const dialog=page.locator('#groupScheduleDialog'),select=dialog.getByRole('combobox',{name:'教室',exact:true}),free=dialog.getByLabel('教室名を入力'),save=dialog.getByRole('button',{name:'変更を保存',exact:true});
   assert.equal(await select.inputValue(),scenario.room);
   const values=await select.locator('option').evaluateAll(options=>options.map(o=>o.value));
   for(const value of standardRooms)assert(values.includes(value),'missing standard room: '+value);
   assert(values.includes(scenario.room),'missing existing room');
   assert.equal(new Set(values).size,values.length,'custom-entry sentinel must not collide with a stored room');
   assert.equal(await free.isVisible(),false);
   assert.equal(await free.evaluate(input=>input.required),false);
   if(scenario.room==='未設定'){
    assert.equal(await select.getByRole('option',{name:'未設定',exact:true}).getAttribute('value'),'');
    assert.equal(await select.getByRole('option',{name:'未設定（現在の登録名）',exact:true}).getAttribute('value'),'未設定');
   }
   if(scenario.retry||scenario.custom){
    await select.selectOption({label:'その他（自由入力）'});
    assert.equal(await free.isVisible(),true);assert.equal(await free.evaluate(input=>input.required),true);
    if(scenario.custom){
     await free.fill('');await save.click();assert.equal(writes.length,0);assert.equal(await free.evaluate(input=>input.validity.valueMissing),true);
     await free.fill('   ');await save.click();await dialog.getByText('教室名を入力するか「未設定」を選んでください。',{exact:true}).waitFor();assert.equal(writes.length,0);
     await free.fill(scenario.custom);
    }else await free.fill('自由入力の下書き');
   }
   if(Object.hasOwn(scenario,'target')){
    await select.selectOption(scenario.target);
    assert.equal(await free.isVisible(),false);assert.equal(await free.evaluate(input=>input.required),false);
   }
   assert.equal(await dialog.evaluate(d=>d.scrollWidth>d.clientWidth+1),false,'dialog must not overflow horizontally');
   await save.click();
   if(scenario.retry){
    await dialog.getByText('保存エラーの検証',{exact:true}).waitFor();
    assert.equal(room,scenario.room,'failed save must leave the source record intact');
    assert.equal(await select.inputValue(),scenario.target);
    await save.click();
   }
   await page.getByText('授業を変更しました。',{exact:true}).waitFor();
   const expected=Object.hasOwn(scenario,'target')?scenario.target:scenario.custom??scenario.room;
   assert.equal(writes.length,scenario.retry?2:1);
   if(scenario.retry)assert.deepEqual(writes[0],writes[1],'retry must retain request identity and edits');
   const payload=writes.at(-1);
   assert.deepEqual([payload.sourceKey,payload.date,payload.slot,payload.room,payload.teacher,payload.version],[sources[0],date,slots[0],expected,teacher,'fixture']);
   assert.equal(typeof payload.requestId,'string');assert(payload.requestId.length>0);
   assert.deepEqual(Object.keys(payload).sort(),['sourceKey','date','slot','room','teacher','version','requestId'].sort(),'unchanged class, time, subject, type and mixed payroll settings must not be overwritten');
   assert.equal(await page.locator('#groupMemo').inputValue(),record.memo);
   assert.equal(await page.locator('#groupHomework').inputValue(),record.homework);
   assert.equal(await page.locator('#groupDueHomework').inputValue(),record.dueHomework);
   assert.equal(room,expected);
   assert.deepEqual(pageErrors,[]);
   console.log('PASS '+width+'px: '+scenario.name);
  }finally{await context.close();}
 }}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
