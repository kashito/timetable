const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const base=process.env.PAYROLL_CALENDAR_URL;
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox']});
 try{
  for(const width of [1280,390,320]){
   const context=await browser.newContext({viewport:{width,height:900},timezoneId:'America/Los_Angeles',isMobile:width<700,hasTouch:width<700});
   try{
    const page=await context.newPage(),errors=[],writes=[];
    page.on('pageerror',error=>errors.push(error.message));
    const auth=await (await context.request.get(base+'/staff_auth_api.php')).json();
    const login=await context.request.post(base+'/staff_auth_api.php',{headers:{'X-CSRF-Token':auth.csrf},data:{action:'login',id:'admin',password:process.env.PAYROLL_CALENDAR_PASSWORD}});
    assert.equal(login.status(),200);
    context.on('request',r=>{if(r.method()==='POST')writes.push(r.url());});
    await page.clock.setFixedTime(new Date('2026-09-30T15:05:00Z'));
    await page.goto(base+'/payroll.php');
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('読込'));
    const teacher=page.locator('#teacher'),scope=page.locator('#payrollCalendarScope');
    const day=date=>page.locator('#payrollCalendarDays [data-date="'+date+'"]');
    const assertDay=async(date,amount,count,missing='')=>{
     const cell=day(date);
     assert.equal(await cell.locator('.payroll-day-amount').textContent(),amount);
     assert.equal(await cell.locator('.payroll-day-count').textContent(),'計 '+count+'コマ');
     if(missing)assert.equal(await cell.locator('.payroll-day-missing').textContent(),missing);
     else assert.equal(await cell.locator('.payroll-day-missing').count(),0);
    };
    assert.equal(await page.locator('#payrollCalendarMonth').textContent(),'2026年10月');
    assert.equal(await page.locator('.payroll-calendar-day.is-today').count(),1);
    assert.equal(await day('2026-10-01').locator('[aria-current=date]').count(),1);
    assert.equal(await day('2026-10-01').locator('.payroll-day-today').textContent(),'今日');
    assert.equal(await day('2026-10-01').locator('.payroll-day-today').isVisible(),true);
    assert.match(await day('2026-10-01').textContent(),/授業なし/);
    assert.match(await scope.textContent(),/すべての講師/);
    await assertDay('2026-10-05','¥3,900',4);
    await assertDay('2026-10-06','設定済 ¥900',2,'未設定 1コマ');
    assert.match(await day('2026-10-07').textContent(),/授業なし/);
    assert.equal(await page.locator('#totalPay').textContent(),'¥4,800');
    assert.equal(await page.locator('#missingCount').textContent(),'1');
    await teacher.selectOption('Synthetic teacher A');
    await assertDay('2026-10-05','¥3,000',3);
    await assertDay('2026-10-06','',1,'未設定 1コマ');
    await page.locator('[data-category-summary=小学生]').getByText('小学生：予定 3コマ → 確定 7コマ',{exact:true}).waitFor();
    await assertDay('2026-10-05','¥3,000',3); // Manual monthly adjustments are not allocated to this date.
    const openDay=day('2026-10-05').getByRole('link',{name:'2026-10-05のコマ生成を別タブで開く'});
    const generatorUrl=base+'/schedule_generator.php?date=2026-10-05';
    // The actual generator and its seeded date are exercised from the shift screens.
    await context.route(generatorUrl,r=>r.fulfill({body:'test generator destination'}));
    const popupPromise=page.waitForEvent('popup');
    if(width<700)await openDay.tap();else await openDay.press('Enter');
    const popup=await popupPromise;
    await popup.waitForURL(generatorUrl);
    assert.equal(await popup.evaluate(()=>window.opener),null);
    await popup.close();
    await assertDay('2026-10-05','¥3,000',3);
    assert.equal(await teacher.inputValue(),'Synthetic teacher A');
    assert.equal(await day('2026-10-07').getByRole('link').count(),1); // No lessons.

    await teacher.selectOption('Synthetic teacher B');
    await assertDay('2026-10-05','¥900',1);
    await assertDay('2026-10-06','¥900',1);
    await teacher.selectOption('Synthetic reference teacher');
    assert.match(await scope.textContent(),/参考・給与総計の対象外/);
    await assertDay('2026-10-05','¥3,500',1);
    await teacher.selectOption('');
    await page.locator('#nextMonth').click();
    assert.equal(await page.locator('#payrollCalendarMonth').textContent(),'2026年11月');
    assert.equal(await page.locator('.payroll-calendar-day.is-today').count(),0);
    await assertDay('2026-11-01','¥1,000',1);
    await page.locator('#prevMonth').click();
    assert.equal(await page.locator('#payrollCalendarMonth').textContent(),'2026年10月');
    assert.equal(await day('2026-10-01').locator('.payroll-day-today').count(),1);
    const to=page.locator('#to'),from=page.locator('#from');
    await from.fill('2026-10-06');await to.fill('2026-11-02');
    await assertDay('2026-10-06','設定済 ¥900',2,'未設定 1コマ');
    assert.equal(await day('2026-10-05').locator('.payroll-day-amount').count(),0);
    await page.locator('#payrollCalendarNext').click();
    await assertDay('2026-11-01','¥1,000',1);
    await teacher.selectOption('Synthetic teacher A');
    assert.equal(await page.locator('#payrollCalendarMonth').textContent(),'2026年11月');
    await to.fill('2026-10-04');
    assert.match(await page.locator('#payrollCalendarMessage').textContent(),/終了日は開始日以降/);
    assert.equal(await page.locator('#payrollCalendarGrid').isVisible(),false);
    await page.locator('#thisMonth').click();
    assert.equal(await page.locator('#payrollCalendarMonth').textContent(),'2026年10月');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
    assert.deepEqual(writes,[]);assert.deepEqual(errors,[]);
    console.log('PASS '+width+'px daily payroll, missing rates, teacher presets, JST month, range navigation, saved adjustment isolated');
   }finally{await context.close();}
  }
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
