const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {boundary}=require('./homework-detail-browser.cjs');
const date='2026-10-07';
const row=(slot,start,end,cls='検証連結授業',room='青')=>({'日付':date,'時間番号':slot,'クラス':cls,'担当講師':'検証講師','種別':'授業','科目':'理科','教室':room,'開始':start,'終了':end,'_sourceKey':room+slot});
const members=[row('⑦','18:30','19:10'),row('⑧','19:20','20:00'),row('⑨','20:10','22:00')];
const adjacent=row('⑩','21:00','21:40','別の予定');
const single=row('②','14:20','16:40','検証単独授業','黄');
const normal=row('⑪','21:50','22:30','通常枠','黄');
const schedule=[...members,adjacent,single,normal];
const key=r=>['日付','時間番号','クラス','担当講師','種別','科目'].map(f=>r[f]).join('|');
const id='a'.repeat(24);
const group={id,key:'GROUP:'+id,active:true,date,slots:'⑦⑧⑨',className:'検証連結授業',teacher:'検証講師',room:'青',start:'18:30',end:'22:00',sources:members.map(r=>r._sourceKey),lessonKeys:members.map(key)};

(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,headless:true,args:['--no-sandbox']});
 try{
  for(const width of [1280,390]){
   const mobile=width===390,c=await browser.newContext({viewport:{width,height:880},isMobile:mobile,hasTouch:mobile,timezoneId:'Asia/Tokyo'});
   try{
    const p=await c.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
    await p.clock.setFixedTime(new Date('2026-10-07T03:00:00Z'));
    const fixture=await boundary(c);await c.route('**/data_api.php*',r=>r.fulfill({json:{ok:true,initialized:true,schedule,students:[]}}));
    await c.route('**/lesson_group_api.php*',r=>new URL(r.request().url()).searchParams.get('action')==='index'?r.fulfill({json:{ok:true,groups:[group]}}):r.fallback());
    await p.goto('https://test.local/schedule_generator.php');
    const linked=p.locator('.lesson[data-source-key="青⑦"][data-linked-id]'),solo=p.locator('.lesson[data-source-key="黄②"]'),other=p.locator('.lesson[data-source-key="青⑩"]');
    await linked.waitFor();
    await p.waitForFunction(()=>document.querySelector('.lesson[data-source-key="青⑦"]')?.classList.contains('lesson-resizable'));
    assert.equal(await linked.getAttribute('data-linked-slots'),'["⑦","⑧","⑨"]');
    assert.equal(await linked.getAttribute('data-end'),'22:00');
    assert.equal(await solo.getAttribute('data-linked-id'),null);
    assert.equal(await other.count(),1);
    const slot=(room,s)=>p.locator(`.generator-slot[data-date="2026/10/07"][data-room="${room}"][data-slot="${s}"]`);
    if(mobile){
     assert.match(await slot('青','⑨').locator('.generator-mobile-slot-label').textContent(),/連結授業の続き/);
     for(const s of ['⑩','⑪']){
      const copy=slot('青',s).locator('.generator-mobile-slot-label');
      assert.match(await copy.textContent(),/時刻延長：検証連結授業 18:30〜22:00/);
      assert.doesNotMatch(await copy.textContent(),/連結授業の続き/);
     }
     assert.match(await slot('黄','④').locator('.generator-mobile-slot-label').textContent(),/時刻延長：検証単独授業 14:20〜16:40/);
     assert.doesNotMatch(await slot('黄','⑤').locator('.generator-mobile-slot-label').textContent(),/時刻延長/);
     assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
     assert.equal(await linked.evaluate(e=>e.style.width),'');
    }else{
     const measure=async()=>{
      await p.evaluate(()=>window.DayCompare.layout()); // Observer/relayout must not restore the stale ⑨ boundary.
      const L=await linked.boundingBox(),N=await slot('青','⑪').boundingBox(),O=await other.boundingBox(),S=await solo.boundingBox(),F=await slot('黄','④').boundingBox();
      const expected=N.x+N.width/4;
      assert.ok(Math.abs(L.x+L.width-expected)<9,JSON.stringify({L,N,expected}));
      assert.ok(Math.abs(S.x+S.width-(F.x+F.width))<9,JSON.stringify({S,F}));
      assert.ok(O.y>=L.y+L.height||L.y>=O.y+O.height,JSON.stringify({O,L}));
     };
     await measure();
     await p.setViewportSize({width:1460,height:880});await measure();
     await p.evaluate(()=>window.Generator.render());await linked.waitFor();await measure();
    }
    assert.deepEqual(errors,[]);
    assert.equal(fixture.posts.filter(x=>/^lesson_(add|resize|group|group_move)_api\.php$/.test(x.file)).length,0);
    console.log(`${width}px: saved times, partial last slot, neighboring lesson, unchanged link members, no writes`);
   }finally{await c.close();}
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
