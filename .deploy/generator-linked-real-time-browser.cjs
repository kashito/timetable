const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {boundary}=require('./homework-detail-browser.cjs');
const date='2026-12-17',stamp='2026-12-17T03:00:00Z',id='a'.repeat(24);
const members=[['⑧','19:20','20:00'],['⑨','20:10','21:40']].map(([slot,start,end])=>({'日付':date,'時間番号':slot,'開始':start,'終了':end,'クラス':'検証クラス','教室':'白','担当講師':'検証講師','科目':'英語','種別':'授業','_sourceKey':'fixture:'+slot}));
const group={id,key:'GROUP:'+id,date,slots:'⑧⑨',start:'19:20',end:'21:40',className:'検証クラス',room:'白',teacher:'検証講師',active:true,sources:members.map(r=>r._sourceKey),lessonKeys:members.map(r=>[date,r['時間番号'],r['クラス'],r['担当講師'],r['種別'],r['科目']].join('|'))};
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true});
 try{for(const width of [390,1280]){
  const c=await b.newContext({viewport:{width,height:840},isMobile:width===390,hasTouch:width===390,timezoneId:'Asia/Tokyo'});
  try{
   const p=await c.newPage();p.setDefaultTimeout(10000);await p.clock.setFixedTime(new Date(stamp));await boundary(c,{linked:true});
   await c.route('**/data_api.php?*',r=>r.fulfill({json:{ok:true,initialized:true,schedule:members,students:[]}}));
   await c.route('**/lesson_group_api.php?*',r=>{
    const action=new URL(r.request().url()).searchParams.get('action');
    return r.fulfill({json:action==='index'?{ok:true,groups:[group]}:{ok:true,group,record:{},students:[],members:members.map((row,i)=>({row,key:group.lessonKeys[i],state:{},record:{}}))}});
   });
   await p.goto('https://test.local/schedule_generator.php?date='+date);
   const card=p.locator('.generator-linked-card[data-date="'+date+'"]');
   const time=card.locator('.generator-linked-time');await time.waitFor();
   assert.equal(await time.innerText(),'19:20〜21:40');assert.equal(await card.getAttribute('data-end'),'21:40');
   await card.click();await p.locator('#groupFacts').getByText('19:20–21:40',{exact:true}).waitFor();
   console.log('PASS '+width+'px: ⑧⑨ keeps whole actual 19:20–21:40 in card and detail');
  }finally{await c.close();}
 }}finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
