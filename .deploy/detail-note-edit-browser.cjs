const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {boundary}=require('./homework-detail-browser.cjs');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true});
 try{
  for(const mode of ['whole','vertical','generator','group','teacher']){
   const ctx=await browser.newContext({viewport:{width:mode==='whole'?1280:390,height:850},timezoneId:'Asia/Tokyo'});
   await boundary(ctx,{linked:mode==='group'});
   const page=await ctx.newPage();page.setDefaultTimeout(5500);
   const errors=[],posts=[];
   page.on('pageerror',e=>errors.push(e.message));
   await page.clock.setFixedTime(new Date('2026-10-07T03:00:00Z'));
   if(mode==='teacher')await ctx.route('**/staff_auth_api.php*',r=>r.fulfill({json:{ok:true,user:{id:'teacher',name:'検証講師',role:'teacher'},csrf:'fixture'}}));
   const staff=[{id:'t1',name:'検証講師'}];
   const notes=[{id:'note',text:'最初の連絡',version:'1',completionHistory:[],done:false,author:'講師'},
    {id:'todo',todo:true,assignees:staff,text:'準備',version:'2',completionHistory:[],done:false,author:'講師'}];
   await ctx.route('**/shared_notes_api.php*',async route=>{
    const req=route.request();
    if(req.method()==='POST'){
     const body=req.postDataJSON();posts.push(body);
     if(posts.length===1)return route.fulfill({status:409,json:{ok:false,error:'別画面で更新済み'}});
     const item=notes.find(x=>x.id===body.id);item.text=body.text;item.version+='a';
    }
    return route.fulfill({json:{ok:true,notes,staff,counts:{}}});
   });
   const path=mode==='group'?'lesson_group.html?id='+'a'.repeat(24):mode==='generator'?'schedule_generator.php':
    (mode==='vertical'?'teacher2026summer_vertical.html':'teacher2026summer.html')+'?teacher='+encodeURIComponent('検証講師');
   await page.goto('https://test.local/'+path);
   if(mode==='generator'){
    await page.waitForFunction(()=>window.Generator?.rows().length>0);
    await page.evaluate(()=>Generator.open(Generator.rows().find(r=>r['日付'].replaceAll('/','-')==='2026-10-07')));
   }else if(mode!=='group')await page.locator('#schedule .event[data-date="2026-10-07"]').first().click();
   await page.locator('.shared-note-text').filter({hasText:'最初の連絡'}).first().waitFor();
   if(mode==='teacher'){assert.equal(await page.locator('[data-note-edit]').count(),0);}
   else{
    const form=page.locator('dialog.shared-note-editor'),field=form.locator('textarea');
    await page.locator('[data-note-edit="note"]').click();
    assert.equal(await field.inputValue(),'最初の連絡');
    await field.fill('検証の修正');
    await form.locator('[data-save]').click();
    await form.getByText('別画面で更新済み').waitFor();
    assert.equal(await field.inputValue(),'検証の修正');
    await form.locator('[data-cancel]').click();
    await page.locator('[data-note-edit="note"]').click();
    await field.fill('本文変更');await form.locator('[data-save]').click();
    await page.locator('.shared-note-text').filter({hasText:'本文変更'}).waitFor();
    assert.equal(posts[1].action,'editNote');assert.equal(posts[1].version,'1');
    await page.locator('[data-note-edit="todo"]').click();
    await form.locator('select').selectOption('staff:t1');
    await field.fill('配布資料を準備');await form.locator('[data-save]').click();
    await page.locator('.shared-note-text').filter({hasText:'配布資料を準備'}).waitFor();
    assert.deepEqual(posts[2].assigneeIds,['t1']);assert.equal(posts[2].action,'editTodo');
   }
   assert.deepEqual(errors,[]);console.log(mode,'PASS');await ctx.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
