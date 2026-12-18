// All data, accounts and app requests are intercepted with synthetic fixtures.
const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {boundary}=require('./homework-detail-browser.cjs');
const groupId='a'.repeat(24),date='2026-10-07';
const titles=['出欠を記録','このコマまでの宿題','カルテ（この授業の記録）','次回までの宿題','先生への連絡','生徒へのメッセージ・資料'];
const start=async(browser,width,entry)=>{
 const linked=entry==='linked',generator=entry==='generator',teacher=!generator;
 const context=await browser.newContext({viewport:{width,height:880},timezoneId:'Asia/Tokyo',isMobile:width<600,hasTouch:width<600});
 try{
  const page=await context.newPage(),errors=[];
  page.setDefaultTimeout(12000);
  page.on('pageerror',e=>errors.push(e.message));
  await page.clock.setFixedTime(new Date('2026-10-07T03:00:00Z'));
  await boundary(context,{linked});
  if(teacher)await context.route('**/staff_auth_api.php*',route=>route.fulfill({json:{ok:true,user:{id:'fixture',name:'検証講師',role:'teacher'},csrf:'fixture'}}));
  if(linked)await page.goto('https://test.local/lesson_group.html?id='+groupId);
  else if(generator){
   await page.goto('https://test.local/schedule_generator.php');await page.waitForFunction(()=>window.Generator?.rows().length>0);
   await page.locator('#grid .lesson[data-date="'+date+'"]').first().click();
   await page.waitForFunction(()=>window.GeneratorExtras?.loaded);
  }else{
   await page.goto('https://test.local/'+(entry==='vertical'?'teacher2026summer_vertical.html':'teacher2026summer.html')+'?teacher='+encodeURIComponent('検証講師'));
   await page.locator('#schedule .event[data-date="'+date+'"]').first().click();
  }
  const scope=page.locator(linked?'#groupContent':generator?'#modal':'#teacherOpsModal');
  const nav=scope.getByRole('navigation',{name:'この授業のショートカット'});await nav.waitFor();
  const record=nav.getByRole('link',{name:'カルテ履歴を見る'}),score=nav.getByRole('link',{name:'テストの成績を記入'});
  assert.equal(await nav.locator('a').count(),2);
  const write=nav.getByRole('button',{name:'今回のカルテを書く'});
  const activeMemo=scope.locator(linked?'#groupMemo':generator?'#generatorRecordMemo':'#lessonRecordMemo');
  await write.click();
  await activeMemo.evaluate(el=>{if(document.activeElement!==el)throw Error('current lesson field is not focused');});
  assert.equal(await activeMemo.inputValue(),linked?'共通カルテ':'授業カルテ');
  assert(!page.url().includes('lesson_records.html'),'writing stays on the current lesson');
  await page.evaluate(()=>window.scrollTo(0,0));
  const recordUrl=new URL(await record.getAttribute('href'),page.url());assert.equal(recordUrl.pathname,'/lesson_records.html');assert.equal(recordUrl.searchParams.get('class'),'検証クラス');assert.equal(recordUrl.searchParams.get('subject'),'英語');
  const scoreUrl=new URL(await score.getAttribute('href'),page.url());assert.equal(scoreUrl.pathname,'/test_results.html');assert.equal(scoreUrl.searchParams.get('new'),'1');
  const expectedKey=linked?'GROUP:'+groupId:generator?await page.evaluate(()=>Generator.eventKey(Generator.rows().find(r=>r['日付'].replaceAll('/','-')==='2026-10-07'))):await scope.getAttribute('data-current-key');
  assert.equal(scoreUrl.searchParams.get('key'),expectedKey);
  await record.focus();await page.keyboard.press('Tab');assert.equal(await score.evaluate(el=>el===document.activeElement),true);
  const geometry=await nav.evaluate(el=>{const r=el.getBoundingClientRect(),a=[...el.querySelectorAll('a,.lesson-current-karte')];return {bottom:r.bottom,left:r.left,right:r.right,top:r.top,inner:innerWidth,taps:a.map(x=>x.getBoundingClientRect().height),before:a.every(x=>!!(x.compareDocumentPosition(document.querySelector('.group-main-column'))&Node.DOCUMENT_POSITION_FOLLOWING))};});
  assert(geometry.bottom<450&&geometry.left>=0&&geometry.right<=geometry.inner+1&&geometry.taps.every(n=>n>=44)&&geometry.before,JSON.stringify(geometry));
  const headings=await scope.locator('.group-main-column .lesson-detail-heading').evaluateAll(nodes=>nodes.map(el=>el.lastElementChild.textContent));
  assert.deepEqual(headings,titles);
  assert.equal(await scope.locator('a[href*="new=1"][href*="test_results.html"]:visible').count(),1,'do not duplicate the quick entry under the form');
  if(linked){assert.equal(await page.locator('#groupEditSchedule').isVisible(),false,'teachers cannot see app-only management actions');assert.equal(await page.locator('#groupSave').isEnabled(),true);}
  if(generator){
   assert.equal(await scope.locator('.lesson-detail-message #fNote').count(),1);
   assert.equal(await scope.locator('.group-reference-column .form-grid #fDate').count(),1);
   await scope.locator('#modalClose').click();await scope.waitFor({state:'hidden'});
   await page.locator('#grid .generator-slot[data-date="2026/10/07"][data-room="青"][data-slot="③"] .add-cell').click();await scope.waitFor();
   assert.equal(await nav.isVisible(),false,'no add-on links for an unsaved new period');
   assert.equal(await scope.locator('.modal-content-scroll > .form-grid #fNote').count(),1,'add form and message restored to original location');
  }
  assert.deepEqual(errors,[]);
  console.log('PASS '+entry+' '+width+': shortcuts, keyboard order, six matching sections, permissions/layout');
 }finally{await context.close();}
};
(async()=>{
 const browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,headless:true,args:['--no-sandbox']}:{channel:'msedge',headless:true});
 try{for(const width of [390,1280])for(const entry of ['vertical','whole','linked','generator'])await start(browser,width,entry);}
 finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
