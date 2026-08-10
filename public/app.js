
const qs=s=>document.querySelector(s);
const record=qs("#record"), tonearm=qs("#tonearm"), audio=qs("#audio");
const headline=qs("#headline"), subline=qs("#subline"), p1=qs("#person1"), p2=qs("#person2");
const shareBtn=qs("#share"), resetBtn=qs("#reset"), toast=qs("#toast");
const params=new URLSearchParams(location.search);
let room=params.get("room");
if(!room){room=crypto.randomUUID().replaceAll("-","").slice(0,8).toUpperCase();history.replaceState({}, "", "?room="+room);}
qs("#roomLabel").textContent="ROOM "+room;
function isMobile(){return /Android|iPhone|iPad|iPod|Mobile|webOS|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent)||(navigator.maxTouchPoints>1&&Math.min(screen.width,screen.height)<900);}
const DEVICE_OK=isMobile();
if(!DEVICE_OK){
 headline.textContent='Phiên bản này chỉ dành cho điện thoại.';
 subline.textContent='Hãy mở link bằng điện thoại để tham gia phòng.';
 tonearm.style.pointerEvents="none"; shareBtn.disabled=true;
}
const proto=location.protocol==="https:"?"wss":"ws";
const ws=new WebSocket(proto+"://"+location.host);
let myId=null,dragging=false,myArmDown=false,played=false,audioPrepared=false;

function toastMsg(t){toast.textContent=t;toast.classList.add("show");setTimeout(()=>toast.classList.remove("show"),1800);}
async function prepareSilentAudio(){
 if(audioPrepared)return;
 try{
   audio.muted=true; audio.volume=1; audio.currentTime=0;
   await audio.play();
   audioPrepared=true;
 }catch(e){console.warn("silent audio prepare failed",e);}
}
function updatePeople(count,state=[]){
 p1.textContent="● Người 1";p2.textContent="● Người 2";
 p1.classList.toggle("on",count>=1);p2.classList.toggle("on",count>=2);
 state.forEach((x,i)=>{const el=i===0?p1:p2;if(!el)return;el.textContent="● Người "+(i+1)+(x.armDown?" ✓":"");el.classList.toggle("hold",!!x.armDown);});
 if(count<2){headline.textContent="Đang chờ người thứ hai…";subline.textContent="Người 1 có thể gạt cần trước; nhạc chưa phát.";}
 else if(!played){const both=state.length===2&&state.every(x=>x.armDown===true);headline.textContent=both?"Cả hai đã gạt cần ✓":"Hai người đã sẵn sàng";subline.textContent=both?"🎵 Chuẩn bị phát Một nhà…":"Cả hai hãy kéo tonearm xuống đĩa.";}
}
ws.addEventListener("open",()=>ws.send(JSON.stringify({type:"join",room})));
ws.addEventListener("message",e=>{
 const m=JSON.parse(e.data);
 if(m.type==="joined"){myId=m.clientId;updatePeople(m.count,[]);}
 if(m.type==="presence"){
  updatePeople(m.count,m.state);
  const me=m.state.find(x=>x.id===myId);
  if(me?.armDown){myArmDown=true;tonearm.classList.add("ready");tonearm.style.transform="rotate(-52deg)";}
 }
 if(m.type==="bothArmed"){
  played=true;tonearm.classList.add("play");record.classList.add("playing");
  headline.textContent="Một nhà";subline.textContent="Da LAB · cả hai đã cùng gạt cần.";resetBtn.classList.remove("hidden");
  setTimeout(()=>{
   audio.currentTime=0;audio.muted=false;audio.volume=1;
   const p=audio.play();if(p?.catch)p.catch(err=>toastMsg("Không phát được âm thanh: "+err.message));
  },Math.max(0,m.startAt-Date.now()));
 }
 if(m.type==="reset"){
  played=false;myArmDown=false;dragging=false;audioPrepared=false;
  tonearm.classList.remove("play","ready","dragging");tonearm.style.transform="rotate(0deg)";
  record.classList.remove("playing");audio.pause();audio.currentTime=0;audio.muted=true;
  headline.textContent="Hai người đã sẵn sàng";subline.textContent="Cả hai hãy kéo tonearm xuống đĩa.";resetBtn.classList.add("hidden");
 }
 if(m.type==="full"){headline.textContent="Phòng đã đủ 2 người";subline.textContent="Hãy dùng một link phòng khác.";}
});
function pivot(){const r=tonearm.querySelector(".arm-base").getBoundingClientRect();return{x:r.left+r.width/2,y:r.top+r.height/2};}
function moveAngle(e){const p=pivot();return Math.atan2(e.clientY-p.y,e.clientX-p.x)*180/Math.PI;}
function beginDrag(e){
 if(!DEVICE_OK||played||myArmDown)return;e.preventDefault();dragging=true;tonearm.classList.add("dragging");
 try{tonearm.setPointerCapture(e.pointerId);}catch{}
 prepareSilentAudio();
}
function moveDrag(e){
 if(!dragging||played||myArmDown)return;e.preventDefault();
 const rec=record.getBoundingClientRect(),pl=document.querySelector(".plinth").getBoundingClientRect();
 const px=pl.left+pl.width*.86,py=pl.top+pl.height*.12,rx=rec.left+rec.width*.5,ry=rec.top+rec.height*.5;
 const d=Math.hypot(e.clientX-rx,e.clientY-ry);
 let a=moveAngle(e);while(a>180)a-=360;while(a<-180)a+=360;
 const armAngle=d<rec.width*.30?-52:Math.max(-52,Math.min(2,a));
 tonearm.style.transform="rotate("+armAngle+"deg)";
 if(d<rec.width*.34||armAngle<=-38){
  dragging=false;myArmDown=true;tonearm.classList.remove("dragging");tonearm.classList.add("ready");tonearm.style.transform="rotate(-52deg)";
  ws.send(JSON.stringify({type:"arm",value:true}));toastMsg("Bạn đã gạt cần ✓");
 }
}
function endDrag(e){if(!dragging)return;e.preventDefault();dragging=false;tonearm.classList.remove("dragging");}
tonearm.addEventListener("pointerdown",beginDrag,{passive:false});
tonearm.addEventListener("pointermove",moveDrag,{passive:false});
tonearm.addEventListener("pointerup",endDrag,{passive:false});
tonearm.addEventListener("pointercancel",endDrag,{passive:false});
shareBtn.addEventListener("click",async()=>{try{await navigator.clipboard.writeText(location.href);toastMsg("Đã sao chép link phòng.");}catch{toastMsg(location.href);}});
resetBtn.addEventListener("click",()=>ws.send(JSON.stringify({type:"reset"})));
