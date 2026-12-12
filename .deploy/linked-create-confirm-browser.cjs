const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {boundary}=require('./homework-detail-browser.cjs');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true});
 try{for(const width of [390,1280]){
  const mobile=width<700,context=await browser.newContext({viewport:{width,height:840},timezoneId:'Asia/Tokyo',isMobile:mobile,hasTouch:mobile});
  try{
   const p=await context.newPage(),writes=[],errors=[];
   p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(10000);
   await p.clock.setFixedTime(new Date('2026-10-07T03:00:00Z'));await boundary(context);
   await context.route('**/lesson_create_group_api.php*',r=>{
    const payload=r.request().postDataJSON();writes.push(payload);
    if(!payload.resolveCreateConflict)return r.fulfill({status:409,json:{ok:false,createConflict:true,replacementToken:'fixture-create',replacesLessons:false,error:'⑥：時間割に表示されない以前の記録・移動履歴'}});
    return r.fulfill({json:{ok:true,group:{id:'fixture-group',date:'2026-10-07',slots:'⑤⑥',room:'黄'},rows:[]}});
   });
   const press=el=>mobile?el.tap():el.click();
   await p.goto('https://test.local/schedule_generator.php');
   await p.locator('#grid .generator-slot').first().waitFor({state:'attached'});
   if(mobile)await press(p.locator('.generator-mobile-room[data-lane="2026/10/07|黄"]'));
   await press(p.locator('.generator-slot[data-date="2026/10/07"][data-room="黄"][data-slot="⑤"] .add-cell'));
   await press(p.locator('#classTreeOpen'));
   await press(p.locator('.class-tree-choice[data-class-value="検証クラス"]'));
   await p.locator('#fCreateCount').selectOption('2');
   await p.evaluate(()=>{window.LessonGroups.returnToGenerator=g=>{window.fixtureCreated=g;};});
   const dlg=p.getByRole('dialog',{name:'連結授業の登録確認'});
   await press(p.locator('#saveAdd'));await dlg.waitFor();
   assert.match(await dlg.innerText(),/⑥.*以前の記録/);
   assert.equal(await dlg.locator('button:focus').innerText(),'キャンセル');
   await press(dlg.getByRole('button',{name:'キャンセル'}));await dlg.waitFor({state:'detached'});
   assert.equal(writes.length,1);assert(await p.locator('#modal').isVisible());
   await press(p.locator('#saveAdd'));await dlg.waitFor();
   await press(dlg.getByRole('button',{name:'以前の記録を保管して登録する'}));
   await p.waitForFunction(()=>window.fixtureCreated?.slots==='⑤⑥');
   assert.equal(writes.length,3);assert.equal(writes[2].row['時間番号'],'⑤');
   assert.equal(writes[2].count,2);assert.equal(writes[2].resolveCreateConflict,'fixture-create');
   assert.equal(writes[1].requestId,writes[2].requestId);assert.deepEqual(errors,[]);
   console.log('PASS '+width+' px: ⑤⑥ linked registration, cancel, preserve and confirm');
  }finally{await context.close();}
 }}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
