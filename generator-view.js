(()=>{
  const preference='timetable.generator.headerCollapsed';
  const candidates='.generator-slot,.generator-day-label,.generator-day-info,.generator-room-label';
  const ident=e=>({date:e.dataset.viewDate||e.dataset.date,slot:e.dataset.slot,room:e.dataset.viewRoom??e.dataset.room,kind:e.classList.contains('generator-slot')?'slot':e.classList.contains('generator-day-label')?'day':e.classList.contains('generator-day-info')?'info':'room'});
  const dateKey=value=>String(value||'').replaceAll('-','/');
  function visible(e){const r=e.getBoundingClientRect();return r.height>0&&r.width>0;}
  function capture(){
    const grid=document.getElementById('gridWrap');if(!grid)return null;
    const rect=grid.getBoundingClientRect(),head=document.getElementById('wholeTimeHeader');
    const edge=Math.max(0,rect.top,document.getElementById('generatorViewBar')?.getBoundingClientRect().bottom||0,head&&!head.hidden?head.getBoundingClientRect().bottom:0);
    const entries=[...grid.querySelectorAll(candidates)].filter(e=>{const r=e.getBoundingClientRect();return r.height>0&&r.width>0&&r.bottom>edge&&r.top<innerHeight;});
    const record=e=>({...ident(e),offset:e.getBoundingClientRect().top});
    const first=entries[0],date=dateKey(first&&ident(first).date);
    return {top:window.scrollY,left:grid.scrollLeft,anchor:first?record(first):null,
      alternatives:entries.filter(e=>e!==first&&dateKey(ident(e).date)===date).slice(0,20).map(record),
      dayOffset:first?[...grid.querySelectorAll('.generator-day-label')].find(e=>dateKey(ident(e).date)===date)?.getBoundingClientRect().top:null};
  }
  function restore(position,{initial=true}={}){
    const grid=document.getElementById('gridWrap');if(!grid||!position)return;
    if(initial){window.scrollTo({top:Number(position.top)||0,behavior:'instant'});grid.scrollLeft=Number(position.left)||0;}
    const a=position.anchor;if(!a)return;
    const elements=[...grid.querySelectorAll(candidates)];
    const anchors=[a,...(position.alternatives||[])];let element=null,offset=a.offset;
    for(const anchor of anchors){
      element=elements.find(e=>{const id=ident(e);return (!anchor.kind||anchor.kind===id.kind)&&dateKey(id.date)===dateKey(anchor.date)&&id.slot===anchor.slot&&id.room===anchor.room&&visible(e);});
      if(element){offset=anchor.offset;break;}
    }
    if(!element){
      element=elements.find(e=>e.classList.contains('generator-day-label')&&dateKey(ident(e).date)===dateKey(a.date)&&visible(e));
      // When a room disappears, keep its date on screen rather than restoring into the prior day.
      offset=Number.isFinite(position.dayOffset)?Math.max(0,position.dayOffset):Math.max(0,a.offset||0);
    }
    if(element&&Number.isFinite(offset)){const delta=element.getBoundingClientRect().top-offset;if(Math.abs(delta)>.5)window.scrollBy({top:delta,behavior:'instant'});}
  }
  let stopHold=()=>{};
  function hold(position){
    if(!position)return;stopHold();
    const root=document.documentElement,previous=root.style.overflowAnchor;
    root.style.overflowAnchor='none';
    const events=['wheel','touchstart','pointerdown','keydown','resize'];const timers=[];let frame=0,active=true;
    const finish=()=>{if(!active)return;active=false;timers.forEach(clearTimeout);cancelAnimationFrame(frame);events.forEach(e=>window.removeEventListener(e,finish,true));root.style.overflowAnchor=previous;};
    stopHold=finish;events.forEach(e=>window.addEventListener(e,finish,{capture:true,passive:true}));
    const sync=()=>{if(active)restore(position,{initial:false});};
    restore(position);frame=requestAnimationFrame(sync);[80,240,500,900,1400].forEach(ms=>timers.push(setTimeout(sync,ms)));
    timers.push(setTimeout(finish,1450));
  }
  function scrollStart(){
    const grid=document.getElementById('gridWrap'),bottom=document.getElementById('generatorViewBar')?.getBoundingClientRect().bottom||0;
    if(grid&&grid.getBoundingClientRect().top<bottom)window.scrollTo({top:window.scrollY+grid.getBoundingClientRect().top-bottom,behavior:'instant'});
  }
  window.GeneratorView={capture,restore,hold,scrollStart};
  async function install(){
    await StaffAuth.ready;
    if(document.readyState==='loading')await new Promise(resolve=>document.addEventListener('DOMContentLoaded',resolve,{once:true}));
    const grid=document.getElementById('gridWrap');
    if(!grid||document.getElementById('generatorViewBar'))return;
    const bar=document.createElement('div');bar.id='generatorViewBar';
    bar.innerHTML=`
      <div class="generator-view-summary"><strong>コマ生成</strong>
        <span id="generatorCompactFilters"></span><span id="generatorCompactStatus" role="status"></span>
      </div>
      <div id="generatorDateNavigation" role="group" aria-label="カレンダーの表示日付"></div>
      <div class="generator-view-actions">
        <a id="generatorWholeScheduleLink" href="teacher2026summer.html">全体時間割</a>
        <button id="generatorHeaderToggle" type="button" aria-expanded="true">上部を折りたたむ</button>
      </div>`;
    document.body.prepend(bar);
    const dateNavigation=document.getElementById('generatorDateNavigation');
    function mountHistory(){
      const historyControls=document.getElementById('historyControls');
      if(!historyControls)return false;
      // Keep the existing controls and handlers outside the collapsible main area.
      dateNavigation.prepend(historyControls);
      document.getElementById('historyEarlier').textContent='← 前の7日';
      return true;
    }
    if(!mountHistory()){
      const observer=new MutationObserver(()=>{if(mountHistory())observer.disconnect();});
      observer.observe(grid.parentElement,{childList:true});
    }
    document.addEventListener('history-window-change',()=>{
      scrollStart();
    });
    const button=document.getElementById('generatorHeaderToggle');
    let collapsed=false;try{collapsed=localStorage.getItem(preference)==='1';}catch(e){}
    const controls=[document.querySelector('body > header'),document.querySelector('.workspace-nav'),
      ...[...grid.parentElement.children].filter(element=>element!==grid)];
    button.setAttribute('aria-controls',controls.filter(Boolean).map((element,index)=>{
      if(!element.id)element.id='generatorHeaderPart'+index;return element.id;
    }).join(' '));
    function summary(){
      const filters=[['teacherFilter','講師'],['classFilter','授業'],['generatorRoomFilter','教室'],['generatorStudentFilter','生徒']]
        .map(([id,label])=>{const value=document.getElementById(id)?.value;return value?`${label}：${value==='__UNSET__'?'未設定':value}`:'';}).filter(Boolean);
      document.getElementById('generatorCompactFilters').textContent=filters.join(' ／ ')||'すべての予定';
      document.getElementById('generatorCompactStatus').textContent=document.getElementById('status')?.textContent||'';
    }
    const menu=document.querySelector('body > .workspace-nav');
    if(menu)menu.after(bar);
    function size(){
      const root=document.documentElement;
      root.style.setProperty('--generator-menu-height',(document.querySelector('body > .workspace-nav')?.getBoundingClientRect().height||0)+'px');
      root.style.setProperty('--generator-viewbar-height',bar.getBoundingClientRect().height+'px');
      window.dispatchEvent(new Event('generator-toolbar-resized'));
    }
    function apply(){
      document.documentElement.classList.toggle('generator-focused',collapsed);
      button.textContent=collapsed?'上部メニューを開く':'上部を折りたたむ';
      button.setAttribute('aria-expanded',String(!collapsed));summary();size();
    }
    button.addEventListener('click',()=>{
      const position=window.scrollY>bar.offsetHeight?capture():null;
      collapsed=!collapsed;try{localStorage.setItem(preference,collapsed?'1':'0');}catch(e){}
      apply();
      if(position?.anchor)restore(position,{initial:false});
    });
    document.addEventListener('change',summary);
    const status=document.getElementById('status');if(status)new MutationObserver(summary).observe(status,{childList:true,characterData:true,subtree:true});
    window.addEventListener('resize',size,{passive:true});
    if(typeof ResizeObserver==='function'){
      const observer=new ResizeObserver(size);observer.observe(bar);
      const watchMenu=()=>{
        const nav=document.querySelector('body > .workspace-nav');
        if(!nav)return false;
        observer.observe(nav);size();return true;
      };
      if(!watchMenu()){
        const mounted=new MutationObserver(()=>{if(watchMenu())mounted.disconnect();});
        mounted.observe(document.body,{childList:true});
      }
    }
    apply();
  }
  install().catch(error=>console.warn('上部メニューの表示設定を読み込めませんでした',error));
})();
