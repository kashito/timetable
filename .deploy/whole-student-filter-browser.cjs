const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {boundary}=require('./homework-detail-browser.cjs');
const date='2026-10-07',name='合成生徒A',other='合成生徒B';
const row=(slot,cls,teacher='検証講師')=>({'日付':date,'時間番号':slot,'クラス':cls,'担当講師':teacher,'種別':'授業','科目':'旧科目','教室':'青','開始':{'①':'13:30','②':'14:20','③':'15:10','④':'16:00','⑤':'16:50','⑥':'17:40','⑦':'18:30'}[slot],'終了':{'①':'14:10','②':'15:00','③':'15:50','④':'16:40','⑤':'17:30','⑥':'18:20','⑦':'19:10'}[slot],_sourceKey:'fixture:'+slot});
const schedule=[row('①','通常'),row('②','連結'),row('③','連結'),row('④','免除'),row('⑤','追加招集'),row('⑥','在籍前'),row('⑦','別生徒','別講師')];
const key=r=>['日付','時間番号','クラス','担当講師','種別','科目'].map(x=>r[x]).join('|');
const students=[{'生徒名':name,'クラス':'通常'},{'生徒名':name,'クラス':'連結'},{'生徒名':name,'クラス':'免除','免除期間':[{from:date,until:''}]},{'生徒名':name,'クラス':'在籍前','在籍期間':[{from:'2026-10-08',until:''}]},{'生徒名':other,'クラス':'別生徒'},{'生徒名':'退会生徒','クラス':'通常'}];
const group={id:'b'.repeat(24),key:'GROUP:'+'b'.repeat(24),active:true,date,slots:'②③',className:'連結',teacher:'検証講師',room:'青',start:'14:20',end:'15:50',sources:schedule.slice(1,3).map(r=>r._sourceKey),lessonKeys:schedule.slice(1,3).map(key)};
const states={[key(schedule[0])]:{attendance:{[name]:'欠席'}},[key(schedule[4])]:{invitedStudents:[name]}};
(async()=>{const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,headless:true,args:['--no-sandbox']});try{
 for(const role of ['admin','teacher'])for(const width of [390,1440]){
  const context=await browser.newContext({viewport:{width,height:880},timezoneId:'Asia/Tokyo'});try{
   const p=await context.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));await p.clock.setFixedTime(new Date('2026-10-07T03:00:00Z'));const fixture=await boundary(context);
   await context.route('**/staff_auth_api.php*',r=>r.fulfill({json:{ok:true,user:{id:'test',role,name:'検証講師'},csrf:'fixture'}}));
   await context.route('**/data_api.php*',r=>r.fulfill({json:{ok:true,initialized:true,schedule,students}}));
   await context.route('**/class_members_api.php*',r=>r.fulfill({json:{ok:true,students,directory:{withdrawnStudents:{'退会生徒':true}}}}));
   await context.route('**/state_api.php*',r=>r.fulfill({json:{ok:true,state:states}}));
   await context.route('**/lesson_group_api.php*',r=>r.fulfill({json:{ok:true,groups:[group]}}));
   await p.goto('https://test.local/teacher2026summer.html?date='+date);await p.locator('.event[data-source-key="fixture:①"]').waitFor();
   const control=p.locator('#wholeStudentFilterControl'),select=p.locator('#wholeStudentFilter');await p.locator('.teacher-filter-details summary').click();
   if(role==='admin'){
    await p.waitForFunction(()=>!document.getElementById('wholeStudentFilter').disabled);assert.equal(await control.isVisible(),true);
    assert.deepEqual((await select.locator('option').allTextContents()).slice(1).sort(),[name,other].sort());
    await select.selectOption(name);
    const classes=()=>p.locator('#schedule .event[data-class]').evaluateAll(a=>a.map(x=>x.dataset.class).sort());
    assert.deepEqual(await classes(),['通常','連結','追加招集'].sort());
    assert.equal(await p.locator('.event[data-linked-id]').getAttribute('data-linked-slots'),'["②","③"]');
    await p.locator('#teacherFilter').selectOption('別講師');assert.deepEqual(await classes(),[]);
    await p.locator('#teacherFilter').selectOption('');await p.locator('#viewSelect').selectOption('list');assert.deepEqual(await p.locator('#schedule .list-item[data-class]').evaluateAll(a=>a.map(x=>x.dataset.class).sort()),['通常','連結','連結','追加招集'].sort());
    await p.locator('#clearFilters').click();assert.equal(await select.inputValue(),'');assert.equal(await p.locator('#schedule .list-item[data-class]').count(),7);
   }else{
    assert.equal(await control.isVisible(),false);assert.equal(await select.isDisabled(),true);assert.equal(await select.locator('option').count(),1);
    await p.evaluate(n=>{const select=document.getElementById('wholeStudentFilter');select.append(new Option(n,n));select.value=n;select.dispatchEvent(new Event('change'));},name);
    assert.equal(await p.locator('#schedule .event[data-class]').count(),6);
   }
   assert.equal(fixture.posts.length,0);assert.deepEqual(errors,[]);console.log(role+' '+width+'px passed');
  }finally{await context.close();}
 }
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
