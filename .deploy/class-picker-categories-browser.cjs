const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {boundary}=require('./homework-detail-browser.cjs');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox']});
 try{for(const mobile of [false,true]){
  const context=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1280,height:920},isMobile:mobile,hasTouch:mobile,timezoneId:'Asia/Tokyo'});
  try{
   const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.clock.setFixedTime(new Date('2026-10-07T03:00:00Z'));const {posts}=await boundary(context);
   let paths={'中1演習':['既存の講座','英語']},writes=[];
   await context.route('**/class_tree_api.php',async r=>{
    if(r.request().method()==='POST'){
     const {name,path}=r.request().postDataJSON();writes.push({name,path});
     if(path)paths[name]=path;else delete paths[name];
    }
    await r.fulfill({json:{ok:true,paths}});
   });
   const open=async()=>{
    await page.goto('https://test.local/schedule_generator.php');
    await page.waitForFunction(()=>window.Generator?.rows().length>0);
    await page.evaluate(()=>Generator.open(Generator.rows()[0]));
    // Synthetic class names corresponding to the real category picker.
    await page.evaluate(()=>{
     const select=document.querySelector('#fClassSelect');
     select.add(new Option('小2','小2'));
     select.add(new Option('中1演習','中1演習'));
    });
    await page.locator('#classTreeOpen').click();
   };
   const choose=(label)=>page.locator('[data-class-value="'+label+'"]');
   const inBranch=(path,label)=>page.locator('details[data-class-branch]').filter({has:choose(label)}).evaluateAll((nodes,path)=>nodes.some(e=>e.dataset.classBranch===JSON.stringify(path)),path);
   await open();
   await page.locator('#classTreeEdit').click();
   await page.getByRole('button',{name:'小2の分類を変更'}).waitFor();
   assert(await inBranch(['小学生','2年生'],'小2'));
   if(mobile){
    await page.getByRole('button',{name:'小2の分類を変更'}).tap();
    const destination=page.locator('#classTreeMoveDestination');
    assert(await destination.isVisible());
    assert.equal(await destination.inputValue(),JSON.stringify(['小学生','2年生']));
    assert.equal(await page.locator('#classTreeMoveRoot').isVisible(),false);
    const choices=await destination.locator('option').evaluateAll(options=>options.map(o=>o.value));
    for(const path of [['既存の講座'],['既存の講座','英語'],['小学生','3年生'],['高校生','3年生']])assert(choices.includes(JSON.stringify(path)));
    await destination.selectOption(JSON.stringify(['既存の講座','英語']));
    await page.locator('#classTreeMoveSave').tap();
   }else{
    const summary=page.locator('details[data-class-branch=\'["小学生","3年生"]\'] > summary');
    await choose('小2').dragTo(summary);
   }
   const expected=mobile?['既存の講座','英語']:['小学生','3年生'];
   await page.locator('#classTreeEditStatus').getByText(/に移動しました/).waitFor();
   assert.deepEqual(writes,[{name:'小2',path:expected}]);assert(await inBranch(expected,'小2'));assert.equal(await choose('小2').count(),1);assert(await inBranch(['既存の講座','英語'],'中1演習'));
   await open();
   await page.locator('#classTreeSearch').fill(expected.at(-1));
   await choose('小2').waitFor();assert(await inBranch(expected,'小2'));
   await choose('小2').click();
   assert.equal(await page.locator('#fClassSelect').inputValue(),'小2');
   await page.locator('#classTreeOpen').click();
   await page.locator('#classTreeEdit').click();
   await page.getByRole('button',{name:'小2の分類を変更'}).click();
   await page.locator('#classTreeMoveReset').click();
   await page.locator('#classTreeEditStatus').getByText(/に移動しました/).waitFor();
   assert.equal(writes.at(-1).path,null);assert(await inBranch(['小学生','2年生'],'小2'));
   await page.getByRole('button',{name:'小2の分類を変更'}).click();
   await page.locator('#classTreeMoveDestination').selectOption('new-category');
   await page.locator('#classTreeMoveRoot').fill('少人数講座');
   await page.locator('#classTreeMoveSub').fill('算数');
   await page.locator('#classTreeMoveSave').click();
   await page.locator('#classTreeEditStatus').getByText(/少人数講座.*に移動しました/).waitFor();
   assert.deepEqual(writes.at(-1),{name:'小2',path:['少人数講座','算数']});
   assert.equal(await choose('小2').count(),1);
   assert.equal(await page.locator('#fClassSelect').inputValue(),'小2');
   assert.deepEqual(posts,[]);
   assert.deepEqual(errors,[]);
   console.log(mobile?'PASS mobile existing destination selection and explicit new category':'PASS desktop drag-and-drop to an empty grade');
  } finally{await context.close();}
 }}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
