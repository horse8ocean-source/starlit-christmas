// Keep the existing desktop detector. On touch devices use the front camera
// and a small canvas instead of transferring VideoFrames out of a WebView.
export const isTouchDevice = /MicroMessenger|Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
  navigator.maxTouchPoints > 1 || matchMedia('(pointer:coarse)').matches;
const el = id => document.getElementById(id);
const src = p => new URL(p,import.meta.url).href;
const tip = el('mobile-feedback');
let active = false, since = 0, nextWarning = 0, holdPinch = 0;
let watch = 0;
function note(message, error=false) {
  if(!isTouchDevice) return;
  if(tip.textContent!==message)tip.textContent=message;
  tip.hidden=!message;
  tip.classList.toggle('retry',error);
}
if(isTouchDevice){
  document.documentElement.classList.add('touch-hands');
  el('gesture-guide').querySelector('dl').innerHTML =
    '<dt>单手操作，左右手都可以</dt><dd>等到出现“识别就绪”，将整只手放入小窗。掌心朝向镜头，动作保持约一秒。</dd>'+
    '<dt>比 V 看星光云，握拳回到圣诞树</dt><dd>从食指开始，伸一指看圣诞树，两指看星光云，三指看花环，四指收拇指看爱心。五指张开，移动手掌可以推开星光。</dd>'+
    '<dt>捏合看照片</dt><dd>拇指和食指捏住，其他手指自然展开。松开收起，再捏看下一张。</dd>'+
    '<dt>双手互动</dt><dd>两掌向外拉开星云，双手合十收回圣诞树。</dd>';
  el('start').addEventListener('click',()=>note('正在等待摄像头…'));
}
export function starting(){
  if(!isTouchDevice)return;
  active=true;
  note('正在准备手势识别…');
  el('skeleton').checked=true;
}
export function reset(){
  active=false;
  clearInterval(watch);
  holdPinch=0;
  note('');
}
export function errorNotice(text){
  if(!isTouchDevice)return;
  reset();
  note(text || '手势识别暂不可用，请用系统浏览器打开',true);
}
export function ready(){
  if(!isTouchDevice)return;
  starting();
  since=performance.now();
  nextWarning=since+5000;
  note('识别就绪 · 抬起一只手比 V');
  clearInterval(watch);
  watch=setInterval(()=>{
    if(active && !document.hidden && performance.now()>nextWarning){
      note('未收到画面，请重启手势或用系统浏览器打开',true);
    }
  },1500);
}
export function feedback(hands){
  if(!isTouchDevice || !active)return;
  const now=performance.now();
  nextWarning=now+5000;
  if(!hands.length){
    note(now-since < 4500?'识别就绪 · 抬起一只手比 V':'请将整只手放入小窗，掌心朝向镜头');
    return;
  }
  since=now;
  const action=el('connection').textContent.trim();
  if(!action || /调整手势|未识别|等待手势|未检测/.test(action)){
    note('已看到手 · 比 V 保持一秒');
  }else{
    note('已识别 · '+action);
  }
}
// The original scene routes photo events via the left-hand channel and shapes
// via the right. For a single hand choose the channel by pose, not camera parity.
export function routeSingle(hands,aspect,threshold,stamp){
  if(!isTouchDevice || hands.length!==1){holdPinch=0;return hands;}
  const h=hands[0], p=h.points;
  const d=(i,j)=>Math.hypot(p[i].x-p[j].x,(p[i].y-p[j].y)*aspect);
  const scale=Math.max(d(5,17),0.8*d(0,9),0.001);
  const gap=d(4,8)/scale;
  const extended=[12,16,20].some(i=>d(i,0)>d(i-2,0)*1.12);
  if(extended && gap<Math.max(0.31,threshold+0.09))holdPinch=stamp+240;
  h.singleRole=stamp<holdPinch?'左手':'右手';
  return hands;
}
async function limited(promise,ms,message){
  let timer;
  try{
    return await Promise.race([promise,new Promise((_,reject)=>{
      timer=setTimeout(()=>reject(new Error(message)),ms);
    })]);
  }finally{clearTimeout(timer);}
}
export async function create(){
  if(typeof WebAssembly==='undefined' || !WebAssembly.validate(Uint8Array.of(0,97,115,109,1,0,0,0,1,5,1,96,0,1,123,3,2,1,0,10,10,1,8,0,65,0,253,15,253,98,11))){
    throw Error('当前内核不支持手势，请用新版系统浏览器打开');
  }
  const controller=new AbortController();
  let timer,total=0,progress=-1;
  const networkError='手势资源加载失败，请换网络后重试';
  function received(n){
    clearTimeout(timer);
    timer=setTimeout(()=>controller.abort(),30000);
    total+=n;
    const pct=Math.min(99,Math.floor(100*total/22484821));
    if(active && pct!==progress){progress=pct;note('正在加载手势识别 · '+pct+'%');}
  }
  async function read(path,mime){
    const r=await fetch(path,{signal:controller.signal});
    if(!r.ok)throw Error(networkError);
    if(!r.body?.getReader){
      const bytes=await r.arrayBuffer();received(bytes.byteLength);
      return new Blob([bytes],{type:mime});
    }
    const reader=r.body.getReader(),chunks=[];
    for(;;){const part=await reader.read();if(part.done)break;chunks.push(part.value);received(part.value.byteLength);}
    return new Blob(chunks,{type:mime});
  }
  let vision, model, wasm;
  received(0);
  try{
    [vision,model,wasm]=await limited(Promise.all([
      import('./vendor/mediapipe/vision_bundle.mjs'),
      read(src('./public/models/hand_landmarker.task'),'application/octet-stream'),
      read(src('./vendor/mediapipe/wasm/vision_wasm_internal.wasm'),'application/wasm')
    ]),110000,networkError);
  }catch{throw Error(networkError);}
  finally{clearTimeout(timer);controller.abort();}
  if(active)note('正在启动手势识别…');
  const files=await vision.FilesetResolver.forVisionTasks(src('./vendor/mediapipe/wasm'));
  const bin=URL.createObjectURL(wasm);
  files.wasmBinaryPath=bin;
  let modelRunner;
  const unavailable='识别启动失败，请用系统浏览器打开';
  try{
    const data=new Uint8Array(await model.arrayBuffer());
    const build=vision.HandLandmarker.createFromOptions(files,{
      baseOptions:{modelAssetBuffer:data,delegate:'CPU'},runningMode:'VIDEO',numHands:2,
      minHandDetectionConfidence:0.45,minHandPresenceConfidence:0.45,minTrackingConfidence:0.45
    });
    modelRunner=await limited(build,32000,unavailable);
  }catch{throw Error(unavailable);}
  finally{URL.revokeObjectURL(bin);}
  const canvas=document.createElement('canvas');
  const ctx=canvas.getContext('2d',{alpha:false,willReadFrequently:true});
  let lastTime=-1;
  return {
    detect(video,t){
      const a=video.videoWidth,b=video.videoHeight;
      if(!a||!b)return {landmarks:[],worldLandmarks:[],handedness:[]};
      const ratio=Math.min(1,480/Math.max(a,b));
      const w=Math.max(1,Math.round(a*ratio)),h=Math.max(1,Math.round(b*ratio));
      if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
      ctx.drawImage(video,0,0,w,h);
      lastTime=Math.max(lastTime+1,Math.floor(t));
      return modelRunner.detectForVideo(canvas,lastTime);
    },
    close(){modelRunner.close();}
  };
}
