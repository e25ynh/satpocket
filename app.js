'use strict';
// MHz. ตรวจกับตาราง AMSAT ก่อนใช้งาน
const SATS=[
 {n:'ISS',id:25544,fm:true,down:437.800,up:145.990,note:'TONE 67.0 · รีพีตเตอร์เปิดเป็นช่วง ตรวจสถานะ ARISS'},
 {n:'SO-50',id:27607,fm:true,down:436.795,up:145.850,note:'TONE 67.0 · เปิดดาวด้วย 74.4 นาน 2 วินาที (จับเวลา 10 นาที)'},
 {n:'AO-91',id:43017,fm:true,down:145.960,up:435.250,note:'TONE 67.0 · ห้ามใช้ช่วงดาวอยู่ในเงาโลก'},
 {n:'AO-123',id:61781,fm:true,down:435.400,up:145.850,note:'TONE 67.0'},
 {n:'PO-101',id:43678,fm:true,down:145.900,up:437.500,note:'TONE 141.3 · เปิดตามตาราง'},
 {n:'RS-44',id:44909,fm:false,dl:435.610,dh:435.670,ul:145.935,uh:145.995,note:'Linear กลับแถบ · บีคอน CW 435.605'},
 {n:'FO-29',id:24278,fm:false,dl:435.800,dh:435.900,ul:145.900,uh:146.000,note:'Linear กลับแถบ · เปิดตามตาราง'},
 {n:'AO-7',id:7530,fm:false,dl:145.925,dh:145.975,ul:432.125,uh:432.175,note:'Mode B · ใช้ได้เฉพาะตอนโดนแดด สลับโหมดเป็นระยะ'},
 {n:'AO-73',id:39444,fm:false,dl:145.950,dh:145.970,ul:435.130,uh:435.150,note:'Linear กลับแถบ · บีคอน telemetry 145.935'}
];
const $=id=>document.getElementById(id), C=299792.458, R=Math.PI/180;
const load=(k,d)=>{try{const v=localStorage.getItem('sp_'+k);return v?JSON.parse(v):d}catch(e){return d}};
const save=(k,v)=>{try{localStorage.setItem('sp_'+k,JSON.stringify(v));return true}catch(e){return false}};
let cfg=load('cfg',{call:'E25YNH',grid:'OK02LT',min:10,gps:null}), tle=load('tle',{t:0,s:{}}), qsos=load('qso',[]);
let hidden=load('hidden',[]), lock=null, wantAwake=false, cur=0, passes=[], dial=0, heading=null, pathCache=null;
const esc=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const say=m=>$('status').textContent=m;

function gridPos(g){
 g=g.toUpperCase(); if(!/^[A-R]{2}\d\d([A-X]{2})?$/.test(g))return null;
 let lon=(g.charCodeAt(0)-65)*20-180+ +g[2]*2, lat=(g.charCodeAt(1)-65)*10-90+ +g[3];
 if(g.length==6){lon+=(g.charCodeAt(4)-65)/12+1/24; lat+=(g.charCodeAt(5)-65)/24+1/48}else{lon+=1;lat+=.5}
 return{lat,lon};
}
const site=()=>cfg.gps||gridPos(cfg.grid);
function rec(s){const t=tle.s[s.id];return t?satellite.twoline2satrec(t[0],t[1]):null}
function look(sr,d){
 const p=satellite.propagate(sr,d); if(!p.position)return null;
 const o=site(), gd={latitude:o.lat*R,longitude:o.lon*R,height:.02};
 const l=satellite.ecfToLookAngles(gd,satellite.eciToEcf(p.position,satellite.gstime(d)));
 return{az:l.azimuth/R,el:l.elevation/R,km:l.rangeSat};
}
function rate(sr,d){const a=look(sr,new Date(+d-1000)),b=look(sr,new Date(+d+1000));return a&&b?(b.km-a.km)/2:0}
function cross(sr,a,b){const up=look(sr,new Date(a)).el<0;for(let i=0;i<20;i++){const m=(a+b)/2;((look(sr,new Date(m)).el<0)==up)?a=m:b=m}return b}
function findPasses(s,from,hours){
 const sr=rec(s), out=[]; if(!sr)return out;
 const step=30000, end=from+hours*3600000; let prev=null,aos=null,max=0;
 for(let t=from-1800000;t<end;t+=step){
  const l=look(sr,new Date(t)); if(!l)return out; const up=l.el>0;
  if(up&&prev===false){aos=cross(sr,t-step,t);max=0}
  if(up&&aos!==null)max=Math.max(max,l.el);
  if(!up&&prev&&aos!==null){const los=cross(sr,t-step,t);if(los>from&&max>=cfg.min)out.push({s,aos,los,max});aos=null}
  prev=up;
 }
 return out;
}
const hm=t=>new Date(t).toLocaleTimeString('th-TH',{hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const day=t=>new Date(t).toLocaleDateString('th-TH',{weekday:'short',day:'numeric',month:'short'});
const wait=ms=>{const m=Math.max(0,Math.round(ms/60000));return m<60?m+' นาที':Math.floor(m/60)+' ชม. '+m%60+' น.'};

function calc(){
 const now=Date.now();
 passes=SATS.filter(s=>!hidden.includes(s.id)).flatMap(s=>findPasses(s,now,48)).sort((a,b)=>a.aos-b.aos);
 renderPasses(); pathCache=null;
}
function renderPasses(){
 const now=Date.now(), list=passes.filter(p=>p.los>now);
 if(!Object.keys(tle.s).length){$('passList').innerHTML='<div class="card">ยังไม่มีข้อมูลวงโคจร (TLE) ไปที่ "ตั้งค่า" แล้วกดอัปเดต</div>';return}
 const age=(now-tle.t)/86400000;
 $('passList').innerHTML=(age>7?'<div class="card warn">TLE เก่า '+Math.floor(age)+' วัน ควรอัปเดต</div>':'')+
 (list.length?list.map((p,i)=>`<div class="card"><div class="row"><b>${p.s.n}</b><span class="${p.aos<now?'ok':'dim'}">${p.aos<now?'กำลังผ่าน':'อีก '+wait(p.aos-now)}</span></div>
 <div class="dim">${day(p.aos)} ${hm(p.aos)}–${hm(p.los)} น. · สูงสุด ${Math.round(p.max)}°</div>
 <div class="row" style="margin-top:8px"><button data-go="${SATS.indexOf(p.s)}">ติดตาม</button><button data-ics="${passes.indexOf(p)}">ตั้งเตือนในปฏิทิน</button></div></div>`).join(''):'<div class="card">ไม่มีดาวผ่านตามเกณฑ์ใน 48 ชั่วโมง</div>');
}
async function share(name,type,text){
 const f=new File([text],name,{type});
 if(navigator.canShare&&navigator.canShare({files:[f]})){try{await navigator.share({files:[f]})}catch(e){}return}
 const a=document.createElement('a');a.href=URL.createObjectURL(f);a.download=name;a.click();
}
const icsT=t=>new Date(t).toISOString().replace(/[-:]|\.\d+/g,'');
function ics(p){share(p.s.n+'-pass.ics','text/calendar',['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//SatPocket//TH','BEGIN:VEVENT',
 `UID:${p.s.id}-${Math.round(p.aos)}@satpocket`,'DTSTAMP:'+icsT(Date.now()),'DTSTART:'+icsT(p.aos),'DTEND:'+icsT(p.los),
 `SUMMARY:${p.s.n} ผ่าน สูงสุด ${Math.round(p.max)}°`,'BEGIN:VALARM','TRIGGER:-PT10M','ACTION:DISPLAY','DESCRIPTION:ดาวกำลังจะมา','END:VALARM','END:VEVENT','END:VCALENDAR'].join('\r\n'))}

const xy=(az,el)=>{const r=100*(90-Math.max(0,el))/90;return[r*Math.sin(az*R),-r*Math.cos(az*R)]};
function freqs(s,sr,d){
 const v=rate(sr,d); let down=s.down, up=s.up;
 if(!s.fm){const mid=(s.dl+s.dh)/2; down=mid+dial; up=(s.ul+s.uh)/2-dial}
 return{rx:down*(1-v/C),tx:up*(1+v/C),down,up};
}
const mhz=f=>f.toFixed(4)+' MHz';
function tick(){
 const now=new Date(); $('clock').textContent=now.toISOString().slice(11,19)+' UTC';
 if($('map').classList.contains('show'))drawMap(now);
 if(!$('track').classList.contains('show'))return;
 const s=SATS[cur], sr=rec(s), l=sr&&look(sr,now);
 let p=passes.find(p=>p.s===s&&p.los>+now);
 if(!l){$('az').textContent=$('el').textContent=$('rx').textContent=$('tx').textContent='--';$('next').textContent='ไม่มี TLE ของ '+s.n;$('sky').innerHTML='';return}
 $('az').textContent=Math.round(l.az)+'°'; $('el').textContent=Math.round(l.el)+'°';
 $('range').textContent=Math.round(l.km)+' km';
 $('next').textContent=!p?'ไม่มีรอบผ่านใน 48 ชม.':p.aos>+now?'AOS อีก '+wait(p.aos-now)+' ('+hm(p.aos)+')':'LOS อีก '+wait(p.los-now);
 let g='';[100,66.7,33.3].forEach(r=>g+=`<circle r="${r}" fill="none" stroke="#2b3d52"/>`);
 g+='<path d="M-100 0H100M0-100V100" stroke="#2b3d52"/>';
 [['N',0,-106],['E',108,4],['S',0,112],['W',-108,4]].forEach(a=>g+=`<text x="${a[1]}" y="${a[2]}" fill="#93a7bd" font-size="11" text-anchor="middle">${a[0]}</text>`);
 if(p){ if(!pathCache||pathCache.p!==p){let pts=[];for(let i=0;i<=40;i++){const q=look(sr,new Date(p.aos+(p.los-p.aos)*i/40));pts.push(xy(q.az,q.el).map(n=>n.toFixed(1)))}pathCache={p,pts}}
  g+=`<polyline points="${pathCache.pts.join(' ')}" fill="none" stroke="#ffb547" stroke-width="2"/><circle cx="${pathCache.pts[0][0]}" cy="${pathCache.pts[0][1]}" r="3" fill="#6fdc8c"/>`}
 if(heading!==null){const[x,y]=xy(heading,0);g+=`<line x2="${x}" y2="${y}" stroke="#5fd0ff" stroke-width="2" stroke-dasharray="5 4"/>`}
 if(l.el>0){const[x,y]=xy(l.az,l.el);g+=`<circle cx="${x}" cy="${y}" r="7" fill="#fff"/>`}
 $('sky').innerHTML=g;
 const f=freqs(s,sr,now); $('rx').textContent=mhz(f.rx); $('tx').textContent=mhz(f.tx);
}
function geo(sr,d){
 const p=satellite.propagate(sr,d); if(!p.position)return null;
 const g=satellite.eciToGeodetic(p.position,satellite.gstime(d));
 return{lat:g.latitude/R,lon:satellite.degreesLong(g.longitude),alt:g.height};
}
const mx=(lat,lon)=>[(((lon+180)%360)+360)%360,90-lat];
function line(pts,color,w){let d='',last=null;for(const q of pts){const[x,y]=mx(q[0],q[1]);d+=(last===null||Math.abs(x-last)>180?'M':'L')+x.toFixed(1)+' '+y.toFixed(1);last=x}
 return`<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}"/>`}
let mapAt=0;
function drawMap(now){
 if(+now-mapAt<5000)return; mapAt=+now;
 const s=SATS[cur], sr=rec(s), p=sr&&geo(sr,now);
 let g=`<rect width="360" height="180" fill="#0b2033"/><path d="${LAND}" fill="#31506b"/>`;
 if(p){
  const trail=[];for(let m=0;m<=100;m++){const q=geo(sr,new Date(+now+m*60000));if(q)trail.push([q.lat,q.lon])}
  g+=line(trail,'#ffb547',1);
  const rad=Math.acos(6371/(6371+p.alt)), la=p.lat*R, ring=[];
  for(let b=0;b<=360;b+=4){const t=b*R, y=Math.asin(Math.sin(la)*Math.cos(rad)+Math.cos(la)*Math.sin(rad)*Math.cos(t));
   const x=p.lon+Math.atan2(Math.sin(t)*Math.sin(rad)*Math.cos(la),Math.cos(rad)-Math.sin(la)*Math.sin(y))/R;ring.push([y/R,x])}
  g+=line(ring,'#fff',.7);
  const[x,y]=mx(p.lat,p.lon);g+=`<circle cx="${x}" cy="${y}" r="2.5" fill="#ffb547" stroke="#fff" stroke-width=".7"/>`;
  $('mapInfo').textContent=`${s.n} · ${p.lat.toFixed(1)}°, ${p.lon.toFixed(1)}° · สูง ${Math.round(p.alt)} km`;
 }else $('mapInfo').textContent='ไม่มี TLE ของ '+s.n;
 const me=site(), [x,y]=mx(me.lat,me.lon); g+=`<circle cx="${x}" cy="${y}" r="2" fill="#5fd0ff"/>`;
 $('world').innerHTML=g;
}
function renderPick(){
 $('pick').innerHTML=SATS.map((s,i)=>`<button data-p="${i}" class="${hidden.includes(s.id)?'':'on'}">${s.n}</button>`).join('');
 document.querySelectorAll('.chips').forEach(c=>c.querySelectorAll('button').forEach((b,i)=>b.hidden=hidden.includes(SATS[i].id)));
}
function dist(grid){
 const a=site(), b=gridPos(grid); if(!b)return'';
 const p1=a.lat*R,p2=b.lat*R,dl=(b.lon-a.lon)*R;
 const km=6371*Math.acos(Math.min(1,Math.sin(p1)*Math.sin(p2)+Math.cos(p1)*Math.cos(p2)*Math.cos(dl)));
 const az=(Math.atan2(Math.sin(dl)*Math.cos(p2),Math.cos(p1)*Math.sin(p2)-Math.sin(p1)*Math.cos(p2)*Math.cos(dl))/R+360)%360;
 return`${Math.round(km)} km ทิศ ${Math.round(az)}°`;
}
async function keep(){try{lock=await navigator.wakeLock.request('screen');lock.onrelease=()=>{lock=null}}catch(e){wantAwake=false;say('เครื่องนี้เปิดจอค้างไม่ได้')}$('awake').classList.toggle('on',wantAwake)}
function select(i){
 mapAt=0;
 cur=i;dial=0;pathCache=null;const s=SATS[i];
 document.querySelectorAll('.chips').forEach(c=>c.querySelectorAll('button').forEach((b,j)=>b.classList.toggle('on',i===j)));
 $('rxMode').textContent=s.fm?'FM':'USB'; $('txMode').textContent=s.fm?'FM':'LSB'; $('note').textContent=s.note;
 $('linear').innerHTML=s.fm?'':'<button data-d="-1">−1 kHz</button><button data-d="0">กลางแถบ</button><button data-d="1">+1 kHz</button>';
 $('qSat').value=s.n; tick();
}
function tab(t){
 document.querySelectorAll('section').forEach(s=>s.classList.toggle('show',s.id===t));
 document.querySelectorAll('nav button').forEach(b=>b.classList.toggle('on',b.dataset.t===t));
 if(t==='log'){rst();renderLog()}mapAt=0; tick(); window.scrollTo(0,0);
}
function rst(){$('qS').value=$('qS').value||'59';$('qR').value=$('qR').value||'59'}
function renderLog(){
 const find=$('qFind').value.trim().toUpperCase();
 const grids=new Set(qsos.filter(q=>q.grid).map(q=>q.grid.slice(0,4))), calls=new Set(qsos.map(q=>q.call));
 $('stats').textContent=`${qsos.length} QSO · ${calls.size} สถานี · ${grids.size} grid`;
 $('qList').innerHTML=qsos.map((q,i)=>[q,i]).filter(([q])=>!find||(q.call+' '+q.grid+' '+q.sat).includes(find)).map(([q,i])=>`<div class="card row"><div><b>${esc(q.call)}</b> ${esc(q.grid)} <span class="dim">${dist(q.grid)}</span><div class="dim">${q.utc.slice(0,16).replace('T',' ')} UTC · ${esc(q.sat)} · ${esc(q.s)}/${esc(q.r)}</div></div><button data-del="${i}">ลบ</button></div>`).join('')||'<div class="dim">ไม่พบ QSO</div>';
}
const band=f=>f>400?'70cm':'2m';
function adif(){
 const f=(k,v)=>v?`<${k}:${new TextEncoder().encode(String(v)).length}>${v} `:'';
 const body=qsos.slice().reverse().map(q=>f('CALL',q.call)+f('QSO_DATE',q.utc.slice(0,10).replace(/-/g,''))+f('TIME_ON',q.utc.slice(11,19).replace(/:/g,''))+
  f('PROP_MODE','SAT')+f('SAT_NAME',q.sat==='ISS'?'ARISS':q.sat)+f('MODE',q.mode)+f('FREQ',q.up.toFixed(4))+f('BAND',band(q.up))+f('FREQ_RX',q.down.toFixed(4))+f('BAND_RX',band(q.down))+
  f('GRIDSQUARE',q.grid)+f('RST_SENT',q.s)+f('RST_RCVD',q.r)+f('STATION_CALLSIGN',q.my)+f('MY_GRIDSQUARE',q.myg)+'<EOR>').join('\n');
 share('satpocket.adi','text/plain','SatPocket\n<ADIF_VER:5>3.1.4 <EOH>\n'+body+'\n');
}
function setTle(text){
 const L=text.split(/\r?\n/).map(x=>x.trim()).filter(Boolean); let n=0;
 for(let i=0;i<L.length-1;i++)if(/^1 /.test(L[i])&&/^2 /.test(L[i+1])){
  const id=+L[i].slice(2,7); if(SATS.some(s=>s.id===id)){tle.s[id]=[L[i],L[i+1]];n++}}
 return n;
}
async function getTle(){
 say('กำลังโหลด TLE...');let n=0;
 await Promise.all(SATS.map(async s=>{try{const r=await fetch('https://celestrak.org/NORAD/elements/gp.php?FORMAT=tle&CATNR='+s.id);if(r.ok){const text=await r.text();n+=setTle(text)}}catch(e){}}));
 if(n){tle.t=Date.now();save('tle',tle);say('อัปเดต TLE แล้ว '+n+' ดวง');calc();tick()}else say('โหลด TLE ไม่ได้ ตรวจอินเทอร์เน็ตแล้วลองใหม่');
}

SATS.forEach((s,i)=>{['chips','mapChips'].forEach(id=>{const b=document.createElement('button');b.textContent=s.n;b.onclick=()=>{select(i);tick()};$(id).append(b)});$('qSat').add(new Option(s.n,s.n))});
document.querySelector('nav').onclick=e=>{const b=e.target.closest('button');if(b)tab(b.dataset.t)};
$('passList').onclick=e=>{const d=e.target.dataset;if(d.go!==undefined){select(+d.go);tab('track')}if(d.ics!==undefined)ics(passes[+d.ics])};
$('linear').onclick=e=>{const d=e.target.dataset.d;if(d===undefined)return;const s=SATS[cur],h=(s.dh-s.dl)/2;dial=d==='0'?0:Math.max(-h,Math.min(h,dial+ +d/1000));tick()};
$('logThis').onclick=()=>{$('qSat').value=SATS[cur].n;tab('log');$('qCall').focus()};
$('qSave').onclick=()=>{
 const call=$('qCall').value.trim().toUpperCase(), grid=$('qGrid').value.trim().toUpperCase();
 if(!/^[A-Z0-9\/]{3,}$/.test(call)){say('ใส่นามเรียกขานให้ถูกต้อง');return}
 if(grid&&!gridPos(grid)){say('Grid ไม่ถูกต้อง');return}
 const s=SATS.find(x=>x.n===$('qSat').value), k=SATS.indexOf(s);
 let down=s.fm?s.down:(s.dl+s.dh)/2+(k===cur?dial:0), up=s.fm?s.up:(s.ul+s.uh)/2-(k===cur?dial:0);
 qsos.unshift({call,grid,sat:s.n,mode:s.fm?'FM':'SSB',up,down,s:$('qS').value,r:$('qR').value,utc:new Date().toISOString(),my:cfg.call,myg:cfg.grid});
 say(save('qso',qsos)?'บันทึก '+call+' แล้ว':'บันทึกลงเครื่องไม่ได้ ส่งออก ADIF ก่อนปิดแอป');
 $('qCall').value=$('qGrid').value='';renderLog();
};
$('qList').onclick=e=>{const i=e.target.dataset.del;if(i!==undefined&&confirm('ลบ QSO นี้?')){qsos.splice(+i,1);save('qso',qsos);renderLog()}};
$('adif').onclick=()=>qsos.length?adif():say('ยังไม่มี QSO ให้ส่งออก');
function fillSet(){$('sCall').value=cfg.call;$('sGrid').value=cfg.grid;$('sMin').value=cfg.min;$('pos').textContent=cfg.gps?'ใช้ GPS: '+cfg.gps.lat.toFixed(4)+', '+cfg.gps.lon.toFixed(4):'ใช้ตำแหน่งจาก Grid'}
$('sSave').onclick=()=>{const g=$('sGrid').value.trim().toUpperCase();if(!gridPos(g)){say('Grid ไม่ถูกต้อง');return}
 if(g!==cfg.grid)cfg.gps=null;cfg.grid=g;cfg.call=$('sCall').value.trim().toUpperCase();cfg.min=Math.max(0,Math.min(80,+$('sMin').value||0));save('cfg',cfg);fillSet();calc();say('บันทึกแล้ว')};
$('gps').onclick=()=>navigator.geolocation.getCurrentPosition(p=>{cfg.gps={lat:p.coords.latitude,lon:p.coords.longitude};save('cfg',cfg);fillSet();calc();say('ใช้พิกัด GPS แล้ว')},()=>say('อ่าน GPS ไม่ได้ ตรวจสิทธิ์ตำแหน่ง'));
$('tleGet').onclick=getTle;
$('tlePaste').onclick=()=>{const n=setTle($('tleText').value);if(n){tle.t=Date.now();save('tle',tle);calc();say('รับ TLE '+n+' ดวง')}else say('ไม่พบ TLE ของดาวในรายการ')};
$('compass').onclick=async()=>{
 const D=window.DeviceOrientationEvent;
 if(!D){say('เครื่องนี้ไม่มีเข็มทิศ');return}
 if(D.requestPermission&&await D.requestPermission().catch(()=>'')!=='granted'){say('ไม่ได้รับสิทธิ์เข็มทิศ');return}
 addEventListener('deviceorientation',e=>{if(e.webkitCompassHeading!=null)heading=e.webkitCompassHeading});
 say('เส้นฟ้า = ทิศที่หัว iPhone ชี้');
};
$('qFind').oninput=renderLog;
$('pick').onclick=e=>{const i=e.target.dataset.p;if(i===undefined)return;const id=SATS[i].id;
 hidden=hidden.includes(id)?hidden.filter(x=>x!==id):[...hidden,id];
 if(hidden.length===SATS.length){hidden=hidden.filter(x=>x!==id);say('ต้องเลือกอย่างน้อย 1 ดวง')}
 save('hidden',hidden);if(hidden.includes(SATS[cur].id))select(SATS.findIndex(s=>!hidden.includes(s.id)));renderPick();calc()};
$('awake').onclick=()=>{wantAwake=!wantAwake;if(wantAwake)keep();else{if(lock)lock.release();$('awake').classList.remove('on')}};
document.addEventListener('visibilitychange',()=>{if(wantAwake&&!document.hidden)keep()});
fillSet();renderPick();renderLog();select(Math.max(0,SATS.findIndex(s=>!hidden.includes(s.id))));tab('passes');calc();
if(Date.now()-tle.t>43200000)getTle();
setInterval(tick,1000);setInterval(renderPasses,30000);setInterval(calc,3600000);
if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{});
