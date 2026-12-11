// Actual Karte UI with filtered synthetic list and per-slot attendance responses.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=path.resolve(__dirname,'..'),date='2026-11-06';
(async()=>{
 const browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,headless:true,args:['--no-sandbox']}:{channel:'msedge',headless:true});
 try{for(const width of [390,1280]){
  const context=await browser.newContext({viewport:{width,height:900},timezoneId:'Asia/Tokyo',isMobile:width===390,hasTouch:width===390});
  try{
   const p=await context.newPage(),errors=[],lookups=[];
   p.on('pageerror',e=>errors.push(e.message));
   await p.clock.setFixedTime(new Date('2026-11-07T10:00:00Z'));
   const groupId='a'.repeat(24),key='GROUP:'+groupId;
   const records={[key]:{eventKey:key,groupId,date,slot:'⑤⑥',className:'架空連結',teacher:'架空講師',dueHomework:'期限ありの予習',_karteHasFiles:true,_karteHasArchive:true}};
   await context.route('http://fixture/**',route=>{
    const u=new URL(route.request().url()),name=u.pathname.slice(1);
    if(name==='lesson_record_api.php'){
     if(u.searchParams.get('action')==='list_context'){
      const requested=JSON.parse(u.searchParams.get('keys'));lookups.push(...requested);
      return route.fulfill({json:{ok:true,attendance:{[key]:[{slot:'⑤',statuses:{出席:['架空生徒']},total:1},{slot:'⑥',statuses:{出席:['架空生徒']},total:1}]}}});
     }
     assert.equal(u.searchParams.get('action'),'karte_list');
     return route.fulfill({json:{ok:true,records,timings:{[key]:{date,endAt:date+'T18:20:00+09:00'}}}});
    }
    if(name==='shared_notes_api.php')return route.fulfill({json:{ok:true,notes:[],classNameAliases:{}}});
    if(name==='staff-auth.js')return route.fulfill({body:'window.StaffAuth={ready:Promise.resolve({recordDisplay:{}}),user:{name:"架空講師"}};'});
    if(name==='workspace-ui.js')return route.fulfill({body:'window.Workspace={today:()=>"2026-11-07"};'});
    if(name.endsWith('.js')&&!['record-history.js','record-teacher-notes.js','karte-tools.js','karte-subject.js'].includes(name))return route.fulfill({body:''});
    const file=path.join(root,name);
    if(fs.existsSync(file))return route.fulfill({body:fs.readFileSync(file),contentType:name.endsWith('.html')?'text/html':name.endsWith('.js')?'application/javascript':'text/css'});
    return route.fulfill({status:404,body:''});
   });
   await p.goto('http://fixture/lesson_records.html');
   await p.waitForFunction(()=>document.querySelector('#attendanceProgress')?.textContent.includes('100%'));
   const cards=p.locator('#list>.card');assert.equal(await cards.count(),1);
   const card=cards.first(),visible=await card.innerText();
   assert.match(visible,/⑤⑥/);assert.match(visible,/期限ありの予習/);assert.match(visible,/連結前の記録・添付資料/);
   assert.equal(await card.locator('.record-content-label').count(),0);
   assert.match(await card.locator('.detailBtn').getAttribute('href'),new RegExp('lesson_group.+id='+groupId));
   assert.deepEqual(lookups,[key]);assert.deepEqual(errors,[]);
   console.log('PASS '+width+' px: linked Karte once, due homework and archive/material access, no empty memo view, attendance lookup preserved');
  }finally{await context.close();}
 }}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
