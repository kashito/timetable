const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {boundary}=require('./homework-detail-browser.cjs');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox']});
 try{
  for(const mobile of [false,true]){
   const ctx=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1280,height:900},isMobile:mobile,hasTouch:mobile,timezoneId:'Asia/Tokyo'});
   const page=await ctx.newPage(),errors=[],posts=[];
   try{
    page.on('pageerror',e=>errors.push(e.message));
    await page.clock.setFixedTime(new Date('2026-10-07T03:00:00Z'));
    await boundary(ctx);
    const classes=[
     {name:'検証クラス',lessons:5,hidden:false,deleteReason:'授業予定・履歴があるため削除できません。'},
     {name:'未使用クラス',lessons:0,hidden:false,deleteReason:''}
    ];
    const students=()=>classes.map(c=>({'クラス':c.name,'生徒名':c.lessons?'検証生徒':''}));
    let version=1,emptyResponse=true;
    await ctx.route('**/class_manage.php',r=>r.fulfill({contentType:'text/html',body:fs.readFileSync(path.join(__dirname,'../class_manage.php'),'utf8').replace(/<\?php[\s\S]*?\?>/g,'')}));
    await ctx.route('**/class_members_api.php*',r=>r.fulfill({json:{ok:true,students:students(),directory:{}}}));
    await ctx.route("**/data_api.php*",r=>r.fulfill({json:{ok:true,initialized:true,students:students(),schedule:[{"日付":"2026-10-07","時間番号":"①","クラス":"検証クラス","担当講師":"検証講師","種別":"授業","科目":"英語","教室":"青","開始":"13:30","終了":"14:10"}]}}));
    await ctx.route('**/class_manage_api.php*',r=>{
     if(r.request().method()==='GET'){
      if(emptyResponse){emptyResponse=false;return r.fulfill({status:500,contentType:'application/json',body:''});}
      return r.fulfill({json:{ok:true,classes,version:String(version)}});
     }
     const data=r.request().postDataJSON(),row=classes.find(c=>c.name===data.sourceClass);posts.push(data);
     assert.equal(data.version,String(version));assert.ok(row);version++;
     if(data.action==='delete'){assert.equal(data.confirmed,true);assert.equal(row.deleteReason,'');classes.splice(classes.indexOf(row),1);}
     if(data.action==='visibility')row.hidden=data.hidden;
     return r.fulfill({json:{ok:true}});
    });
    await ctx.route('**/lesson_visibility_api.php*',r=>r.fulfill({json:{ok:true,hidden:classes.filter(c=>c.hidden).map(c=>c.name)}}));
    const management='https://test.local/class_manage.php';
    await page.goto(management);
    const press=el=>mobile?el.tap():el.click();
    const button=(name)=>page.getByRole('button',{name,exact:true});
    const active=page.locator('#classManageList article').filter({hasText:'検証クラス'});
    await page.getByText('クラス管理の応答を読み取れませんでした。時間をおいて再読み込みしてください。',{exact:true}).waitFor();
    await press(button('再読み込み'));
    await active.waitFor();
    await press(button('検証クラスを非表示'));
    await press(button('非表示にする'));
    await page.getByText('検証クラスを非表示にしました。',{exact:true}).waitFor();
    assert.equal(await active.count(),0);
    await page.goto('https://test.local/schedule_generator.php');
    await page.waitForFunction(()=>window.Generator?.rows().length>0);
    await page.locator('.lesson[data-class="検証クラス"]').first().waitFor();
    assert.equal(await page.locator('#fClassSelect option[value="検証クラス"]').count(),0);
    assert.equal(await page.locator('#fClassSelect option[value="未使用クラス"]').count(),1);
    await page.goto(management);
    await page.getByLabel('非表示のクラスも表示').check();
    await active.getByText('選択肢で非表示').waitFor();
    await press(button('検証クラスを再表示'));
    await press(button('再表示する'));
    await page.getByText('検証クラスを再表示しました。',{exact:true}).waitFor();
    await press(button('検証クラスを削除'));
    await page.getByText(/授業予定・履歴があるため削除できません/).waitFor();
    assert.equal(await button('削除する').count(),0);
    await press(page.getByRole('dialog').getByRole('button',{name:'閉じる',exact:true}));
    await press(button('未使用クラスを削除'));
    await press(page.getByRole('dialog').getByRole('button',{name:'キャンセル',exact:true}));
    assert.equal(posts.length,2);
    await press(button('未使用クラスを削除'));
    await press(button('削除する'));
    await page.getByText('未使用クラスを削除しました。',{exact:true}).waitFor();
    await page.reload();
    await active.waitFor();
    assert.equal(await button('未使用クラスを削除').count(),0);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
    await page.goto('https://test.local/schedule_generator.php');
    await page.waitForFunction(()=>window.Generator?.rows().length>0);
    assert.equal(await page.locator('#fClassSelect option[value="未使用クラス"]').count(),0);
    assert.equal(await page.locator('#fClassSelect option[value="検証クラス"]').count(),1);
    assert.deepEqual(posts.map(p=>p.action),['visibility','visibility','delete']);
    assert.deepEqual(errors,[]);
    console.log(mobile?'Mobile passed':'Desktop passed');
   }finally{await ctx.close();}
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
