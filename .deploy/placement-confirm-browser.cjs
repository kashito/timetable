const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {boundary}=require('./homework-detail-browser.cjs');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true});
 try{
  for(const mobile of [false,true]){
   const c=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1280,height:900},isMobile:mobile,hasTouch:mobile,timezoneId:'Asia/Tokyo'});
   const p=await c.newPage(),reports=[];
   try{
    p.on('pageerror',e=>reports.push(e.message));await p.clock.setFixedTime(new Date('2026-10-07T03:00:00Z'));await boundary(c,{linked:true});
    const writes=[]; const replacementToken='fixture-token';
    await c.route('**/lesson_resize_api.php',r=>{
     const payload=r.request().postDataJSON();writes.push(payload);
     if(!payload.replacePlacement&&!payload.keepPlacement)return r.fulfill({status:409,json:{ok:false,placementConflict:true,replacementToken,overlapToken:'keep-fixture',error:'次の予定が重なっています。\n2026-10-07 ③ 15:10〜15:50 検証用の別授業 青\nこの予定を時間割から削除して、変更を保存しますか？'}});
     return r.fulfill({json:{ok:true,start:payload.expectedStart,end:payload.time}});
    });
    await p.goto('https://test.local/schedule_generator.php');
    await p.locator('.generator-linked-card').first().waitFor();
    const invoke=()=>p.evaluate(async()=>{const r=await fetch('lesson_resize_api.php',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({sourceKey:'fixture:2026-10-07②',edge:'end',time:'15:20',expectedStart:'13:30',expectedEnd:'15:00'})});return r.status;});
    const dialog=p.getByRole('dialog',{name:'重なっている予定の確認'});
    let operation=invoke();await dialog.waitFor();
    assert.match(await dialog.innerText(),/15:10〜15:50 検証用の別授業/);
    assert.equal(await dialog.locator('button:focus').textContent(),'キャンセル');
    assert.equal(await dialog.evaluate(d=>d.getBoundingClientRect().right<=innerWidth),true);
    const press=el=>mobile?el.tap():el.click();
    await press(dialog.getByRole('button',{name:'キャンセル'}));
    assert.equal(await operation,409);assert.equal(writes.length,1);
    operation=invoke();await dialog.waitFor();
    await press(dialog.getByRole('button',{name:'予定を削除して変更する'}));
    assert.equal(await operation,200);assert.equal(writes.length,3);
    assert.equal(writes[2].replacePlacement,replacementToken);
    operation=invoke();await dialog.waitFor();
    await press(dialog.getByRole('button',{name:'既存の予定を残して続行する'}));
    assert.equal(await operation,200);assert.equal(writes.length,5);
    assert.equal(writes[4].keepPlacement,'keep-fixture');assert.equal(writes[4].replacePlacement,undefined);assert.deepEqual(reports,[]);
    console.log((mobile?'Mobile':'Desktop')+' generator: named blocker, safe default, cancel and explicit replacement confirmed');
   }finally{await c.close();}
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
