const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {boundary}=require('./homework-detail-browser.cjs');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox']});
 try{
  for(const width of [1280,390,320]){
   const context=await browser.newContext({viewport:{width,height:840},timezoneId:'America/Los_Angeles',isMobile:width<700,hasTouch:width<700});
   try{
    const page=await context.newPage(),errors=[],writes=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.clock.setFixedTime(new Date('2026-11-30T15:05:00Z'));
    await boundary(context);
    const active='検証クラス',past='過去のみクラス',second='別のクラス',unused='未使用クラス',students=['検証生徒','別の生徒'].map(name=>({'クラス':active,'生徒名':name}));
    const rows=[
     {name:active,lessons:11,lessonDays:{'2026-11-30':2,'2026-12-01':2,'2026-12-19':1,'2026-12-31':2,'2027-01-01':4},hidden:false,deleteReason:'授業予定・履歴があるため削除できません。'},
     {name:past,lessons:1,lessonDays:{'2026-11-30':1},hidden:false,deleteReason:'授業予定・履歴があるため削除できません。'},
     {name:second,lessons:9,lessonDays:{'2026-12-19':4,'2027-01-01':5},hidden:false,deleteReason:'授業予定・履歴があるため削除できません。'},
     {name:unused,lessons:0,lessonDays:{},hidden:false,deleteReason:''},
    ];
    await context.route('**/class_manage.php',route=>route.fulfill({contentType:'text/html',body:fs.readFileSync(path.join(__dirname,'../class_manage.php'),'utf8').replace(/<\?php[\s\S]*?\?>/g,'')}));
    await context.route('**/class_members_api.php*',route=>route.fulfill({json:{ok:true,students,directory:{}}}));
    await context.route('**/class_manage_api.php*',route=>{
     if(route.request().method()!=='GET')writes.push(route.request().postDataJSON());
     return route.fulfill({json:{ok:true,classes:rows,version:'fixture'}});
    });
    await page.goto('https://test.local/class_manage.php');
    const card=name=>page.locator('#classManageList article').filter({hasText:name});
    const count=async(name,expected)=>assert.equal(await card(name).locator('.class-planned-count').textContent(),String(expected));
    const from=page.getByLabel('開始日',{exact:true}),to=page.getByLabel('終了日',{exact:true});
    const status=page.locator('#classPeriodStatus');
    const order=()=>page.locator('#classManageList .directory-name').allTextContents();
    const highlighted=name=>card(name).evaluate(el=>el.classList.contains('has-planned-lessons'));
    await card(active).waitFor();
    await count(active,5);await count(past,0);
    assert.deepEqual((await order()).slice(0,2),[active,second]);
    assert.equal(await highlighted(active),true);assert.equal(await highlighted(second),true);
    assert.equal(await highlighted(past),false);assert.equal(await highlighted(unused),false);
    assert.notEqual(await card(active).evaluate(el=>getComputedStyle(el).backgroundColor),await card(past).evaluate(el=>getComputedStyle(el).backgroundColor));
    assert.notEqual(await card(active).locator('.class-planned-count').evaluate(el=>getComputedStyle(el).color),await card(past).locator('.class-planned-count').evaluate(el=>getComputedStyle(el).color));
    assert.equal(await from.inputValue(),'2026-12-01');assert.equal(await to.inputValue(),'2026-12-31');
    assert.match(await card(active).textContent(),/参加生徒 2人/);
    await to.fill('2026-12-01');await count(active,2);
    assert.equal(await highlighted(second),false);assert.equal((await order())[0],active);
    await from.fill('');await count(active,2);
    assert.match(await status.textContent(),/両方を入力/);
    await from.fill('2026-12-02');await count(active,2);
    assert.match(await status.textContent(),/終了日は開始日以降/);
    assert.equal(await to.getAttribute('aria-invalid'),'true');
    await to.fill('2026-12-31');await count(active,3);
    await count(second,4);assert.deepEqual((await order()).slice(0,2),[second,active]);
    assert.equal(await to.getAttribute('aria-invalid'),'false');
    await card(active).getByRole('link',{name:'予定一覧'}).click();
    await page.waitForURL('**/class_schedule.html?class=*');
    await page.goBack();await card(active).waitFor();
    assert.equal(await from.inputValue(),'2026-12-02');assert.equal(await to.inputValue(),'2026-12-31');
    await count(active,3);await count(second,4);assert.deepEqual((await order()).slice(0,2),[second,active]);
    await to.fill('2026-12-01');assert.match(await status.textContent(),/終了日は開始日以降/);
    await page.reload();await card(active).waitFor();
    assert.equal(await from.inputValue(),'2026-12-02');assert.equal(await to.inputValue(),'2026-12-31');
    await page.getByRole('button',{name:past+'を削除'}).click();
    await page.getByRole('dialog').getByText(/授業予定・履歴があるため削除できません/).waitFor();
    assert.equal(await page.getByRole('button',{name:'削除する',exact:true}).count(),0);
    await page.getByRole('button',{name:'閉じる',exact:true}).click();
    await page.getByRole('button',{name:'全期間',exact:true}).click();
    await count(active,11);await count(past,1);assert.equal(await from.inputValue(),'');
    assert.deepEqual(await order(),[active,second,past,unused]);assert.equal(await highlighted(past),true);
    await page.reload();await card(active).waitFor();
    assert.equal(await from.inputValue(),'');assert.equal(await to.inputValue(),'');await count(active,11);
    await page.getByRole('button',{name:'今月',exact:true}).click();
    await count(active,5);assert.match(await card(active).textContent(),/参加生徒 2人/);
    await page.reload();await card(active).waitFor();
    assert.equal(await from.inputValue(),'2026-12-01');assert.equal(await to.inputValue(),'2026-12-31');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
    assert.deepEqual(writes,[]);assert.deepEqual(errors,[]);
    console.log('PASS '+width+'px inclusive range, JST month, validation, protected history, roster unchanged');
   }finally{await context.close();}
  }
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
