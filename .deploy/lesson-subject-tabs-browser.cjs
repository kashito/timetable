const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {boundary}=require('./homework-detail-browser.cjs');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox']});
 try{
 for(const mode of (process.argv[2]?[process.argv[2]]:['whole','vertical','group','generator'])){
  for(const mobile of [false,true]){
   const context=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1280,height:920},isMobile:mobile,hasTouch:mobile,timezoneId:'Asia/Tokyo'});
   try{
    const page=await context.newPage();const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('dialog',dialog=>dialog.accept());
    await page.clock.setFixedTime(new Date('2026-10-07T03:00:00Z'));
    await boundary(context,{linked:mode==='group'});
    await context.route('**/lesson_karte_classification_api.php*',r=>r.fulfill({json:{ok:true,rows:[]}}));
    const notes=new Map(),calls=[],archived=new Set(),renamed=new Set();
    const entry=x=>notes.get(x)||{revision:'',memo:'',message:''};
    await context.route('**/lesson_subject_api.php*',async r=>{
      const request=r.request(),url=new URL(request.url());
      if(request.method()==='GET'){return r.fulfill({json:{ok:true,subjects:[...notes.keys()].filter(x=>!archived.has(x)),suggestions:['理科','数学'].filter(x=>!archived.has(x)&&!renamed.has(x)),archived:[...archived],unavailable:[...archived,...renamed],entry:entry(url.searchParams.get('subject')),history:url.searchParams.get('subject')==='理科'?[{date:'2026-10-06',slot:'①',memo:'前回は電流',message:'テスト用の連絡'}]:[]}});}
      const p=request.postDataJSON();calls.push(p);
      if(p.action==='add')notes.set(p.subject,{memo:'',message:'',revision:'add'+calls.length});
      if(p.action==='save'){assert.equal(p.revision,entry(p.subject).revision);notes.set(p.subject,{memo:p.memo,message:p.message,revision:'saved'+calls.length});}
      if(p.action==='merge'){assert.equal(p.revision,entry(p.subject).revision);assert.equal(p.sourceRevision,entry(p.source).revision);notes.set(p.subject,{memo:entry(p.subject).memo+'\n'+entry(p.source).memo,message:entry(p.source).message,revision:'merged'});notes.delete(p.source);}
      if(p.action==='rename'){assert.equal(p.confirmed,true);notes.set(p.newLabel,entry(p.subject));notes.delete(p.subject);renamed.add(p.subject);}
      if(p.action==='delete'){assert.equal(p.confirmed,true);archived.add(p.subject);}
      if(p.action==='restore'){assert.equal(p.confirmed,true);archived.delete(p.subject);}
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
    const memo=page.locator('[data-subject-field="memo"]:visible');
    const msg=page.locator('[data-subject-field="message"]:visible');
    const scope=page.locator(mode==='group'?'#groupContent':mode==='generator'?'#modal':'#teacherOpsModal');
    const common=scope.locator(mode==='group'?'#groupMemo':mode==='generator'?'#generatorRecordMemo':'#lessonRecordMemo');
    const header=scope.locator('.lesson-detail-shortcuts:visible');
    const save=scope.getByRole('button',{name:'この授業のカルテを保存',exact:true});
    const sections=()=>scope.locator('.lesson-detail-card:visible .lesson-detail-heading').allTextContents();
    await tab('共通').waitFor();
    await save.waitFor();
    const commonText=await common.inputValue();
    const commonCards=await sections();
    await scope.locator('.lesson-detail-karte').evaluate(e=>{e.dataset.testOriginal='yes';});
    assert(await tabs.evaluate(e=>e.getBoundingClientRect().top)<await header.evaluate(e=>e.getBoundingClientRect().top));
    await press(button('＋ タブを追加'));await press(button('理科'));
    await memo.waitFor();
    assert.deepEqual(await sections(),commonCards);
    assert.equal(await scope.locator('.lesson-detail-karte[data-test-original=yes]').isVisible(),true);
    assert.equal(await scope.locator('.lesson-detail-due').isVisible(),true);
    assert.equal(await scope.locator('.lesson-detail-next').isVisible(),true);
    assert.equal(await header.isVisible(),true);
    assert.equal(await common.isVisible(),false);
    assert.equal(await common.inputValue(),commonText);
    await press(header.getByRole('link',{name:'カルテ履歴を見る',exact:true}));
    const history=page.locator('.lesson-subject-history-dialog');
    await history.getByText('カルテ：前回は電流').waitFor();
    await press(history.getByRole('button',{name:'閉じる'}));
    await memo.fill('今回の理科');await msg.fill('理科の先生へ');
    await press(tab('共通'));assert.equal(await common.isVisible(),true);
    assert.equal(await common.inputValue(),commonText);
    await press(tab('理科'));assert.equal(await memo.inputValue(),'今回の理科');
    await press(save);
    await tabs.getByText('「理科」を保存しました。',{exact:true}).waitFor();
    await press(button('＋ タブを追加'));await press(button('数学'));
    await page.locator('.lesson-subject-tablist [aria-selected=true]').getByText('数学',{exact:true}).waitFor();
    assert.equal(await memo.inputValue(),'');
    await memo.fill('今回の数学');
    await press(save);
    await tabs.getByText('「数学」を保存しました。',{exact:true}).waitFor();
    await press(tab('理科'));await press(button('タブを合併'));
    await tabs.getByLabel('合併先のタブ',{exact:true}).selectOption('数学');
    await press(button('内容を確認して合併'));
    await page.waitForFunction(()=>document.querySelector('[data-subject-field=memo]')?.value==='今回の数学\n今回の理科');
    assert.equal(await tab('理科').count(),0);
    assert.equal(await msg.inputValue(),'理科の先生へ');
    await press(button('タブ名を編集'));await tabs.getByLabel('新しいタブ名').fill('応用数学');await press(button('名前を保存'));
    await tabs.getByText('タブ名を変更しました。',{exact:true}).waitFor();await tab('応用数学').waitFor();assert.equal(await tab('数学').count(),0);
    assert.equal(await memo.inputValue(),'今回の数学\n今回の理科');
    await press(button('タブを削除'));await tabs.getByText('タブを削除しました。',{exact:true}).waitFor();assert.equal(await tab('応用数学').count(),0);
    await press(button('削除済みタブ'));await press(button('再表示'));await tabs.getByText('タブを再表示しました。',{exact:true}).waitFor();
    assert.equal(await memo.inputValue(),'今回の数学\n今回の理科');
    assert.equal(await tabs.evaluate(e=>e.scrollWidth>e.clientWidth+1),false);
    await press(tab('共通'));assert.equal(await common.isVisible(),true);
    assert.equal(await common.inputValue(),commonText);
    assert.deepEqual(await sections(),commonCards);
    if(mode==='group')assert(calls.every(p=>p.key==='GROUP:'+linkedId));
    assert.deepEqual(calls.map(p=>p.action),['add','save','add','save','merge','rename','delete','restore']);
    assert.deepEqual(errors,[]);
    console.log(mode,mobile?'mobile':'desktop','passed');
   }finally{await context.close();}
  }
 }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
