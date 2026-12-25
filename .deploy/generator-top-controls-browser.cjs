const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {boundary}=require('./homework-detail-browser.cjs');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox']});
 try {
  for(const mobile of [false,true]){
   const context=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1280,height:920},isMobile:mobile,hasTouch:mobile,timezoneId:'Asia/Tokyo'});
   try {
    const page=await context.newPage(),errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.clock.setFixedTime(new Date('2026-10-07T03:00:00Z'));
    const {posts}=await boundary(context);
    const open=async()=>{
     await page.goto('https://test.local/schedule_generator.php');
     await page.waitForFunction(()=>window.Generator?.rows().length>0 && document.querySelector('#generatorHeaderToggle'));
    };
    await open();
    const toggle=page.locator('#generatorHeaderToggle'), settings=page.locator('.confirmed-date-bar');
    const nav=page.locator('#generatorDateNavigation'),grid=page.locator('#gridWrap');
    const press=target=>mobile?target.tap():target.click();
    assert.equal(await toggle.getAttribute('aria-expanded'),'true');
    assert(await settings.isVisible());
    await press(toggle);
    assert.equal(await toggle.getAttribute('aria-expanded'),'false');
    assert.equal(await settings.isVisible(),false);
    await press(toggle);
    assert.equal(await toggle.getAttribute('aria-expanded'),'true');
    assert(await settings.isVisible());
    await page.evaluate(()=>scrollTo(0,document.documentElement.scrollHeight));
    async function pinned(){
     await page.waitForFunction(()=>{
      const menu=document.querySelector('.workspace-nav'),bar=document.querySelector('#generatorViewBar'),row=document.querySelector('#wholeTimeHeader');
      const nav=menu.getBoundingClientRect(),controls=bar.getBoundingClientRect();
      return Math.abs(nav.top)<1&&Math.abs(nav.bottom-controls.top)<1&&controls.bottom<innerHeight&&
       (innerWidth<=700||(!row.hidden&&Math.abs(row.getBoundingClientRect().top-controls.bottom)<1));
     },null,{timeout:4500});
    }
    await pinned();
    const rect=await toggle.boundingBox();
    assert((await page.evaluate(()=>scrollY))>100);
    assert(rect.y>=0 && rect.y+rect.height<(mobile?844:920),JSON.stringify(rect));
    await press(toggle);
    assert.equal(await toggle.getAttribute('aria-expanded'),'false');
    assert.equal(await toggle.textContent(),'上部メニューを開く');
    assert.equal(await settings.isVisible(),false);
    assert(await grid.isVisible());assert(await nav.isVisible());
    assert((await page.evaluate(()=>scrollY))>0,'closing must not return to the first day');
    await page.waitForFunction(()=>window.innerWidth<=700||Math.abs(document.querySelector('#wholeTimeHeader').getBoundingClientRect().top-document.querySelector('#generatorViewBar').getBoundingClientRect().bottom)<1);
    await press(toggle);await pinned();
    await page.setViewportSize({width:930,height:820});await pinned();
    await press(toggle);
    await open();
    assert.equal(await toggle.textContent(),'上部メニューを開く');
    assert.equal(await settings.isVisible(),false);
    await press(toggle);
    assert(await settings.isVisible());assert(await nav.isVisible());assert(await grid.isVisible());
    assert.deepEqual(posts,[]);assert.deepEqual(errors,[]);
    console.log(mobile?'PASS mobile: reachable, collapse, restore, reload persistence':'PASS desktop: reachable, collapse, restore, reload persistence');
   }finally{await context.close();}
  }
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
