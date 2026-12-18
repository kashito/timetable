const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {boundary}=require('./homework-detail-browser.cjs');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox']});
 try{
 for(const mode of ['whole','vertical','group','generator']){
  for(const mobile of [false,true]){
   const context=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1280,height:920},isMobile:mobile,hasTouch:mobile,timezoneId:'Asia/Tokyo'});
   try{
    const page=await context.newPage();const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('dialog',dialog=>dialog.accept());
    await page.clock.setFixedTime(new Date('2026-10-07T03:00:00Z'));
    await boundary(context,{linked:mode==='group'});
    const notes=new Map(),calls=[];
    const entry=x=>notes.get(x)||{revision:'',memo:'',message:''};
    await context.route('**/lesson_subject_api.php*',async r=>{
      const request=r.request(),url=new URL(request.url());
      if(request.method()==='GET'){return r.fulfill({json:{ok:true,subjects:[...notes.keys()],suggestions:['理科','数学'],entry:entry(url.searchParams.get('subject')),history:url.searchParams.get('subject')==='理科'?[{date:'2026-10-06',slot:'①',memo:'前回は電流',message:'テスト用の連絡'}]:[]}});}
      const p=request.postDataJSON();calls.push(p);
      if(p.action==='add')notes.set(p.subject,{memo:'',message:'',revision:'add'+calls.length});
      if(p.action==='save'){assert.equal(p.revision,entry(p.subject).revision);notes.set(p.subject,{memo:p.memo,message:p.message,revision:'saved'+calls.length});}
      if(p.action==='merge'){assert.equal(p.revision,entry(p.subject).revision);assert.equal(p.sourceRevision,entry(p.source).revision);notes.set(p.subject,{memo:entry(p.subject).memo+'\n'+entry(p.source).memo,message:entry(p.source).message,revision:'merged'});notes.delete(p.source);}
      return r.fulfill({json:{ok:true,entry:entry(p.subject)}});
    });
    const linkedId='a'.repeat(24),url=mode==='group'?'lesson_group.html?id='+linkedId:mode==='generator'?'schedule_generator.php':(mode==='whole'?'teacher2026summer.html':'teacher2026summer_vertical.html')+'?teacher='+encodeURIComponent('検証講師');
    await page.goto('https://test.local/'+url);
    if(mode==='whole'||mode==='vertical'){const lesson=page.locator('#schedule .event[data-date="2026-10-07"]').first();await lesson.click();}
    if(mode==='generator'){
     await page.waitForFunction(()=>window.Generator?.rows().length>0);
     await page.evaluate(()=>Generator.open(Generator.rows().find(r=>r['日付'].replaceAll('/','-')==='2026-10-07')));
    }
    const tabs=page.locator('.lesson-subject-tabs:visible');
    const press=el=>mobile?el.tap():el.click();
    const tab=name=>tabs.getByRole('tab',{name,exact:true});
    const button=name=>tabs.getByRole('button',{name,exact:true});
    const panel=page.locator('.lesson-subject-panel:visible');
    const memo=panel.getByLabel('カルテ本文',{exact:true});
    const msg=panel.getByLabel('先生への連絡を入力',{exact:true});
    const common=page.locator(mode==='group'?'#groupAttendanceSection':mode==='generator'?'#generatorOps':'#opsBody .group-detail-columns:not(.lesson-subject-panel *)');
    await tab('共通').waitFor();
    assert.equal(await common.isVisible(),true);
    const header=mode==='group'?page.locator('.group-record-links'):page.locator('.lesson-detail-shortcuts:visible');
    assert(await tabs.evaluate(e=>e.getBoundingClientRect().top)<await header.evaluate(e=>e.getBoundingClientRect().top));
    const commonCard=page.locator('.lesson-detail-karte:visible');
    const cardStyle=el=>el.evaluate(e=>{
      const css=getComputedStyle(e);
      return {width:Math.round(e.getBoundingClientRect().width),padding:css.padding,borderRadius:css.borderRadius,background:css.backgroundColor,topColor:css.borderTopColor};
    });
    const expectedStyle=await cardStyle(commonCard);
    const scroller=page.locator(mode==='group'?'#groupContent':mode==='generator'?'#modal .modal-content-scroll':'#opsBody');
    await press(button('＋ タブを追加'));await press(button('理科'));
    await panel.getByText('カルテ：前回は電流').waitFor();
    assert.equal(await scroller.isVisible(),true);
    assert.deepEqual(await cardStyle(panel.locator('.lesson-detail-karte')),expectedStyle);
    assert.equal(await panel.locator('.lesson-detail-teachers').isVisible(),true);
    assert.equal(await page.locator('.lesson-detail-due:visible,.lesson-detail-next:visible').count(),0);
    assert.equal(await common.isVisible(),false);
    await memo.fill('今回の理科');await msg.fill('理科の先生へ');
    await press(tab('共通'));assert.equal(await common.isVisible(),true);
    await press(tab('理科'));assert.equal(await memo.inputValue(),'今回の理科');
    await press(panel.getByRole('button',{name:'このタブを保存',exact:true}));
    await tabs.getByText('「理科」を保存しました。',{exact:true}).waitFor();
    await press(button('＋ タブを追加'));await press(button('数学'));
    await memo.fill('今回の数学');
    await press(panel.getByRole('button',{name:'このタブを保存',exact:true}));
    await tabs.getByText('「数学」を保存しました。',{exact:true}).waitFor();
    await press(tab('理科'));await press(button('タブを合併'));
    await tabs.getByLabel('合併先のタブ',{exact:true}).selectOption('数学');
    await press(button('内容を確認して合併'));
    await page.waitForFunction(()=>document.querySelector('.lesson-subject-panel [data-subject-field=memo]')?.value==='今回の数学\n今回の理科');
    assert.equal(await tab('理科').count(),0);
    assert.equal(await msg.inputValue(),'理科の先生へ');
    assert.equal(await tabs.evaluate(e=>e.scrollWidth>e.clientWidth+1),false);
    await press(tab('共通'));assert.equal(await common.isVisible(),true);
    if(mode==='group')assert(calls.every(p=>p.key==='GROUP:'+linkedId));
    assert.deepEqual(calls.map(p=>p.action),['add','save','add','save','merge']);
    assert.deepEqual(errors,[]);
    console.log(mode,mobile?'mobile':'desktop','passed');
   }finally{await context.close();}
  }
 }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
