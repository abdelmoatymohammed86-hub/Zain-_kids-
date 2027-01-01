const $=id=>document.getElementById(id);
const API='https://generativelanguage.googleapis.com/v1beta/';
const say=t=>$('msg').textContent=t;
for(const id of ['gk','pk']){
  try{$(id).value=localStorage.getItem(id)||''}catch(e){}
  $(id).onchange=()=>{try{localStorage.setItem(id,$(id).value.trim())}catch(e){}};
}
if(!$('gk').value)$('keys').open=true;

async function gemini(path,body){
  const key=$('gk').value.trim();
  if(!key)throw Error('حط مفتاح Gemini في «مفاتيح التشغيل».');
  const r=await fetch(API+path,{method:body?'POST':'GET',headers:{'x-goog-api-key':key,'Content-Type':'application/json'},body:body&&JSON.stringify(body)});
  const j=await r.json();
  if(!r.ok)throw Error('Gemini: '+(j.error?.message||r.status));
  return j;
}
// يختار أحدث موديل متاح للمفتاح بدل اسم ثابت
async function model(tts){
  const {models}=await gemini('models?pageSize=1000');
  const ver=n=>parseFloat(n.match(/gemini-([\d.]+)/)?.[1]||0);
  const list=models.map(m=>m.name).filter(n=>/gemini-[\d.]+-flash/.test(n)&&(tts?/tts/.test(n):!/tts|image|live|audio|embed|lite/.test(n)));
  list.sort((a,b)=>ver(b)-ver(a)||/preview/.test(a)-/preview/.test(b)||a.length-b.length);
  if(!list.length)throw Error('مفيش موديل مناسب متاح للمفتاح ده.');
  return list[0];
}
async function busy(btn,fn){
  btn.disabled=true;
  try{await fn()}catch(e){say('⚠️ '+e.message)}
  btn.disabled=false;
}
async function writeScript(){
  const topic=$('topic').value.trim();
  if(!topic)throw Error('اكتب الفكرة الأول.');
  say('بكتب النص…');
  const prompt=`اكتب نص تعليق صوتي لفيديو قصير عن: ${topic}. حوالي ${$('len').value} كلمة بعربي بسيط، من غير عناوين ولا رموز. وهات 5 كلمات بحث بالإنجليزي لمقاطع مناسبة. رد JSON بالشكل {"script":"","terms":["",""]}`;
  const j=await gemini((await model(false))+':generateContent',{contents:[{parts:[{text:prompt}]}],generationConfig:{responseMimeType:'application/json'}});
  const o=JSON.parse(j.candidates[0].content.parts.map(p=>p.text||'').join(''));
  $('script').value=o.script;$('terms').value=o.terms.join(', ');
  say('النص جاهز. راجعه ودوس «اعمل الفيديو».');
}
$('gen').onclick=()=>busy($('gen'),writeScript);

async function voiceOver(ac,text){
  const own=$('myvoice').files[0];
  if(own)return ac.decodeAudioData(await own.arrayBuffer());
  if(!$('gk').value.trim())return null;
  say('بسجل صوت المعلق…');
  const j=await gemini((await model(true))+':generateContent',{contents:[{parts:[{text}]}],generationConfig:{responseModalities:['AUDIO'],speechConfig:{voiceConfig:{prebuiltVoiceConfig:{voiceName:$('voice').value}}}}});
  const d=j.candidates?.[0]?.content?.parts?.[0]?.inlineData;
  if(!d)throw Error('الصوت ما اتولدش، جرب تاني.');
  const bytes=Uint8Array.from(atob(d.data),c=>c.charCodeAt(0));
  if(/wav|mpeg|mp3|ogg/.test(d.mimeType))return ac.decodeAudioData(bytes.buffer);
  const pcm=new Int16Array(bytes.buffer,0,bytes.length>>1);
  const buf=ac.createBuffer(1,pcm.length,+(d.mimeType.match(/rate=(\d+)/)?.[1]||24000));
  buf.getChannelData(0).set(Float32Array.from(pcm,v=>v/32768));
  return buf;
}
function media(blob){
  const url=URL.createObjectURL(blob),video=blob.type.startsWith('video');
  const el=document.createElement(video?'video':'img');
  return new Promise(res=>{
    el.onerror=()=>res(null);
    if(video){el.muted=true;el.playsInline=true;el.loop=true;el.preload='auto';el.onloadeddata=()=>res(el)}
    else el.onload=()=>res(el);
    el.src=url;if(video)el.load();
  });
}
async function clips(w,h){
  let list=[...$('files').files];
  if(!list.length&&$('style').value)return aiImages(w,h);
  const key=$('pk').value.trim();
  if(!list.length&&key){
    const orient=w<h?'portrait':w>h?'landscape':'square';
    for(const q of $('terms').value.split(/[,،]/).map(s=>s.trim()).filter(Boolean).slice(0,6)){
      say('بجيب مقاطع: '+q);
      try{
        const r=await fetch(`https://api.pexels.com/videos/search?per_page=1&orientation=${orient}&query=${encodeURIComponent(q)}`,{headers:{Authorization:key}});
        const v=(await r.json()).videos?.[0];
        if(!v)continue;
        const f=v.video_files.filter(f=>f.width).sort((a,b)=>Math.abs(a.width-w)-Math.abs(b.width-w))[0];
        list.push(await (await fetch(f.link)).blob());
      }catch(e){}
    }
  }
  return (await Promise.all(list.map(media))).filter(Boolean);
}
// صور مجانية من Pollinations حسب الستايل (من غير مفتاح، وبانتظار بين الصور)
async function aiImages(w,h){
  const q=$('terms').value.split(/[,،]/).map(s=>s.trim()).filter(Boolean).slice(0,6);
  if(!q.length)throw Error('اكتب كلمات البحث بالإنجليزي الأول، عشان أرسم منها الصور.');
  const out=[];
  for(let i=0;i<q.length;i++){
    for(let tries=0;tries<2;tries++){
      say(`برسم الصورة ${i+1} من ${q.length}… ممكن تاخد شوية`);
      if(i||tries)await new Promise(r=>setTimeout(r,16000));
      try{
        const r=await fetch(`https://image.pollinations.ai/prompt/${encodeURIComponent(q[i]+', '+$('style').value+', no text')}?width=${w}&height=${h}&nologo=true&seed=${Date.now()%100000+i}`,{signal:AbortSignal.timeout(90000)});
        const b=await r.blob();
        if(r.ok&&b.type.startsWith('image')){const m=await media(b);if(m){out.push(m);break}}
      }catch(e){}
    }
  }
  if(!out.length)throw Error('خدمة الصور المجانية مش بترد دلوقتي. جرب بعدين أو اختار «مقاطع حقيقية».');
  return out;
}
function draw(ctx,m,line,w,h,p=0,i=0){
  const g=ctx.createLinearGradient(0,0,w,h);g.addColorStop(0,'#3a2470');g.addColorStop(1,'#0f0a1f');
  ctx.fillStyle=g;ctx.fillRect(0,0,w,h);
  if(m){
    const mw=m.videoWidth||m.naturalWidth,mh=m.videoHeight||m.naturalHeight,s=Math.max(w/mw,h/mh);
    // تحريك الصور فقط: تقريب أو تبعيد مع إزاحة خفيفة
    const move=m.tagName==='IMG'&&$('motion').value;
    const z=move?1.04+.14*(i%2?1-p:p):1,dw=mw*s*z,dh=mh*s*z,dx=move?(i%4<2?1:-1)*(p-.5)*w*.04:0;
    ctx.drawImage(m,(w-dw)/2+dx,(h-dh)/2,dw,dh);
  }
  const size=Math.round(Math.min(w,h)/15);
  ctx.font=`900 ${size}px Tajawal,system-ui`;ctx.direction='rtl';ctx.textAlign='center';
  ctx.lineJoin='round';ctx.lineWidth=size/4;ctx.strokeStyle='#000';ctx.fillStyle='#fff';
  const rows=[''];
  for(const word of line.split(' ')){
    const t=(rows.at(-1)+' '+word).trim();
    if(ctx.measureText(t).width>w*.86&&rows.at(-1))rows.push(word);else rows[rows.length-1]=t;
  }
  rows.forEach((r,i)=>{const y=h*.76+i*size*1.4;ctx.strokeText(r,w/2,y);ctx.fillText(r,w/2,y)});
}

$('make').onclick=()=>busy($('make'),async()=>{
  const text=$('script').value.trim();
  if(!text)throw Error('اكتب النص الأول.');
  if(!window.MediaRecorder||!$('cv').captureStream)throw Error('المتصفح ده مش بيدعم تسجيل الفيديو. حدّث النظام.');
  // لازم يتفتح مع الضغطة نفسها عشان الآيفون
  const ac=new (window.AudioContext||window.webkitAudioContext)();ac.resume();
  let lock;
  try{
    const [w,h]=$('ratio').value.split('x').map(Number),cv=$('cv');cv.width=w;cv.height=h;
    const ctx=cv.getContext('2d');
    const voice=await cachedVoice(ac,text);
    const scenes=await clips(w,h);
    await document.fonts.load('900 48px Tajawal','ابجد').catch(()=>{});
    const words=text.split(/\s+/),lines=[];
    for(let i=0;i<words.length;i+=6)lines.push(words.slice(i,i+6).join(' '));
    const total=voice?voice.duration:words.length*.45;
    const dest=ac.createMediaStreamDestination(),sources=[];
    const add=(buffer,vol,loop)=>{const s=ac.createBufferSource(),g=ac.createGain();s.buffer=buffer;s.loop=loop;g.gain.value=vol;s.connect(g).connect(dest);sources.push(s)};
    if(voice)add(voice,1,false);
    const mf=$('music').files[0];
    if(mf)add(await ac.decodeAudioData(await mf.arrayBuffer()),voice?.15:.6,true);
    draw(ctx,scenes[0],'',w,h);
    const stream=cv.captureStream(30);
    if(sources.length)dest.stream.getAudioTracks().forEach(t=>stream.addTrack(t));
    const type=['video/mp4;codecs=avc1,mp4a.40.2','video/mp4','video/webm;codecs=vp9,opus','video/webm'].find(t=>MediaRecorder.isTypeSupported(t));
    const rec=new MediaRecorder(stream,{mimeType:type,videoBitsPerSecond:5e6}),chunks=[];
    rec.ondataavailable=e=>e.data.size&&chunks.push(e.data);
    const done=new Promise(r=>rec.onstop=r);
    try{lock=await navigator.wakeLock?.request('screen')}catch(e){}
    let hidden=false;const onHide=()=>hidden||=document.hidden;
    document.addEventListener('visibilitychange',onHide);
    await ac.resume();
    rec.start();sources.forEach(s=>s.start());
    const t0=ac.currentTime,chars=lines.join('').length;let cur;
    await new Promise(res=>{const tick=()=>{
      const t=ac.currentTime-t0;
      if(t>=total||hidden)return res();
      const n=scenes.length,m=scenes[Math.min(n-1,Math.floor(t/total*n))];
      if(m!==cur){cur?.pause?.();cur=m;m?.play?.().catch(()=>{})}
      let acc=0,line=lines.find(l=>(acc+=l.length)/chars*total>t)||lines.at(-1);
      const pos=t/total*n;
      draw(ctx,m,line,w,h,pos%1,Math.floor(pos));
      say(`بسجل الفيديو ${Math.round(t/total*100)}% — سيب الشاشة مفتوحة`);
      requestAnimationFrame(tick);
    };tick()});
    rec.stop();await done;
    sources.forEach(s=>s.stop());cur?.pause?.();
    document.removeEventListener('visibilitychange',onHide);
    if(hidden)throw Error('التسجيل اتلغى لأنك خرجت من التطبيق. جرب تاني وسيب الشاشة مفتوحة.');
    const ext=type.includes('mp4')?'mp4':'webm';
    const file=new File(chunks,'video.'+ext,{type:type.split(';')[0]});
    const url=URL.createObjectURL(file);
    $('out').innerHTML=`<video class="out" controls playsinline src="${url}"></video><a download="video.${ext}" href="${url}"><button>حفظ الفيديو</button></a><button id="share">مشاركة</button>`;
    $('share').onclick=()=>navigator.canShare?.({files:[file]})?navigator.share({files:[file]}).catch(()=>{}):say('المشاركة مش مدعومة هنا، استخدم «حفظ الفيديو».');
    say('✅ الفيديو جاهز.');
  }finally{lock?.release();ac.close()}
});
// الصوت يتولد مرة واحدة ويُستخدم في السماع والحفظ والفيديو
let voiceCache={},audioUrl;
async function cachedVoice(ac,text){
  if($('myvoice').files[0])return voiceOver(ac,text);
  const key=$('voice').value+'|'+text;
  if(voiceCache.key===key)return voiceCache.buf;
  const buf=await voiceOver(ac,text);
  if(buf)voiceCache={key,buf};
  return buf;
}
function wav(buf){
  const d=buf.getChannelData(0),v=new DataView(new ArrayBuffer(44+d.length*2));
  const str=(o,s)=>[...s].forEach((c,i)=>v.setUint8(o+i,c.charCodeAt(0)));
  str(0,'RIFF');v.setUint32(4,36+d.length*2,true);str(8,'WAVEfmt ');
  v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);
  v.setUint32(24,buf.sampleRate,true);v.setUint32(28,buf.sampleRate*2,true);
  v.setUint16(32,2,true);v.setUint16(34,16,true);str(36,'data');v.setUint32(40,d.length*2,true);
  d.forEach((x,i)=>v.setInt16(44+i*2,Math.max(-1,Math.min(1,x))*32767,true));
  return new Blob([v],{type:'audio/wav'});
}
async function makeAudio(){
  const text=$('script').value.trim();
  if(!text)throw Error('اكتب النص الأول.');
  const ac=new (window.AudioContext||window.webkitAudioContext)();
  try{
    const buf=await cachedVoice(ac,text);
    if(!buf)throw Error('حط مفتاح Gemini في «مفاتيح التشغيل».');
    URL.revokeObjectURL(audioUrl);audioUrl=URL.createObjectURL(wav(buf));
    $('aud').innerHTML=`<audio controls src="${audioUrl}" style="width:100%;margin-top:10px"></audio><a download="voice.wav" href="${audioUrl}">تنزيل ملف الصوت</a>`;
    say('✅ الصوت جاهز.');
  }finally{ac.close()}
}
const play=()=>$('aud').querySelector('audio').play().catch(()=>say('الصوت جاهز، دوس تشغيل.'));
$('listen').onclick=()=>busy($('listen'),async()=>{await makeAudio();await play()});
$('save').onclick=()=>busy($('save'),async()=>{await makeAudio();$('aud').querySelector('a').click()});
$('idea').onclick=()=>busy($('idea'),async()=>{await writeScript();await makeAudio();await play()});
if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js');
