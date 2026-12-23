// ====== Anpassbar ======
const APP_VERSION = "23";
const NAMES = "Linas und Luisels";   // Schreibweise hier ändern
const FALLBACK_DEDICATION = "Frohe Weihnachten! 🎄";

// ====== Lokale Datenbank (Schlüssel + gespeicherte Folgen bleiben auf dem iPhone) ======
let db;
function openDB(){return new Promise((ok,err)=>{const r=indexedDB.open('kasperl-enc',1);
  r.onupgradeneeded=()=>{const d=r.result;['audio','covers','settings'].forEach(n=>d.createObjectStore(n))};
  r.onsuccess=()=>ok(r.result);r.onerror=()=>err(r.error);});}
const store=(s,m='readonly')=>db.transaction(s,m).objectStore(s);
const req=r=>new Promise((ok,err)=>{r.onsuccess=()=>ok(r.result);r.onerror=()=>err(r.error)});
const get=(s,k)=>req(store(s).get(k));
const put=(s,k,v)=>req(store(s,'readwrite').put(v,k));
const keysOf=s=>req(store(s).getAllKeys());

// ====== Krypto ======
let KEY=null;
async function deriveKey(pw,cfg){
  const base=await crypto.subtle.importKey('raw',new TextEncoder().encode(pw),'PBKDF2',false,['deriveKey']);
  const salt=new Uint8Array(cfg.salt.match(/../g).map(h=>parseInt(h,16)));
  return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations:cfg.iter},base,{name:'AES-GCM',length:256},false,['decrypt']);
}
async function decrypt(buf,key=KEY){const u=new Uint8Array(buf);return crypto.subtle.decrypt({name:'AES-GCM',iv:u.slice(0,12)},key,u.slice(12))}
async function fetchDec(name,onProgress){
  const r=await fetch('data/'+name+'.bin',{cache:name==='lib'?'no-cache':'default'});
  if(!r.ok)throw new Error('HTTP '+r.status);
  if(!onProgress||!r.body)return decrypt(await r.arrayBuffer());
  const total=+r.headers.get('content-length')||0,rd=r.body.getReader(),parts=[];let got=0;
  for(;;){const {done,value}=await rd.read();if(done)break;parts.push(value);got+=value.length;onProgress(total?got/total:0)}
  return decrypt(await new Blob(parts).arrayBuffer());
}

// ====== Hilfen ======
const $=id=>document.getElementById(id);
const fmt=s=>{if(!isFinite(s))return'0:00';s=Math.floor(s);return Math.floor(s/60)+':'+String(s%60).padStart(2,'0')};
const pos=id=>{try{return JSON.parse(localStorage.getItem('pos:'+id)||'null')}catch(e){return null}};
const setPos=(id,t,d)=>{try{localStorage.setItem('pos:'+id,JSON.stringify({t,d}))}catch(e){}};
const urls=new Map();const url=(k,b)=>{if(!b)return'';if(!urls.has(k))urls.set(k,URL.createObjectURL(b));return urls.get(k)};

let LIB=null, albums=[], current=null, queue=[], viewStack=[], offline=new Set();

// ====== Navigation ======
function show(id,push=true){
  const prev=document.querySelector('.view.active');
  if(push&&prev&&prev.id!==id)viewStack.push(prev.id);
  document.querySelectorAll('.view').forEach(v=>v.classList.toggle('active',v.id===id));
  const inApp=id!=='start';
  $('tabs').hidden=!inApp;$('mini').hidden=!(inApp&&current&&id!=='player');
  document.querySelectorAll('.tabs button').forEach(b=>b.classList.toggle('on',b.dataset.goto===id));
  if(id==='player'){requestAnimationFrame(sizeDisc);const back=viewStack[viewStack.length-1];$('playerBackLabel').textContent=(back==='album'&&openA)?splitTitle(openA.name)[0]:(VIEW_NAMES[back]||'Unsere CDs')}
  if(id==='library')renderLibrary();
  if(id==='settings'){renderStorage();Offline.render()}
  window.scrollTo(0,0);
}
document.addEventListener('click',e=>{const g=e.target.closest('[data-goto]');if(g)show(g.dataset.goto)});
$('enterBtn').onclick=()=>show('library');
$('playerBack').onclick=()=>show(viewStack.pop()||'library',false);
const VIEW_NAMES={library:'Unsere CDs',album:'Zurück zur CD',dedication:'Für Lina',settings:'Einstellungen'};

// ====== Bibliothek laden ======
async function loadLibrary(){
  let raw;
  try{raw=await fetchDec('lib');await put('settings','lib',raw)}      // online: frisch holen, für offline merken
  catch(e){if(e.name==='OperationError')throw e;raw=await get('settings','lib');if(!raw)throw e}   // offline: gemerkte Bibliothek
  LIB=JSON.parse(new TextDecoder().decode(raw));
  albums=Object.values(LIB.albums).sort((a,b)=>a.name.localeCompare(b.name,'de',{numeric:true}));
  albums.forEach(a=>a.tracks.forEach(t=>t.album=a));
  offline=new Set(await keysOf('audio'));
  // Widmung kommt nur noch aus der verschlüsselten Bibliothek; alte, auf dem iPhone gespeicherte Texte werden gelöscht
  req(store('settings','readwrite').delete('dedication')).catch(()=>{});
  $('dedText').textContent=LIB.dedication||FALLBACK_DEDICATION;
  if(LIB.face){const f=await blobFor('covers','face','image/jpeg');if(f)setFace(f)}
}
async function blobFor(s,id,type){
  let b=await get(s,id);if(b)return b;
  try{b=new Blob([await fetchDec(id)],{type});await put(s,id,b);return b}catch(e){return null}
}
function setFace(b){$('faceImg').src=url('face',b);$('faceImg').hidden=false;$('facePlaceholder').hidden=true}

function splitTitle(n){const m=n.match(/^(.*?)\s+(oder\s+.*)$/i);return m?[m[1],m[2]]:[n,'']}
function renderLibrary(){setTimeout(()=>Spin.refresh(),0);
  const g=$('albumGrid');g.innerHTML='';$('emptyLib').hidden=albums.length>0;if(typeof Stapel!=='undefined')Stapel.render();
  albums.forEach(a=>{
    const b=document.createElement('button');b.className='album';
    const [mt,st]=splitTitle(a.name);if(current&&current.album===a)b.classList.add('playing');
    b.innerHTML=`<div class="disc"><div class="noc">🎭</div></div><h2 class="a-title"></h2>${st?'<p class="a-sub"></p>':''}<p class="a-prog">${current&&current.album===a?'♪ läuft gerade':a.tracks.length+' Folgen'}</p>`;
    b.querySelector('.a-title').textContent=mt;if(st)b.querySelector('.a-sub').textContent=st;
    if(a.cover)blobFor('covers',a.cover,'image/jpeg').then(c=>{if(c){const i=document.createElement('img');i.src=url(a.cover,c);b.querySelector('.noc').replaceWith(i)}});
    b.onclick=()=>openAlbum(a);g.appendChild(b);
  });
}
let openA=null;
async function openAlbum(a){
  openA=a;{const [mt,st]=splitTitle(a.name);$('albumTitle').textContent=mt;$('albumSub').textContent=st;$('albumSub').hidden=!st}
  $('albumDisc').classList.toggle('playing-disc',!!(current&&current.album===a));$('dlStatus').textContent='';
  $('albumCover').src='icons/icon-512.png';
  if(a.cover)blobFor('covers',a.cover,'image/jpeg').then(c=>{if(c&&openA===a)$('albumCover').src=url(a.cover,c)});
  renderTracks(a);show('album');
}
function lastInAlbum(a){
  if(current&&current.album===a)return current;
  let id=null;try{id=localStorage.getItem('lastIn:'+a.name)}catch(e){}
  return a.tracks.find(t=>t.id===id)||null;
}
function renderTracks(a){
  const ol=$('trackList');ol.innerHTML='';
  const cur=lastInAlbum(a);   // nur diese eine Folge zeigt ihren Fortschritt
  a.tracks.forEach((t,i)=>{
    const li=document.createElement('li');li.id='li-'+t.id;
    let bar='';
    if(t===cur){const p=pos(t.id),pct=p&&p.d?Math.min(100,p.t/p.d*100):0;bar=`<div class="bar-prog"><i style="width:${pct}%"></i></div>`}
    li.innerHTML=`<span class="no">${i+1}</span><div class="tt"><div class="tn"></div>${bar}</div>`;
    if(current===t){li.classList.add('now');li.querySelector('.no').innerHTML='<svg class="ic"><use href="#i-note"/></svg>'}
    li.querySelector('.tn').textContent=t.title;
    li.onclick=()=>play(t,a.tracks);ol.appendChild(li);
  });
  const all=a.tracks.every(t=>offline.has(t.id)),btn=$('dlAlbum');
  btn.disabled=all;btn.classList.toggle('saved',all);
  btn.lastElementChild.textContent=all?'Für unterwegs gespeichert':'Für unterwegs speichern';
}
async function audioBlob(t,onProgress){
  let b=await get('audio',t.id);if(b)return b;
  b=new Blob([await fetchDec(t.id,onProgress)],{type:'audio/mpeg'});
  try{await put('audio',t.id,b);offline.add(t.id)}catch(e){}
  return b;
}
$('dlAlbum').onclick=async()=>{
  const a=openA,todo=a.tracks.filter(t=>!offline.has(t.id));
  for(let i=0;i<todo.length;i++){
    try{await audioBlob(todo[i],p=>$('dlStatus').textContent=`Lade ${i+1} von ${todo.length} … ${Math.round(p*100)} %`)}
    catch(e){$('dlStatus').textContent='Hat nicht geklappt. Bist du online?';return}
  }
  $('dlStatus').textContent='';
  if(openA===a)renderTracks(a);
};

// ====== Player ======
const audio=$('audio');
// Gesperrtes iPhone: iOS startet die nächste Folge nur, wenn sie sofort (ohne Warten) im "ended"-Ereignis
// gestartet wird. Deshalb wird die nächste Folge vorab geladen und entschlüsselt.
const readyURL=id=>urls.get('a:'+id);
let preloading=null;
function preloadNext(){
  if(!current)return;const i=queue.indexOf(current),n=queue[i+1];
  if(n&&readyURL(n.id)&&queue[i+2]&&!readyURL(queue[i+2].id)&&preloading===null){const m=queue[i+2];preloading=m.id;audioBlob(m).then(b=>url('a:'+m.id,b)).catch(()=>{}).finally(()=>{if(preloading===m.id)preloading=null});return}
  if(!n||readyURL(n.id)||preloading===n.id)return;
  const keep=new Set([current.id,n.id,(queue[queue.indexOf(current)+2]||{}).id].map(x=>'a:'+x));
  for(const k of [...urls.keys()])if(k.startsWith('a:')&&!keep.has(k)&&audio.src!==urls.get(k)){URL.revokeObjectURL(urls.get(k));urls.delete(k)}
  preloading=n.id;
  audioBlob(n).then(b=>{url('a:'+n.id,b)}).catch(()=>{}).finally(()=>{if(preloading===n.id)preloading=null});
  if(n.album.cover)blobFor('covers',n.album.cover,'image/jpeg').then(c=>{if(c)url(n.album.cover,c)});
}
function startAudio(t,src,autoplay,resume){
  playbackSession();lastT=0;endedFor=null;
  const p=resume?pos(t.id):null;   // beim Weiterspielen immer von vorn
  if(!resume){const o=pos(t.id);setPos(t.id,0,o&&o.d||0)}
  audio.onloadedmetadata=()=>{if(p&&p.t&&p.t<audio.duration-5)seekTo(Math.max(0,p.t-3));audio.onloadedmetadata=null};
  audio.src=src;
  if(autoplay)audio.play().catch(()=>{});   // sofort, nicht erst nach loadedmetadata
}
function setMeta(t){
  const covURL=(t.album.cover&&urls.get(t.album.cover))||'icons/icon-512.png';
  $('pCover').src=covURL;$('mCover').src=covURL;
  if('mediaSession' in navigator)navigator.mediaSession.metadata=new MediaMetadata({title:t.title,artist:'Kasperltheater',album:t.album.name,artwork:[{src:new URL(covURL,location.href).href,sizes:'512x512'}]});
}
async function play(t,list,autoplay=true,resume=true){
  current=t;queue=list||queue;
  $('pTitle').textContent=t.title;$('pAlbum').textContent=splitTitle(t.album.name)[0];$('mTitle').textContent=t.title;
  try{localStorage.setItem('last',t.id);localStorage.setItem('lastIn:'+t.album.name,t.id)}catch(e){}
  const ready=readyURL(t.id);
  if(ready){startAudio(t,ready,autoplay,resume);setMeta(t)}   // schneller Weg: ohne jedes await
  if(autoplay&&!document.hidden)show('player');
  if(openA)renderTracks(openA);
  if(t.album.cover&&!urls.get(t.album.cover)){const c=await blobFor('covers',t.album.cover,'image/jpeg');if(c)url(t.album.cover,c);if(current===t)setMeta(t)}
  else if(!ready)setMeta(t);
  if(ready)return;
  const li=$('li-'+t.id);if(li)li.classList.add('loading');
  let b;
  try{b=await audioBlob(t,p=>{$('pAlbum').textContent=`Wird geladen … ${Math.round(p*100)} %`})}
  catch(e){$('pAlbum').textContent='Konnte nicht geladen werden. Bist du online?';return}
  finally{if(li)li.classList.remove('loading')}
  if(current!==t)return;
  $('pAlbum').textContent=splitTitle(t.album.name)[0];
  startAudio(t,url('a:'+t.id,b),autoplay,resume);
}
function step(d){const i=queue.indexOf(current);const n=queue[i+d];if(n)play(n,queue,true,false)}
const toggle=()=>audio.paused?audio.play():audio.pause();
$('playBtn').onclick=toggle;$('mPlay').onclick=toggle;
$('mini').onclick=e=>{if(!e.target.closest('#mPlay'))show('player')};
$('backBtn').onclick=()=>seekTo(Math.max(0,audio.currentTime-13));
$('fwdBtn').onclick=()=>seekTo(Math.min((audio.duration||0)-0.5,audio.currentTime+37));
$('prevBtn').onclick=()=>audio.currentTime>5?seekTo(0):step(-1);
$('nextBtn').onclick=()=>step(1);
const syncBtn=()=>{const s=audio.paused?'play':'pause';document.querySelectorAll('#playBtn use,#mPlay use').forEach(u=>u.setAttribute('href','#i-'+s))};
let lastSave=0;const save=()=>{if(current&&audio.duration)setPos(current.id,audio.currentTime,audio.duration)};
audio.onplay=()=>{syncBtn();Spin.start()};audio.addEventListener('playing',preloadNext);audio.addEventListener('timeupdate',()=>{if(!preloading)preloadNext()});audio.onpause=()=>{syncBtn();save();Spin.stop()};

// ====== CD drehen: sanft anlaufen, beim Pausieren abgefedert bis aufrecht auslaufen ======
const Spin=(()=>{
  const SPEED=60;          // Grad pro Sekunde (eine Umdrehung in 6 s)
  const RAMP=0.6;          // Sekunden zum Anlaufen
  let angle=0,vel=0,mode='idle',last=0,stopFrom=0,stopTo=0,stopT=0,stopDur=0,stopV=0,raf=0;
  const targets=()=>document.querySelectorAll('.disc.player-disc,.album.playing .disc,.s-card.playing .disc,.disc.playing-disc,#mCover');
  const apply=()=>{const t=`rotate(${angle%360}deg)`,on=new Set(targets());on.forEach(el=>el.style.transform=t);document.querySelectorAll('.disc').forEach(el=>{if(!on.has(el)&&el.style.transform)el.style.transform=''})};
  function frame(now){
    const dt=Math.min(0.05,(now-last)/1000);last=now;
    if(mode==='run'){vel=Math.min(SPEED,vel+SPEED*dt/RAMP);angle+=vel*dt}
    else if(mode==='stop'){
      stopT+=dt;const s=Math.min(1,stopT/stopDur),s2=s*s,s3=s2*s;
      // Hermite-Kurve: startet mit der aktuellen Geschwindigkeit, endet sanft bei 0 und aufrecht
      angle=(2*s3-3*s2+1)*stopFrom+(s3-2*s2+s)*stopDur*stopV+(-2*s3+3*s2)*stopTo;const p=s;
      if(p>=1){angle=0;vel=0;mode='idle';apply();raf=0;return}
    }
    apply();raf=requestAnimationFrame(frame);
  }
  const loop=()=>{if(!raf){last=performance.now();raf=requestAnimationFrame(frame)}};
  return{
    start(){if(mode==='stop'){angle=angle%360;vel=SPEED*0.3}mode='run';loop()},
    stop(){
      if(mode==='idle')return;
      const a=angle%360;let rest=360-a;
      if(rest<60)rest+=360;                       // nicht abrupt bremsen
      stopV=vel;stopFrom=a;stopTo=a+rest;stopT=0;
      stopDur=Math.min(4,Math.max(1.6,rest/55));   // Auslaufzeit je nach Restweg
      angle=a;vel=0;mode='stop';loop();
    },
    refresh:apply
  };
})();
let seeking=false;
audio.ontimeupdate=()=>{
  if(current&&audio.duration){const bar=document.querySelector('#li-'+current.id+' .bar-prog i');if(bar)bar.style.width=(audio.currentTime/audio.duration*100)+'%'}
  if(!seeking)$('seek').value=audio.duration?audio.currentTime/audio.duration*100:0;
  $('tCur').textContent=fmt(audio.currentTime);$('tDur').textContent=fmt(audio.duration);
  if(Date.now()-lastSave>3000){lastSave=Date.now();save()}
};
// Gesperrtes iPhone: Ein natürliches "ended" schließt bei iOS die Audio-Sitzung, danach darf die App im Hintergrund
// nicht mehr neu starten. Deshalb läuft jede Folge mit loop=true; das Zurückspringen auf 0:00 am Ende erkennen wir
// und wechseln im selben Ereignis (ohne Warten) zur schon vorgeladenen nächsten Folge.
audio.loop=true;
let selfSeekUntil=0,lastT=0,endedFor=null;
const selfSeek=()=>Date.now()<selfSeekUntil;
function seekTo(t){selfSeekUntil=Date.now()+1500;audio.currentTime=t}
function nextTrack(){return current?queue[queue.indexOf(current)+1]:null}
function trackEnded(){
  if(!current||endedFor===current.id)return;   // nie zweimal für dieselbe Folge
  endedFor=current.id;
  setPos(current.id,audio.duration,audio.duration);
  if(Sleep.atEnd()){audio.pause();seekTo(0);Sleep.fire();return}
  const n=nextTrack();
  if(!n){audio.pause();seekTo(0);return}         // letzte Folge der CD: anhalten
  if(!readyURL(n.id))audio.pause();              // nächste Folge noch nicht geladen: lieber still als Wiederholung
  step(1);
}
// 1) Normalfall: kurz vor dem Ende schon umschalten (Folge läuft noch, iOS-Audio bleibt offen)
// 2) Rückfall: Zurückspringen auf den Anfang erkennen (seeking oder timeupdate, was zuerst kommt)
function checkEnd(){
  const d=audio.duration,t=audio.currentTime;
  if(!current||!d||!isFinite(d)||audio.paused)return;
  if(selfSeek()&&audio.seeking)return;
  if(endedFor!==current.id){
    if(d-t<0.35&&readyURL((nextTrack()||{}).id)){trackEnded();return}
    if(!selfSeek()&&lastT>d*0.5&&t<lastT-2&&t<5){trackEnded();return}
  }
  lastT=t;
}
audio.addEventListener('timeupdate',checkEnd);
audio.addEventListener('seeking',checkEnd);
audio.addEventListener('seeked',()=>{if(selfSeek()){selfSeekUntil=0;lastT=audio.currentTime}});
audio.onended=()=>trackEnded();   // falls loop doch nicht greift
$('seek').oninput=()=>{seeking=true;$('tCur').textContent=fmt($('seek').value/100*audio.duration)};
$('seek').onchange=()=>{seekTo(Math.min($('seek').value/100*audio.duration,audio.duration-0.5));seeking=false};
document.addEventListener('visibilitychange',save);window.addEventListener('pagehide',save);
if('mediaSession' in navigator){const ms=navigator.mediaSession;
  ms.setActionHandler('play',()=>audio.play());ms.setActionHandler('pause',()=>audio.pause());
  const reg=()=>{try{ms.setActionHandler('play',()=>audio.play());ms.setActionHandler('pause',()=>audio.pause());
    ms.setActionHandler('seekbackward',null);ms.setActionHandler('seekforward',null);
    ms.setActionHandler('previoustrack',()=>step(-1));ms.setActionHandler('nexttrack',()=>step(1))}catch(e){}};
  reg();audio.addEventListener('playing',reg);}   // iOS nimmt die Knöpfe erst an, wenn wir "Now Playing" sind
function playbackSession(){try{if(navigator.audioSession)navigator.audioSession.type='playback'}catch(e){}}
audio.addEventListener('play',playbackSession);

// ====== Einstellungen ======
$('logoutBtn').onclick=async()=>{if(!confirm('Abmelden? Dann braucht es wieder das Zauberwort.'))return;
  await req(store('settings','readwrite').delete('key'));location.reload()};
async function renderStorage(){
  const n=albums.reduce((s,a)=>s+a.tracks.length,0);
  let txt=`App-Version ${APP_VERSION}. ${n} Folgen in ${albums.length} ${albums.length===1?"Album":"Alben"}, davon ${offline.size} auf dem iPhone gespeichert.`;
  if(navigator.storage&&navigator.storage.estimate){const e=await navigator.storage.estimate();txt+=` Belegt: ${(e.usage/1e6).toFixed(0)} MB.`}
  $('storageInfo').textContent=txt;
}

// ====== Start & Anmeldung ======
async function unlocked(){
  await loadLibrary();
  $('loginForm').hidden=true;$('enterBtn').hidden=false;
  Offline.render();setTimeout(()=>Offline.run(),1500);
  const last=albums.flatMap(a=>a.tracks).find(t=>t.id===localStorage.getItem('last'));
  if(last)play(last,last.album.tracks,false);
}
$('loginForm').onsubmit=async e=>{
  e.preventDefault();const msg=$('loginMsg');msg.className='status';msg.textContent='Einen Moment …';
  try{
    const cfg=await (await fetch('data/config.json',{cache:'no-cache'})).json();
    KEY=await deriveKey($('pw').value,cfg);
    await unlocked();
    await put('settings','key',KEY);msg.textContent='';
    if(navigator.storage&&navigator.storage.persist)navigator.storage.persist().catch(()=>{});
  }catch(err){KEY=null;msg.className='status err';
    msg.textContent=err.name==='OperationError'?'Falsches Zauberwort. Nochmal probieren!':'Keine Verbindung. Bist du online?'}
};
(async()=>{
  $('titleText').textContent=NAMES;$('ver').textContent='Version '+APP_VERSION;
  db=await openDB();
  KEY=await get('settings','key');
  if(KEY){try{await unlocked()}catch(e){KEY=null}}
  if(!KEY)$('loginForm').hidden=false;
  if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{});
})();


// ====== Player-CD immer kreisrund: Größe aus dem freien Platz berechnen ======
function sizeDisc(){
  const wrap=document.querySelector('#player .disc-wrap');if(!wrap||!$('player').classList.contains('active'))return;
  const cs=getComputedStyle(wrap),h=wrap.clientHeight-parseFloat(cs.paddingTop)-parseFloat(cs.paddingBottom);
  const size=Math.floor(Math.max(120,Math.min(h,wrap.clientWidth*0.92,560)));
  document.querySelector('#player .disc-holder').style.setProperty('--disc',size+'px');
}
addEventListener('resize',sizeDisc);addEventListener('orientationchange',()=>setTimeout(sizeDisc,300));
if(window.ResizeObserver)new ResizeObserver(sizeDisc).observe(document.querySelector('#player .disc-wrap'));

// ====== Einschlaf-Timer ======
const Sleep=(()=>{
  let until=0,endOfTrack=false,tick=0;
  const btn=$('sleepBtn'),left=$('sleepLeft'),sheet=$('sleepSheet');
  function render(){
    const on=until>0||endOfTrack;btn.classList.toggle('on',on);$('sleepOff').hidden=!on;
    if(endOfTrack)left.textContent='Folgenende';
    else if(until){const s=Math.max(0,Math.ceil((until-Date.now())/1000));left.textContent=fmt(s)}
    else left.textContent='';
    document.querySelectorAll('.sleep-grid button').forEach(b=>b.classList.toggle('sel',(b.dataset.min==='end'&&endOfTrack)));
  }
  function check(){if(until&&Date.now()>=until)fire();else render()}
  function fire(){until=0;endOfTrack=false;clearInterval(tick);tick=0;audio.pause();render()}
  function set(min){
    clearInterval(tick);tick=0;
    if(min==='end'){endOfTrack=true;until=0}
    else{endOfTrack=false;until=Date.now()+min*60000;tick=setInterval(check,1000)}
    render();sheet.hidden=true;
    if(audio.paused&&current)audio.play().catch(()=>{});
  }
  btn.onclick=()=>{render();sheet.hidden=false};
  $('sleepClose').onclick=()=>sheet.hidden=true;
  sheet.onclick=e=>{if(e.target===sheet)sheet.hidden=true};
  $('sleepOff').onclick=()=>{until=0;endOfTrack=false;clearInterval(tick);tick=0;render();sheet.hidden=true};
  document.querySelectorAll('.sleep-grid button').forEach(b=>b.onclick=()=>set(b.dataset.min==='end'?'end':+b.dataset.min));
  audio.addEventListener('timeupdate',()=>{if(until)check()});   // läuft auch weiter, wenn das iPhone gesperrt ist
  document.addEventListener('visibilitychange',()=>{if(until)check()});
  return{atEnd:()=>endOfTrack,fire};
})();

// ====== Updates: beim Zurückkommen in die App neue Version holen ======
async function checkUpdate(){
  try{const r=await fetch('version.json',{cache:'no-store'});const v=(await r.json()).v;
    if(v&&v!==APP_VERSION&&audio.paused){const reg=await navigator.serviceWorker?.getRegistration();if(reg)await reg.update();location.reload()}}catch(e){}
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkUpdate()});
checkUpdate();

// Höhe der unteren Leiste (inkl. Home-Indikator) messen, damit der Mini-Player frei darüber schwebt
function measureTabs(){const t=$('tabs');if(t&&!t.hidden)document.documentElement.style.setProperty('--tabs-h',t.offsetHeight+'px')}
addEventListener('resize',measureTabs);if(window.ResizeObserver)new ResizeObserver(measureTabs).observe($('tabs'));

// ====== Alle Titel offline speichern ======
const Offline=(()=>{
  const sw=$('offSwitch'),bar=$('offBar'),prog=$('offProg'),status=$('offStatus'),info=$('offInfo');
  let running=false,stopReq=false;
  const wanted=()=>localStorage.getItem('offlineAll')==='1';
  const allTracks=()=>albums.flatMap(a=>a.tracks);
  function render(msg){
    const all=allTracks(),done=all.filter(t=>offline.has(t.id)).length;
    sw.setAttribute('aria-checked',wanted()?'true':'false');sw.classList.toggle('on',wanted());
    info.textContent=`${done} von ${all.length} Folgen auf dem iPhone`;
    prog.hidden=!running;
    if(msg!==undefined)status.textContent=msg;
    else if(!running)status.textContent=wanted()&&done===all.length&&all.length?'Alles gespeichert, geht auch ohne Internet.':'';
  }
  async function run(){
    if(running||!wanted())return;
    const todo=allTracks().filter(t=>!offline.has(t.id));
    if(!todo.length){render();return}
    running=true;stopReq=false;render('');
    bar.style.width=(allTracks().filter(x=>offline.has(x.id)).length/allTracks().length*100)+'%';
    if(navigator.storage&&navigator.storage.persist)navigator.storage.persist().catch(()=>{});
    const total=allTracks().length;
    for(const t of todo){
      if(stopReq)break;
      if(!navigator.onLine){running=false;render('Kein Internet. Es geht automatisch weiter, sobald du wieder online bist.');return}
      const base=allTracks().filter(x=>offline.has(x.id)).length;
      try{await audioBlob(t,p=>{bar.style.width=((base+p)/total*100)+'%';info.textContent=`${base} von ${total} Folgen auf dem iPhone`;status.textContent=`Lade „${t.title}“ …`})}
      catch(e){running=false;render(navigator.onLine?'Laden hat nicht geklappt. Ich versuche es beim nächsten Öffnen wieder.':'Kein Internet. Es geht automatisch weiter, sobald du wieder online bist.');return}
      if(!offline.has(t.id)){running=false;render('Nicht genug Speicherplatz auf dem iPhone. Bitte etwas Platz schaffen, dann geht es weiter.');return}
      bar.style.width=((base+1)/total*100)+'%';
      if($('settings').classList.contains('active'))renderStorage();
    }
    running=false;render(stopReq?'Angehalten. Bereits gespeicherte Folgen bleiben auf dem iPhone.':undefined);renderStorage();
  }
  sw.onclick=async()=>{
    if(!wanted()){localStorage.setItem('offlineAll','1');render('');run();return}
    localStorage.removeItem('offlineAll');stopReq=true;
    if(offline.size&&confirm('Gespeicherte Folgen wieder vom iPhone löschen? Online bleiben sie natürlich da.')){
      await req(store('audio','readwrite').clear());offline.clear();render('Gespeicherte Folgen gelöscht.');
    }else render(offline.size?'Ausgeschaltet. Bereits gespeicherte Folgen bleiben auf dem iPhone.':'');
    renderStorage();
  };
  addEventListener('online',run);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)run()});
  return{render,run};
})();
