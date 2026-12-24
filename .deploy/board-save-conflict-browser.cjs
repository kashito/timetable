// Browser regression: real board UI, isolated synthetic API with version conflicts.
const assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),http=require('http');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=path.resolve(__dirname,'..'),date='2026-12-24';
const row=(id,instruction,extra={})=>({id,kind:'note',visible:true,advanceNotice:false,displayStartAt:'',highlight:false,animation:'none',time:'',target:'',place:'',instruction,...extra});
const slide=(id,body,extra={})=>({id,kind:'notice',title:'案内',body,visible:true,seconds:10,image:null,...extra});
const states={};let posts=0,conflicts=0,loseResponse=false;
const daily=(board='all')=>({boardId:board,date,canEdit:true,serverTime:date+'T12:00:00Z',settings:{title:board==='blue'?'PC':'掲示板',background:'white'},rows:[row('existingrow01','既存の記事')],version:'v1'});
const guides=(board='all')=>({board,date,canEdit:true,mainSeconds:20,slides:[slide('existingguide01','既存案内',{image:{id:'existingimage',mime:'image/png',size:20}})],version:'v1'});
let version=1;
const change=(s,fields)=>Object.assign(s,fields,{version:'v'+(++version)});
const allowed=new Set(['daily_board.html','room_board.html','board_guides.html','daily-board.js','board-guides.js','board-save.js','daily-board.css','board-guides.css','workspace-ui.css']);
const server=http.createServer(async(req,res)=>{
 const u=new URL(req.url,'http://127.0.0.1'),name=u.pathname.slice(1),json=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(data));};
 if(['daily_board_api.php','board_guides_api.php'].includes(name)){
  const kind=name==='daily_board_api.php'?'daily':'guide';
  if(u.searchParams.has('action'))return json(404,{});
  const key=kind+':'+(u.searchParams.get('board')||'all');
  if(req.method==='GET'){return json(200,{ok:true,[kind==='daily'?'board':'guide']:states[key]});}
  const chunks=[];for await(const c of req)chunks.push(c);
  const p=JSON.parse(Buffer.concat(chunks)),s=states[kind+':'+p.board];posts++;
  if(s.receipt?.id===p.requestId)return json(200,{ok:true,[kind==='daily'?'board':'guide']:s});
  if(p.version!==s.version){conflicts++;return json(409,{ok:false,error:'別の画面で更新されています。読み込み直してください。'});}
  if(kind==='daily'){assert.equal(new Set(p.rows.map(x=>x.id)).size,p.rows.length);change(s,{rows:p.rows,settings:p.settings||s.settings,receipt:{id:p.requestId}});}
  else{assert.equal(new Set(p.slides.map(x=>x.id)).size,p.slides.length);change(s,{slides:p.slides,mainSeconds:p.mainSeconds,saveDefaults:p.saveDefaults,receipt:{id:p.requestId}});}
  if(loseResponse){loseResponse=false;return json(503,{ok:false,error:'synthetic response lost'});}
  return json(200,{ok:true,[kind==='daily'?'board':'guide']:s});
 }
 if(name==='staff-auth.js'){res.writeHead(200,{'Content-Type':'text/javascript'});return res.end("window.StaffAuth={user:{role:'admin'},ready:Promise.resolve()};");}
 if(['workspace-ui.js','student-header.js'].includes(name)){res.writeHead(200,{'Content-Type':'text/javascript'});return res.end('');}
 if(!allowed.has(name)){res.writeHead(404);return res.end();}
 res.writeHead(200,{'Content-Type':name.endsWith('.js')?'text/javascript':name.endsWith('.css')?'text/css':'text/html; charset=utf-8'});res.end(fs.readFileSync(path.join(root,name)));
});
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const url='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch(process.env.PLAYWRIGHT_EDGE?{channel:'msedge',headless:true}:{headless:true});
 try{
 for(const width of [1280,390])for(const board of ['all','blue']){
  const b=states['daily:'+board]=daily(board),g=states['guide:'+board]=guides(board),ctx=await browser.newContext({viewport:{width,height:850},timezoneId:'Asia/Tokyo'});
  const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(url+'/'+(board==='blue'?'room_board.html':'daily_board.html')+'?date='+date);
  await page.locator('.db-edit').click();await page.locator('.db-add-note').click();await page.locator('.db-edit-row textarea').last().fill('新規投稿');
  change(b,{rows:[row('existingrow01','別画面で変更'),row('remoteadded01','別画面で追加',{visible:false})]});
  await page.locator('.db-save').click();await page.locator('.db-edit-dialog').waitFor({state:'detached'});
  assert.deepEqual(b.rows.map(r=>r.instruction),['別画面で変更','別画面で追加','新規投稿']);assert.equal(b.rows[1].visible,false);
  // Genuine collision: decline keeps editor and draft, retry confirms just that field.
  await page.locator('.db-edit').click();await page.locator('.db-edit-row textarea').first().fill('手元の更新');
  change(b,{rows:b.rows.map((r,i)=>i===0?{...r,instruction:'競合する更新',highlight:true}:r)});
  page.once('dialog',d=>d.dismiss());await page.locator('.db-save').click();await page.getByText('保存を中止しました。入力は残っています。',{exact:true}).waitFor();
  assert.equal(await page.locator('.db-edit-row textarea').first().inputValue(),'手元の更新');assert.equal(b.rows[0].instruction,'競合する更新');
  page.once('dialog',d=>d.accept());await page.locator('.db-save').click();await page.locator('.db-edit-dialog').waitFor({state:'detached'});assert.equal(b.rows[0].instruction,'手元の更新');assert.equal(b.rows[0].highlight,true);
  // A lost response is retried with the same ID, not a duplicate post.
  await page.locator('.db-quick summary').click();await page.locator('.db-quick select[name=kind]').selectOption('note');await page.locator('.db-quick textarea').fill('応答途絶テスト');loseResponse=true;await page.locator('.db-quick button[type=submit]').click();await page.getByText('追加しました。',{exact:true}).waitFor();assert.equal(b.rows.filter(r=>r.instruction==='応答途絶テスト').length,1);
  // Guide image metadata and concurrent new guide survive stale notice save.
  await page.locator('button').filter({hasText:/^案内を編集$/}).click();await page.locator('[data-add]').click();await page.locator('[data-title]').last().fill('追加案内');await page.locator('[data-body]').last().fill('手元の案内');
  change(g,{slides:[{...g.slides[0],body:'他画面の案内変更'},slide('remoteguide01','他画面追加')]});
  await page.locator('.bg-editor button[type=submit]').click();await page.locator('.bg-editor').waitFor({state:'detached'});
  assert.deepEqual(g.slides.map(s=>s.body),['他画面の案内変更','他画面追加','手元の案内']);assert.equal(g.slides[0].image.id,'existingimage');assert.equal(g.saveDefaults,false);
  assert.deepEqual(errors,[]);await ctx.close();console.log('PASS',width,board);
 }
 assert(conflicts>=12);console.log({posts,conflicts});
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);server.close();process.exitCode=1;});
