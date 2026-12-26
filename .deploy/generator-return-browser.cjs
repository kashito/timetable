const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {boundary}=require('./homework-detail-browser.cjs');

(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox']});
 try{
  const context=await browser.newContext({timezoneId:'Asia/Tokyo'});
  const {posts}=await boundary(context);
  const page=await context.newPage(),errors=[];
  page.setDefaultTimeout(6000);
  page.on('pageerror',e=>errors.push(e.message));
  await page.clock.setFixedTime(new Date('2026-12-29T03:00:00Z'));
  const other={'日付':'2026/12/29','時間番号':'①','教室':'青','クラス':'検証','担当講師':'検証講師','種別':'授業','開始':'13:30','終了':'14:10',_sourceKey:'fixture:base'};
  const lesson={...other,'時間番号':'④','教室':'黄','クラス':'小2','開始':'16:00','終了':'16:40',_sourceKey:'ADD:fixture','_追加ID':'fixture'};
  let rows=[other],failed=false,requests=0,templates=0;
  await context.route('**/data_api.php*',route=>{
   requests++;
   assert.equal(route.request().method(),'GET');
   return failed?route.fulfill({status:503,body:'offline'}):route.fulfill({json:{ok:true,initialized:true,schedule:rows,students:[]}});
  });
  await context.route('**/schedule.xlsx*',route=>{templates++;return route.abort();});
  const card=page.locator('.generator-slot[data-date="2026/12/29"][data-room="黄"][data-slot="④"] .lesson[data-source-key="ADD:fixture"]');
  const focus=()=>page.evaluate(()=>{document.dispatchEvent(new Event('visibilitychange'));window.dispatchEvent(new Event('focus'));});
  const retry=page.locator('#generatorRefreshWarning button');
  await page.goto('https://test.local/schedule_generator.php');
  await page.waitForFunction(()=>window.Generator?.rows().length===1);
  assert.equal(await card.count(),0);
  const before=requests;
  rows=[other,lesson];
  await focus();
  await card.waitFor();
  assert.equal(await card.count(),1);
  assert.equal(requests,before+1);
  assert.equal(await page.locator('#historyJump').inputValue(),'2026-12-29');
  failed=true;await focus();await retry.waitFor();
  assert.equal(await card.count(),1);
  failed=false;await retry.click();await retry.waitFor({state:'detached'});
  assert.equal(await card.count(),1);
  // No DOM replacement for an identical response.
  await page.evaluate(()=>{window.oldGrid=document.querySelector('#grid .generator-grid');});
  const unchanged=requests;
  await focus();
  await page.waitForTimeout(500);
  assert.equal(requests,unchanged+1);
  assert(await page.evaluate(()=>window.oldGrid===document.querySelector('#grid .generator-grid')));
  await page.evaluate(()=>window.oldGrid=null);
  let release,started;
  const held=new Promise(resolve=>{release=resolve;});
  const waiting=new Promise(resolve=>{started=resolve;});
  await context.route('**/data_api.php*',async route=>{
   started();await held;
   await route.fulfill({json:{ok:true,initialized:true,schedule:[other],students:[]}});
  },{times:1});
  await focus();
  await waiting;
  await page.evaluate(()=>window.Generator.reload());
  release();await page.waitForTimeout(400);
  assert.equal(await card.count(),1);
  await card.click();
  await page.locator('#modal:not(.hidden)').waitFor();
  await page.locator('#fNote').fill('未保存の下書き');
  const editing=requests;
  await focus();await page.waitForTimeout(450);
  assert.equal(requests,editing);
  assert.equal(await page.locator('#fNote').inputValue(),'未保存の下書き');
  failed=true;
  await page.evaluate(()=>window.onbeforeunload=null);
  page.on('dialog',d=>d.accept());
  await page.reload();
  await retry.waitFor();
  assert.equal(templates,0);
  failed=false;await retry.click();await card.waitFor();
  assert.equal(await card.count(),1);
  assert.deepEqual(posts,[]);assert.deepEqual(errors,[]);
  console.log('PASS: return to yellow ④, no duplicates, draft preserved, refresh and initial errors/retry, no writes');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
