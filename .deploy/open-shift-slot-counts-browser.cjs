const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {boundary}=require('./homework-detail-browser.cjs');
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true});
 try{for(const width of [390,1280])for(const file of ['teacher2026summer.html','schedule_generator.php']){
  const mobile=width===390, ctx=await b.newContext({viewport:{width,height:900},isMobile:mobile,hasTouch:mobile,timezoneId:'Asia/Tokyo'});
  try{
   const p=await ctx.newPage();p.setDefaultTimeout(10000);await p.clock.setFixedTime(new Date('2026-10-07T03:00:00Z'));await boundary(ctx);
   const date='2026-10-07';let fail=false,rows=[{teacher:'検証A',slots:['⑨','⑧','⑧']},{teacher:'検証B',slots:['⑧']}];
   await ctx.route('**/teacher_open_slots_api.php?*',r=>{
    const dates=new URL(r.request().url()).searchParams.get('dates').split(',');
    return r.fulfill(fail?{status:500,json:{ok:false,error:'fixture'}}:{json:{ok:true,scope:'all',days:Object.fromEntries(dates.map(d=>[d,d===date?rows:[]]))}});
   });
   await p.goto('https://test.local/'+file);
   const box=p.locator('[data-open-shift-date="'+date+'"]'),summary=box.locator(':scope>summary');
   await summary.locator('.teacher-open-count').first().waitFor();
   assert.deepEqual(await summary.locator('.teacher-open-count').allTextContents(),['⑧2','⑨1']);
   assert.equal(await summary.locator('.teacher-open-count').first().getAttribute('aria-label'),'⑧ 2名');
   assert.equal(await box.evaluate(e=>e.open),false);
   await (mobile?summary.tap():summary.click());
   assert.equal(await box.locator('li').count(),2);
   const refresh=()=>p.evaluate(()=>document.dispatchEvent(new Event('teacher-open-slots-saved')));
   rows=[{teacher:'検証A',slots:['⑨']}];await refresh();await summary.getByText('⑨1',{exact:true}).waitFor();
   await summary.getByText('⑧2',{exact:true}).waitFor({state:'detached'});
   assert.equal(await box.evaluate(e=>e.open),true);
   rows=[];await refresh();await summary.getByText('勤務OK・未割当 なし',{exact:true}).waitFor();
   fail=true;await refresh();await summary.getByText('勤務OK・未割当：確認できません',{exact:true}).waitFor();
   console.log('PASS '+file+' '+width+'px: closed summary ⑧2 ⑨1, details, updated/empty/error states');
  }finally{await ctx.close();}
 }}finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
