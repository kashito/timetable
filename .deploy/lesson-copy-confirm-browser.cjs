const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {boundary}=require('./homework-detail-browser.cjs');

(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true});
 try{
  for(const mobile of [false,true]){
   const c=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1280,height:900},isMobile:mobile,hasTouch:mobile,timezoneId:'Asia/Tokyo'});
   try{
    const page=await c.newPage(),writes=[],errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.clock.setFixedTime(new Date('2026-10-07T03:00:00Z'));await boundary(c);
    await c.route('**/lesson_copy_api.php*',r=>{
     if(r.request().method()==='GET')return r.fulfill({json:{ok:true,version:'fixture',row:{'日付':'2026-10-07','時間番号':'①','クラス':'検証クラス','担当講師':'検証講師','教室':'PC'},slots:{'①':[],'②':[],'③':[]}}});
     const body=r.request().postDataJSON();writes.push(body);
     if(!body.resolveCopyConflict)return r.fulfill({status:409,json:{ok:false,copyConflict:true,copyToken:'fixture-token',replacesLessons:false,error:'時間割に授業はありません。以前の記録は削除せず、保管してから複製します。'}});
     return r.fulfill({json:{ok:true,rows:[{}],group:null}});
    });
    await page.goto('https://test.local/schedule_generator.php');
    await page.waitForFunction(()=>window.LessonPlacement&&window.StaffAuth?.user?.role==='admin');
    const d=page.locator('#lessonPlacementDialog'),click=b=>mobile?b.tap():b.click();
    const open=()=>page.evaluate(()=>{window.copyOutcome=LessonPlacement.next('fixture:2026-10-07①');});
    await open();
    await click(d.getByRole('button',{name:'複製する',exact:true}));
    const proceed=d.getByRole('button',{name:'以前の記録を保管して複製する'});
    await proceed.waitFor();
    assert.match(await d.locator('[role=status]').innerText(),/時間割に授業はありません/);
    assert.equal(await d.locator('button:focus').innerText(),'キャンセル');
    assert.equal(await d.evaluate(x=>x.getBoundingClientRect().right<=innerWidth),true);
    await click(d.getByRole('button',{name:'キャンセル'}));
    assert.equal(await page.evaluate(()=>window.copyOutcome),null);
    assert.equal(writes.length,1);
    await open();await click(d.getByRole('button',{name:'複製する',exact:true}));await proceed.waitFor();
    await d.getByLabel('元の授業と複製したコマを連結する').check();
    assert.equal(await proceed.count(),0);
    await click(d.getByRole('button',{name:'複製する',exact:true}));await proceed.waitFor();await click(proceed);
    assert.equal((await page.evaluate(()=>window.copyOutcome)).action,'copied');
    assert.equal(writes.length,4);
    assert.equal(writes[1].resolveCopyConflict,undefined);assert.equal(writes[2].resolveCopyConflict,undefined);
    assert.equal(writes[3].resolveCopyConflict,'fixture-token');assert.equal(writes[3].requestId,writes[2].requestId);
    assert.equal(writes[3].link,true);assert.deepEqual(errors,[]);
    console.log((mobile?'Mobile':'Desktop')+' generator: hidden conflict, cancel and explicit confirmation');
   }finally{await c.close();}
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
