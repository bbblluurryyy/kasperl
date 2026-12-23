// ====== „Unsere CDs“ als Stapel: beim Wischen klappt die oberste CD von unten nach oben weg ======
// Ein Wisch blättert genau eine CD, egal wie schnell oder lang er ist. Beim Ziehen folgt die CD dem Finger, danach rastet sie ein.
const Stapel=(()=>{
  const DRAG=170;           // Fingerweg in px für einmal ganz umklappen
  const FLIP=28;            // ab so viel px zählt auch ein langsamer Wisch
  const SNAP=24;            // Federhärte beim Einrasten (höher = knackiger)
  const REST=7;             // so weit ist die oberste CD vorn schon angehoben (Grad)
  const OVER=103;           // hier lehnt eine umgeblätterte CD
  const box=$('stapel'),stage=$('stapelStage'),area=$('stapelScroll'),btn=$('viewBtn');
  let cards=[],built='',size=0,P=1000,shown=-1,raf=0;
  let pos=0,vel=0,target=0,last=0,drag=null,moved=false;   // target: CD, die oben liegen soll
  let on=false;try{on=localStorage.getItem('ansicht')==='stapel'}catch(e){}

  function build(){
    const key=albums.map(a=>a.name).join('|');if(key===built)return;
    built=key;stage.innerHTML='';shown=-1;pos=target=Math.max(0,Math.min(albums.length-1,target));vel=0;
    cards=albums.map((a,i)=>{
      const el=document.createElement('div');el.className='s-card';
      el.innerHTML='<div class="disc"><div class="noc">🎭</div></div><div class="s-back"></div><div class="s-shade"></div>';
      if(a.cover)blobFor('covers',a.cover,'image/jpeg').then(c=>{if(c){const im=document.createElement('img');im.alt='';im.src=url(a.cover,c);el.querySelector('.noc').replaceWith(im)}});
      stage.appendChild(el);
      return{el,back:el.children[1],shade:el.children[2]};
    });
  }
  function layout(){
    if(!on||!$('library').classList.contains('active'))return;
    const w=stage.clientWidth,h=stage.clientHeight;if(!w||!h)return;
    size=Math.floor(Math.max(130,Math.min(w*0.84,h*0.67,460)));P=size*3.2;
    stage.style.setProperty('--s',size+'px');
    draw();
  }
  function draw(){
    const n=cards.length;if(!n||!size)return;
    const p=Math.max(-0.4,Math.min(n-1+0.3,pos)),hinge=-size*0.53;
    cards.forEach((c,i)=>{
      const f=p-i,s=c.el.style;               // f>0: wird/ist umgeblättert, f<0: liegt noch darunter
      if(f>5||f<-6){s.visibility='hidden';return}
      s.visibility='visible';
      let a,y=0,z=0,shade=0;
      if(f>0){
        const t=Math.min(1,f),e=t*t*(3-2*t)*0.5+t*0.5;
        a=REST+(OVER-REST)*e;z=-size*0.75*t*t*t;    // rückt nach hinten, damit sie unter die Überschrift passt
        if(f>1){const m=1-Math.pow(0.72,f-1);a+=m*4;y=-m*size*0.09;z-=m*size*0.35;shade=m*0.3}
      }else{
        const k=-f,m=1-Math.pow(0.8,k);        // tiefer im Stapel: immer enger, damit auch viele CDs passen
        a=REST*Math.max(0,1-k);y=m*size*0.3;z=-m*size*0.42;shade=Math.min(0.42,k*0.2);
      }
      const r=a*Math.PI/180;
      c.el.classList.toggle('over',(hinge+y)*Math.sin(r)+(P-z)*Math.cos(r)<0);   // Rückseite zu sehen?
      s.zIndex=f>=0?500+i:500-i;
      s.transform=`perspective(${P}px) translate3d(0,${(y+hinge).toFixed(2)}px,${z.toFixed(2)}px) rotateX(${a.toFixed(2)}deg) translateY(${(-hinge).toFixed(2)}px)`;
      c.shade.style.opacity=shade.toFixed(3);
    });
    const cur=Math.max(0,Math.min(n-1,Math.round(p)));if(cur!==shown){shown=cur;caption()}
  }
  function caption(){
    const a=albums[shown];if(!a)return;const [mt,st]=splitTitle(a.name);
    $('sTitle').textContent=mt;$('sSub').textContent=st;$('sSub').hidden=!st;
    const here=current&&current.album===a;
    $('sMeta').textContent=`CD ${shown+1} von ${albums.length} · `+(here?'♪ läuft gerade':a.tracks.length+' Folgen');
    $('sOpen').classList.toggle('playing',!!here);
  }
  function render(){
    const show=on&&albums.length>0;
    $('library').classList.toggle('stapel-an',show);box.hidden=!show;$('albumGrid').hidden=show;
    btn.hidden=albums.length<2;
    btn.querySelector('use').setAttribute('href',show?'#i-grid':'#i-stack');btn.lastElementChild.textContent=show?'Alle zeigen':'Blättern';
    if(!show)return;
    build();
    cards.forEach((c,i)=>c.el.classList.toggle('playing',!!(current&&current.album===albums[i])));
    if(shown>=0)caption();
    layout();
  }
  // Einrasten: kritisch gedämpfte Feder, übernimmt den Schwung des Fingers, ohne überzuschwingen
  function frame(now){
    raf=0;if(drag&&drag.on)return;
    const dt=Math.min(0.032,Math.max(0.001,(now-last)/1000));last=now;
    const x=pos-target,lim=SNAP*Math.abs(x);
    if(x*vel<0)vel=Math.max(-lim,Math.min(lim,vel));
    const c=vel+SNAP*x,e=Math.exp(-SNAP*dt);
    pos=target+(x+c*dt)*e;vel=(vel-SNAP*c*dt)*e;
    if(Math.abs(pos-target)<0.003&&Math.abs(vel)<0.05){pos=target;vel=0;draw();return}
    draw();raf=requestAnimationFrame(frame);
  }
  function go(i){
    target=Math.max(0,Math.min(cards.length-1,i));
    if(!raf){last=performance.now();raf=requestAnimationFrame(frame)}
  }
  box.addEventListener('pointerdown',e=>{
    if(!e.isPrimary||(e.pointerType==='mouse'&&e.button))return;
    moved=false;drag={id:e.pointerId,y0:e.clientY,on:false,trail:[[e.timeStamp,e.clientY]]};
  });
  box.addEventListener('pointermove',e=>{
    if(!drag||e.pointerId!==drag.id)return;
    drag.trail.push([e.timeStamp,e.clientY]);while(drag.trail.length>2&&e.timeStamp-drag.trail[0][0]>80)drag.trail.shift();
    if(!drag.on){
      if(Math.abs(e.clientY-drag.y0)<6)return;
      moved=true;drag.on=true;drag.y0=e.clientY;drag.base=target;drag.from=pos;   // läuft noch eine CD, zählt der neue Wisch ab der nächsten
      try{box.setPointerCapture(e.pointerId)}catch(_){}
    }
    let p=drag.from+(drag.y0-e.clientY)/DRAG;const n=cards.length,b=drag.base;
    p=Math.max(Math.min(drag.from,b-1),Math.min(Math.max(drag.from,b+1),p));       // nie mehr als eine CD weit
    if(p<0)p=Math.max(-0.3,p*0.3);if(p>n-1)p=Math.min(n-0.7,n-1+(p-n+1)*0.3);
    pos=p;draw();
  });
  function release(e,cancel){
    if(!drag||e.pointerId!==drag.id)return;
    const d=drag;drag=null;if(!d.on)return;
    const y=e.clientY,way=d.y0-y,[t0,yy]=d.trail[0],v=cancel?0:(yy-y)/Math.max(8,e.timeStamp-t0);   // px/ms, hoch = positiv
    let dir=0;
    if(!cancel){
      if(Math.abs(v)>0.2)dir=Math.sign(v)===Math.sign(way)||Math.abs(way)<4?Math.sign(v):0;          // zurückgezogen: CD bleibt
      else if(Math.abs(way)>FLIP)dir=Math.sign(way);
    }
    vel=v*1000/DRAG;last=performance.now();go(d.base+dir);
  }
  box.addEventListener('pointerup',e=>release(e,false));
  box.addEventListener('pointercancel',e=>release(e,true));
  box.addEventListener('touchmove',e=>{if(e.cancelable)e.preventDefault()},{passive:false});
  box.addEventListener('click',e=>{if(moved){moved=false;e.stopPropagation();e.preventDefault()}},true);     // Wischen ist kein Tippen
  let wheelAt=0;
  box.addEventListener('wheel',e=>{e.preventDefault();const neu=e.timeStamp-wheelAt>120;wheelAt=e.timeStamp;if(neu&&e.deltaY)go(target+Math.sign(e.deltaY))},{passive:false});
  area.addEventListener('keydown',e=>{const d={ArrowDown:1,ArrowUp:-1}[e.key];if(d){e.preventDefault();go(target+d)}else if(e.key==='Enter'&&albums[target])openAlbum(albums[target])});
  area.onclick=e=>{                            // oberste CD öffnen; darüber/darunter tippen blättert
    const c=cards[target];if(!c||Math.abs(pos-target)>0.3)return;const r=c.el.getBoundingClientRect();
    if(e.clientY<r.top)go(target-1);
    else if(e.clientY>r.bottom)go(target+1);
    else if(e.clientX>=r.left&&e.clientX<=r.right)openAlbum(albums[target]);
  };
  $('sOpen').onclick=()=>{if(albums[shown])openAlbum(albums[shown])};
  btn.onclick=()=>{on=!on;try{localStorage.setItem('ansicht',on?'stapel':'raster')}catch(e){}renderLibrary();window.scrollTo(0,0)};
  if(window.ResizeObserver)new ResizeObserver(layout).observe(stage);else addEventListener('resize',layout);
  return{render};
})();
