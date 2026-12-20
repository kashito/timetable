const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {boundary}=require('./homework-detail-browser.cjs');
const base='https://test.local',day='2026-10-08';
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox']});
 try{
  for(const width of [1280,390]){
   const c=await browser.newContext({viewport:{width,height:900},isMobile:width<700,hasTouch:width<700,timezoneId:'Asia/Tokyo'});
   try{
    const p=await c.newPage(),errors=[];
    const now=new Date('2026-10-07T03:00:00Z');
    await p.clock.setFixedTime(now);
    const fixtures=await boundary(c);
    p.on('pageerror',e=>errors.push(e.message));
    await c.route('**/teacher_ng_api.php*',r=>r.fulfill({json:{ok:true,entries:[]}}));
    const press=l=>width<700?l.tap():l.click();
    const link=()=>p.getByRole('link',{name:day+'のコマ生成を別タブで開く',exact:true});
    async function openDate(){
     const wait=p.waitForEvent('popup');
     await press(link());
     const pop=await wait;
     await pop.waitForURL(u=>u.pathname==='/schedule_generator.php'&&u.searchParams.get('date')===day);
     assert.equal(await pop.locator('#historyJump').inputValue(),day);
     const first=pop.locator('#grid .generator-day-label').first();
     await first.waitFor();
     assert.equal(await first.getAttribute('data-view-date'),day.replaceAll('-','/'));
     assert.equal(await pop.locator('#modal').isVisible(),false);
     assert.equal(await pop.evaluate(()=>window.opener),null);
     await pop.close();
    }
    await p.goto(base+'/availability.html?date=2026-10-07');
    await openDate();
    assert.match(p.url(),/availability\.html/);
    assert.equal(await p.locator('[data-shift-date="'+day+'"] .shift-date-status').textContent(),'未定');
    await p.goto(base+'/teacher_ng.html');
    const pick=p.locator('[data-cal-date="'+day+'"]');
    await press(pick);
    await openDate();
    assert.equal(await pick.getAttribute('aria-pressed'),'true');
    assert.equal(await p.locator('#selectedDays').textContent(),'選択中：1日');
    assert.deepEqual(fixtures.posts,[]);assert.deepEqual(errors,[]);

    await c.route('**/staff_auth_api.php',r=>r.fulfill({json:{ok:true,user:{id:'fixture',name:'検証講師',role:'teacher'},csrf:'fixture'}}));
    await p.goto(base+'/availability.html?date=2026-10-07');
    const row=p.locator('[data-shift-date="'+day+'"]');
    await row.waitFor();
    assert.match(await row.locator('.shift-date-info').textContent(),/10-08/);
    assert.equal(await link().count(),0);
    await p.goto(base+'/teacher_ng.html');
    await pick.waitFor();assert.equal(await link().count(),0);
    console.log('PASS '+width+'px: both shift screens open the correct date; selection unchanged; non-admin links absent');
   }finally{await c.close();}
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
