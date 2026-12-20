// Real linked-detail UI, isolated responses. The PHP integration test verifies the actual record migration.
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
   const start=['13:30','14:20'],end=['14:10','15:00'],slots=['①','②'],sources=['fixture-group:first','fixture-group:second'];
   let className='変更前のクラス',writes=[];
   const target='既存の別クラス',record={memo:'元のカルテ',homework:'元の宿題'};
   const rows=()=>slots.map((slot,i)=>({'日付':date,'時間番号':slot,'クラス':className,'担当講師':teacher,'教室':'青','開始':start[i],'終了':end[i],'種別':'授業','科目':'英語',_sourceKey:sources[i]}));
   const group=()=>({id,key,date,teacher,className,sources,slots:slots.join(''),room:'青',start:start[0],end:end[1],active:true,mealBreak:false,lessonKeys:slots.map(s=>[date,s,className,teacher,'授業','英語'].join('|'))});
   await c.route('**/lesson_group_api.php?*',r=>{
    if(new URL(r.request().url()).searchParams.get('id')!==id)return r.fallback();
    return r.fulfill({json:{ok:true,group:group(),record,members:rows().map((row,i)=>({row,key:group().lessonKeys[i],state:{attendance:{'検証生徒':'出席'}},record:{}})),students:['検証生徒'],regularStudents:['検証生徒'],invitedStudents:[],availableStudents:['検証生徒'],version:'fixture'}});
   });
   await c.route('**/lesson_group_move_api.php*',r=>{
    if(r.request().method()==='POST'){
     const payload=r.request().postDataJSON();writes.push(payload);
     if(writes.length===1)return r.fulfill({status:400,json:{ok:false,error:'保存エラーの検証'}});
     className=payload.className;
     return r.fulfill({json:{ok:true,group:group()}});
    }
    return r.fulfill({json:{ok:true,version:'fixture',group:group(),rows:rows(),teachers:[teacher],options:{className:[className,target,'未配置の別クラス'],subject:['英語']}}});
   });
   const p=await c.newPage();p.setDefaultTimeout(5500);p.on('pageerror',e=>console.error(e.message));await p.clock.setFixedTime(new Date('2026-10-07T03:00:00Z'));
   await p.goto('https://test.local/lesson_group.html?id='+id);
   const edit=p.getByRole('button',{name:'授業を変更',exact:true});
   await edit.waitFor();
   const buttons=p.getByRole('navigation',{name:'この授業のショートカット'}).locator('a,button');
   assert.equal(await buttons.count(),4);
   const heights=await buttons.evaluateAll(es=>es.map(e=>e.getBoundingClientRect().height));
   assert(heights.every(h=>Math.abs(h-heights[0])<=1),String(heights));
   await edit.click();
   const dialog=p.locator('#groupScheduleDialog'),select=dialog.getByLabel('クラス',{exact:true}),free=dialog.getByLabel('クラス名を入力');
   assert.equal(await select.inputValue(),className);
   assert.equal(await select.getByRole('option',{name:'未配置の別クラス',exact:true}).count(),1);
   assert.equal(await free.isVisible(),false);
   await select.selectOption('');assert.equal(await free.isVisible(),true);
   await free.fill('自由入力の下書き');
   await select.selectOption(target);assert.equal(await free.isVisible(),false);
   const save=dialog.getByRole('button',{name:'変更を保存'});
   await save.click();await dialog.getByText('保存エラーの検証').waitFor();
   assert.equal(await select.inputValue(),target);
   await save.click();await p.getByText('授業を変更しました。',{exact:true}).waitFor();
   assert.equal(await p.locator('#groupHeading').textContent(),target);
   assert.equal(await p.locator('#groupMemo').inputValue(),record.memo);
   assert.equal(await p.locator('#groupHomework').inputValue(),record.homework);
   assert.equal(writes.length,2);assert.deepEqual(writes[0],writes[1]);
   assert.deepEqual([writes[1].className,writes[1].sourceKey,writes[1].date,writes[1].slot],[target,sources[0],date,slots[0]]);
   assert(!Object.hasOwn(writes[1],'payrollCategory'));
   await p.reload();await edit.waitFor();assert.equal(await p.locator('#groupHeading').textContent(),target);
   console.log('PASS '+width+'px: equal heights, class list, retry, saved linked class and retained notes');
  }finally{await c.close();}
 }}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
