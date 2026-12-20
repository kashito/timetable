const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE);
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.BROWSER_EXE,headless:true,args:['--no-sandbox']});
 try{
  for(const width of [1280,390]){
   const context=await browser.newContext({viewport:{width,height:850},isMobile:width===390,hasTouch:width===390});
   const base=process.env.PAYROLL_EXTENSION_URL, p=await context.newPage(), errors=[];
   p.on('pageerror',e=>errors.push(e.message));
   const auth=await (await context.request.get(base+'/staff_auth_api.php')).json();
   const login=await context.request.post(base+'/staff_auth_api.php',{headers:{'X-CSRF-Token':auth.csrf},data:{action:'login',id:'admin',password:process.env.PAYROLL_EXTENSION_PASSWORD}});
   assert.equal(login.status(),200);
   await p.clock.setFixedTime(new Date('2026-10-05T12:00:00+09:00'));
   await p.goto(base+'/payroll.php');
   await p.waitForFunction(()=>document.querySelector('#status').textContent.includes('読込'));
   await p.locator('#teacher').selectOption('Synthetic teacher A');
   await p.waitForFunction(()=>!document.querySelector('#payrollAdjustmentSave').disabled);
   assert.equal(await p.locator('#totalKoma').textContent(),'3');
   assert.equal(await p.locator('#totalPay').textContent(),'¥3,000');
   assert.equal(await p.getByRole('spinbutton',{name:'小学生 1000円の最終コマ数',exact:true}).getAttribute('placeholder'),'3');
   await p.locator('.detail-box summary').click();
   assert.match(await p.locator('#detail').textContent(),/② ＋延長 ③④/);
   assert.match(await p.locator('#detail').textContent(),/¥1,000¥3,000/);
   await p.getByRole('button',{name:'小5',exact:true}).click();
   assert.match(await p.locator('#payrollLessonsPeriod').textContent(),/3コマ分/);
   assert.match(await p.locator('#payrollLessonsList').textContent(),/3コマ分・¥3,000/);
   assert.deepEqual(errors,[]);
   await context.close();
   console.log(width+'px: overview, adjustment, breakdown, and original lesson link');
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
