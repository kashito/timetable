// Verify the visible, non-closing save on the real lesson views with synthetic data.
const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {boundary}=require('./homework-detail-browser.cjs');
(async()=>{
 const browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,headless:true,args:['--no-sandbox']}:{channel:'msedge',headless:true});
 try{
  for(const mobile of [false,true])for(const file of (process.env.KARTE_SAVE_ENTRIES||'teacher2026summer.html,teacher2026summer_vertical.html,schedule_generator.php,lesson_group.html').split(',')){
   const c=await browser.newContext({viewport:{width:mobile?390:1280,height:900},timezoneId:'Asia/Tokyo',isMobile:mobile,hasTouch:mobile}),p=await c.newPage(),errors=[];
   p.on('pageerror',e=>errors.push(e.message));await p.clock.setFixedTime(new Date('2026-10-07T03:00:00Z'));
   const group=file==='lesson_group.html',generator=file==='schedule_generator.php',f=await boundary(c,{linked:group});
   await p.goto('https://test.local/'+file+(group?'?id='+'a'.repeat(24):'?teacher='+encodeURIComponent('検証講師')));
   if(generator){await p.waitForFunction(()=>window.Generator?.rows().length);await p.evaluate(()=>Generator.open(Generator.rows().find(r=>r['日付'].replaceAll('/','-')==='2026-10-07')));}
   else if(!group)await p.locator('#schedule .event[data-date="2026-10-07"]').first().click();
   const field=group?'groupMemo':generator?'generatorRecordMemo':'lessonRecordMemo',memo=p.locator('#'+field);
   const actions=memo.locator('xpath=following-sibling::div[contains(@class,"recording-actions")][1]');
   const save=actions.getByRole('button',{name:'この授業のカルテを保存',exact:true});
   await save.waitFor();await p.waitForFunction(id=>{const field=document.getElementById(id),save=field.parentElement.querySelector('.recording-save');return !field.disabled&&!field.closest('[inert],[hidden]')&&!save.disabled;},field);assert.equal(await actions.getByRole('button',{name:'未定にする',exact:true}).count(),1);
   const value='現在のコマのカルテ '+file+' '+mobile;
   const selected=group?'a'.repeat(24):'2026-10-07|①|検証クラス|検証講師|授業|英語';
   const response=p.waitForResponse(r=>r.request().method()==='POST'&&r.request().postDataJSON().memo===value);
   // Trigger from a real button on the page, before the debounced autosave would run.
   await memo.evaluate((input,value)=>{input.value=value;input.dispatchEvent(new Event('input',{bubbles:true}));input.parentElement.querySelector('.recording-save').click();},value);
   assert.equal((await response).status(),200);
   await actions.getByText('保存しました',{exact:true}).waitFor();
   const record=f.posts.find(x=>x.body.memo===value);
   assert.equal(group?record.body.id:record.body.eventKey,selected);
   assert.equal(await memo.inputValue(),value);assert(await memo.isVisible());
   assert.deepEqual(errors,[]); await c.close(); console.log('PASS',file,mobile?'mobile':'desktop');
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
