const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {boundary}=require('./homework-detail-browser.cjs');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true});
 try{for(const width of [390,1280]){
  const c=await browser.newContext({viewport:{width,height:880},timezoneId:'Asia/Tokyo',isMobile:width===390,hasTouch:width===390});
  try{
   const p=await c.newPage(),posts=[];p.setDefaultTimeout(12000);
   await p.clock.setFixedTime(new Date('2026-10-07T03:00:00Z'));await boundary(c,{linked:false});
   await c.route('**/lesson_group_move_api.php*',r=>{
    if(r.request().method()==='POST'){posts.push(r.request().postDataJSON());return r.fulfill({json:{ok:true}});}
    return r.fulfill({json:{ok:true,version:'fixture',teachers:['検証講師'],options:{className:['検証クラス','変更クラス'],subject:['英語','数学']},rows:[
     {'開始':'13:30','終了':'14:10','クラス':'検証クラス','科目':'英語','種別':'授業','時間番号':'①'},
     {'開始':'14:20','終了':'15:00','クラス':'検証クラス','科目':'英語','種別':'授業','時間番号':'②'}]}});
   });
   const group={id:'a'.repeat(24),className:'検証クラス',date:'2026-10-07',slots:'①②',teacher:'検証講師',room:'青',end:'15:00',sources:['fixture:2026-10-07①','fixture:2026-10-07②']};
   const next={'時間番号':'③','開始':'15:10','終了':'15:50','_sourceKey':'fixture:next'};
   await c.route('**/lesson_group_extend_api.php?*',r=>r.fulfill({json:{ok:true,group,candidates:[{row:next}],members:[],version:'fixture'}}));
   await c.route('**/lesson_group_lengthen_api.php?*',r=>r.fulfill({json:{ok:true,group,row:next,slots:'①②③',mode:'new',version:'fixture'}}));
   await p.goto('https://test.local/schedule_generator.php');
   await p.locator('#grid .lesson[data-date="2026-10-07"]').first().click();
   await p.getByRole('navigation',{name:'この授業のショートカット'}).getByRole('button',{name:'授業を変更'}).click();
   assert.equal(await p.locator('#fDate').evaluate(e=>e===document.activeElement),true);
   await p.goto('https://test.local/lesson_group.html?id='+'a'.repeat(24));
   const edit=p.getByRole('navigation',{name:'この授業のショートカット'}).getByRole('button',{name:'授業を変更'});
   await edit.waitFor();const r=await edit.boundingBox();assert(r.y<420&&r.height>=44);
   const add=p.locator('#groupAddPeriods'),dialog=p.locator('#groupScheduleDialog');
   await add.locator('summary').click();await add.getByRole('button',{name:'配置済みのコマを追加・連結'}).click();
   await dialog.getByText('選んだコマを追加して連結',{exact:true}).waitFor();await dialog.getByRole('button',{name:'キャンセル'}).click();
   await add.locator('summary').click();await add.getByRole('button',{name:'次のコマを新しく作って延長'}).click();
   await dialog.getByRole('heading',{name:'後ろへ1コマ延長'}).waitFor();await dialog.getByRole('button',{name:'キャンセル'}).click();
   await edit.click();
   const d=p.locator('#groupScheduleDialog');
   await d.getByLabel('クラス',{exact:true}).fill('変更クラス');
   await d.getByLabel('科目',{exact:true}).fill('数学');
   await d.getByLabel('種別',{exact:true}).fill('補習');
   await d.getByLabel('終了',{exact:true}).fill('15:05');
   await d.getByRole('button',{name:'変更を保存',exact:true}).click();
   await p.getByText('授業を変更しました。',{exact:true}).waitFor();
   assert.equal(posts.length,1);assert.equal(posts[0].className,'変更クラス');assert.equal(posts[0].subject,'数学');
   assert.equal(posts[0].lessonType,'補習');assert.equal(posts[0].endTime,'15:05');
   assert.equal(posts[0].startTime,undefined);assert.match(p.url(),/lesson_group\.html/);
   console.log('PASS '+width+' px: same top edit entry, linked form and in-place save');
  }finally{await c.close();}
 }}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
