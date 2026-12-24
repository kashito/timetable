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

    const date='2026-12-26',first={日付:date,時間番号:'②',クラス:'1年S',担当講師:'検証講師',種別:'授業',教室:'青',開始:'14:20',終了:'15:00',_sourceKey:'ADD:year1'};
    const second={...first,時間番号:'③',クラス:'2年S',開始:'15:10',終了:'15:50',_sourceKey:'ADD:year2'};
    const schedule=[first,second],saves=[];
    await c.route('**/data_api.php*',r=>r.fulfill({json:{ok:true,initialized:true,schedule,students:[]}}));
    await c.route('**/lesson_group_api.php?action=index*',r=>r.fulfill({json:{ok:true,groups:[]}}));
    await c.route('**/lesson_add_api.php',r=>{
     const payload=r.request().postDataJSON();saves.push(payload);
     if(!payload.keepPlacement)return r.fulfill({status:409,json:{ok:false,placementConflict:true,replacementToken,overlapToken:'keep-fixture',error:'2年S 15:10〜15:50 と重なります。'}});
     assert.equal(payload.keepPlacement,'keep-fixture');assert.equal(payload.replacePlacement,undefined);
     schedule[0]={...payload.row,_sourceKey:first._sourceKey};
     return r.fulfill({json:{ok:true,row:schedule[0]}});
    });
    await p.clock.setFixedTime(new Date('2026-12-26T03:00:00Z'));
    await p.goto('https://test.local/schedule_generator.php?date='+date);
    await p.waitForFunction(()=>window.Generator?.rows().some(r=>r._sourceKey==='ADD:year1'));
    await p.evaluate(()=>Generator.open(Generator.rows().find(r=>r._sourceKey==='ADD:year1')));
    await p.locator('#fEnd').evaluate(e=>{e.closest('details').open=true;});
    await p.locator('#fEnd').fill('15:25');
    const save=p.locator('#saveAdd'),overlay=p.locator('.lesson-operation-overlay');
    await press(save);await dialog.waitFor();
    assert.equal(await overlay.locator('progress').evaluate(e=>e.value),10);
    assert.equal(await p.locator('#modal').evaluate(e=>e.inert),true);
    await press(dialog.getByRole('button',{name:'キャンセル'}));await overlay.waitFor({state:'detached'});
    assert.equal(saves.length,1);assert.equal(await p.locator('#fEnd').inputValue(),'15:25');
    assert.deepEqual(schedule,[first,second]);assert.equal(await save.isEnabled(),true);
    if(!mobile){await press(save);await dialog.waitFor();await p.keyboard.press('Escape');await overlay.waitFor({state:'detached'});}
    await press(save);await dialog.waitFor();
    const keep=dialog.getByRole('button',{name:'既存の予定を残して続行する'});
    if(mobile)await keep.tap();else{await keep.focus();await p.keyboard.press('Enter');}
    await p.locator('#modal').waitFor({state:'hidden'});await overlay.waitFor({state:'detached'});
    assert.equal(saves.length,mobile?3:4);assert.equal(schedule[0].終了,'15:25');assert.deepEqual(schedule[1],second);
    assert.deepEqual(reports,[]);
    console.log((mobile?'Mobile':'Desktop')+' generator: overlap confirmation and real save at 10% completed with both schedules intact');
   }finally{await c.close();}
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
