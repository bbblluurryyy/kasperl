// ====== „Unsere CDs“ als Stapel: beim Wischen klappt die oberste CD von unten nach oben weg ======
// Gescrollt wird ein unsichtbarer, nativer Scroller (Schwung und Einrasten macht iOS), die CDs folgen seiner Position.
const Stapel=(()=>{
  const STEP=105;           // Wischweg pro CD in px
  const EDGE=0.08;          // Anfang/Ende des Wischwegs, in denen die CD schon satt liegt (kein langsames Ausschleichen)
  const REST=7;             // so weit ist die oberste CD vorn schon angehoben (Grad)
  const OVER=103;           // hier lehnt eine umgeblätterte CD
  const box=$('stapel'),stage=$('stapelStage'),scroller=$('stapelScroll'),btn=$('viewBtn');
  let cards=[],built='',size=0,P=1000,pos=0,shown=-1,raf=0;
  let on=false;try{on=localStorage.getItem('ansicht')==='stapel'}catch(e){}

  function build(){
    const key=albums.map(a=>a.name).join('|');if(key===built)return;
    built=key;stage.innerHTML='';scroller.innerHTML='';shown=-1;
    cards=albums.map((a,i)=>{
      const el=document.createElement('div');el.className='s-card';
      el.innerHTML='<div class="disc"><div class="noc">🎭</div></div><div class="s-back"></div><div class="s-shade"></div>';
      if(a.cover)blobFor('covers',a.cover,'image/jpeg').then(c=>{if(c){const im=document.createElement('img');im.alt='';im.src=url(a.cover,c);el.querySelector('.noc').replaceWith(im)}});
      stage.appendChild(el);
      const snap=document.createElement('div');snap.className='s-snap';snap.style.height=i<albums.length-1?STEP+'px':'100%';scroller.appendChild(snap);
      return{el,back:el.children[1],shade:el.children[2]};
    });
  }
  function layout(){
    if(!on||!$('library').classList.contains('active'))return;
    const w=stage.clientWidth,h=stage.clientHeight;if(!w||!h)return;
    size=Math.floor(Math.max(130,Math.min(w*0.84,h*0.67,460)));P=size*3.2;
    stage.style.setProperty('--s',size+'px');
    scroller.scrollTop=pos*STEP;
    draw();
  }
  function crisp(p,n){
    if(p<=0||p>=n-1)return p;
    const i=Math.floor(p);return i+Math.max(0,Math.min(1,(p-i-EDGE)/(1-2*EDGE)));
  }
  function draw(){
    raf=0;const n=cards.length;if(!n||!size)return;
    const p=crisp(Math.max(-0.4,Math.min(n-1+0.3,pos)),n),hinge=-size*0.53;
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
  const go=i=>scroller.scrollTo({top:Math.max(0,Math.min(cards.length-1,i))*STEP,behavior:'smooth'});
  scroller.addEventListener('scroll',()=>{
    if(!on||!scroller.clientHeight)return;     // ausgeblendet: Position behalten
    pos=scroller.scrollTop/STEP;if(!raf)raf=requestAnimationFrame(draw);
  },{passive:true});
  scroller.onclick=e=>{                        // oberste CD öffnen; darüber/darunter tippen blättert
    const c=cards[shown];if(!c)return;const r=c.el.getBoundingClientRect();
    if(e.clientY<r.top)go(shown-1);
    else if(e.clientY>r.bottom)go(shown+1);
    else if(e.clientX>=r.left&&e.clientX<=r.right)openAlbum(albums[shown]);
  };
  $('sOpen').onclick=()=>{if(albums[shown])openAlbum(albums[shown])};
  btn.onclick=()=>{on=!on;try{localStorage.setItem('ansicht',on?'stapel':'raster')}catch(e){}renderLibrary();window.scrollTo(0,0)};
  if(window.ResizeObserver)new ResizeObserver(layout).observe(stage);else addEventListener('resize',layout);
  return{render};
})();
