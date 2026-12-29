// Regression for the linked lesson edit dialog; synthetic data only.
const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {boundary}=require('./homework-detail-browser.cjs');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true});
 try{for(const width of [1280,390]){
  const c=await browser.newContext({viewport:{width,height:900},isMobile:width<500,hasTouch:width<500,timezoneId:'Asia/Tokyo'});
  try{
   await boundary(c,{linked:true});
   const id='a'.repeat(24),key='GROUP:'+id,date='2026-10-07',teacher='検証講師';
   const start=['16:50','17:40'],end=['17:30','18:20'],slots=['⑤','⑥'],sources=['fixture-group:first','fixture-group:second'];
   const writes=[],record={memo:'元のカルテ',homework:'元の宿題'};
   const rows=()=>slots.map((slot,i)=>({'日付':date,'時間番号':slot,'クラス':'検証クラス','担当講師':teacher,'教室':'青','開始':start[i],'終了':end[i],'種別':'授業','科目':'英語',_sourceKey:sources[i]}));
   const group=()=>({id,key,date,teacher,className:'検証クラス',sources,slots:slots.join(''),room:'青',start:start[0],end:end[1],active:true,mealBreak:false,lessonKeys:slots.map(s=>[date,s,'検証クラス',teacher,'授業','英語'].join('|'))});
   await c.route('**/lesson_group_api.php?*',r=>{
    if(new URL(r.request().url()).searchParams.get('id')!==id)return r.fallback();
    return r.fulfill({json:{ok:true,group:group(),record,members:rows().map((row,i)=>({row,key:group().lessonKeys[i],state:{attendance:{'検証生徒':'出席'}},record:{}})),students:['検証生徒'],regularStudents:['検証生徒'],invitedStudents:[],availableStudents:['検証生徒'],version:'fixture'}});
   });
   await c.route('**/lesson_group_move_api.php*',r=>{
    if(r.request().method()==='POST'){
     const payload=r.request().postDataJSON();writes.push(payload);
     // Real server regression is exercised independently by Python tests.
     assert.equal(payload.startTime,'17:40');assert.equal(payload.endTime,'18:40');
     start[0]='17:40';end[0]='18:05';start[1]='18:15';end[1]='18:40';
     return r.fulfill({json:{ok:true,group:group()}});
    }
    return r.fulfill({json:{ok:true,version:'fixture',group:group(),rows:rows(),teachers:[teacher],options:{className:['検証クラス'],subject:['英語']}}});
   });
   const p=await c.newPage();p.setDefaultTimeout(9000);await p.clock.setFixedTime(new Date('2026-10-07T03:00:00Z'));
   await p.goto('https://test.local/lesson_group.html?id='+id);
   const edit=p.getByRole('button',{name:'授業を変更',exact:true});await edit.click();
   const d=p.locator('#groupScheduleDialog');
   await d.getByLabel('開始',{exact:true}).fill('17:40');
   await d.getByLabel('終了',{exact:true}).fill('18:40');
   await d.getByRole('button',{name:'変更を保存'}).click();
   await p.getByText('授業を変更しました。',{exact:true}).waitFor();
   assert.equal(writes.length,1);assert.equal(writes[0].slot,'⑤');assert.equal(writes[0].sourceKey,sources[0]);
   await edit.click();
   assert.equal(await d.getByLabel('開始',{exact:true}).inputValue(),'17:40');assert.equal(await d.getByLabel('終了',{exact:true}).inputValue(),'18:40');
   await d.getByRole('button',{name:'キャンセル'}).click();
   assert.equal(await p.locator('#groupMemo').inputValue(),record.memo);
   console.log('PASS '+width+'px: linked edit accepts 17:40–18:40, preserves group and reloads exact bounds');
  }finally{await c.close();}
 }}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
