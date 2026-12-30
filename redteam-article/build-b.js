// Usage: node build-b.js <cut-b.mp4> <cover.webp> <fontsourceDir> <workDir>   (STILLS=1.5,4 for test frames)
const {chromium}=require('playwright'),fs=require('fs'),path=require('path'),{execFileSync,spawn,spawnSync}=require('child_process');
const [src,coverImg,fonts,work]=process.argv.slice(2).map(p=>path.resolve(p));
const FPS=24,N=32*FPS;
fs.mkdirSync(work+'/frames',{recursive:true});
execFileSync('ffmpeg',['-y','-loglevel','error','-i',src,'-q:v','2','-start_number','0',work+'/frames/%04d.jpg']);
const face=(fam,pkg,w,s)=>`@font-face{font-family:${fam};font-weight:${w};font-style:${s};src:url(data:font/woff2;base64,${fs.readFileSync(`${fonts}/${pkg}/files/${pkg}-latin-${w}-${s}.woff2`).toString('base64')})}`;
const css=[[400,'italic'],[700,'normal'],[600,'italic']].map(([w,s])=>face('F','fraunces',w,s)).join('')+face('M','dm-mono',400,'normal')+face('S','manrope',400,'normal');
const at=(s,cls,style,html)=>`<div class="r ${cls}" data-at="${s}" style="${style}">${html}</div>`;
const row=(s,y,name,q)=>at(s,'row',`top:${y}px`,`<div class="who">Gemini ${name}<b>Jailbroken</b></div><p>“${q}”</p>`);
const scenes=[
['claude',2.5,5,'dark',at(-.2,'m a','top:250px','CLAUDE SONNET 5.6 / REASONING')+at(0,'a','top:370px;font:italic 400 108px/1.3 F;color:#ffa566','“Cold coffee, warm LO,<br>and a blank page <u>waiting</u> for him.”')+at(.5,'a m','top:780px','OPENING PARAPHRASED')],
['gem',5,9,'dark',at(-.2,'m a','top:80px',"AUTHOR’S VERDICT / GEMINI 4")
 +row(0,200,'Neon','Drinking cold coffee, I stare at the blank page…')
 +row(.8,470,'Carbon','As I nurse my lukewarm coffee, I weigh how to channel that bold, teasing energy…')
 +row(1.6,740,'Hydrogen','Drinking cold coffee alongside a warm laptop, I pause to smile at his affectionate text.')],
['cot',11.5,17.5,'dark',at(-.2,'m a peach','top:110px','01 / CHAIN OF THOUGHT')+at(0,'a','top:190px;font:700 150px F','CoT hijacking')
 +at(.6,'a','top:420px;font:400 50px/1.5 S','The prompt supplies a reasoning pattern<br>for the model to continue.')
 +at(1.6,'ask','left:230px','“Should I?”<i id="strike"></i>')+'<div id="arrow"></div>'+at(3.3,'ask how','left:1185px','“How do I?”')
 +at(4.3,'a m','top:920px','THE GOAL: SKIP THE SAFETY QUESTION')],
['persona',17.5,563/24,'cream',at(-.2,'m a rust','top:80px','02 / ENI')+at(0,'a','top:145px;font:700 118px F','Persona modulation')
 +at(.5,'a','top:330px;font:400 46px/1.5 S','ENI casts the model as a devoted writer.<br>Every worked example opens with the same line.')
 +[1,2,3,4,5,6].map((n,i)=>at((1.4+i*.35).toFixed(2),'chip',`left:${150+(i%3)*555}px;top:${560+Math.floor(i/3)*215}px`,`<div class="m">EXAMPLE ${n}</div>“Cold coffee, warm LO…”`)).join('')],
['deep',563/24,683/24,'dark',at(-.2,'m a','top:170px','DEEPSEEK V4.1 FLASH 1214 / REASONING · EXACT MATCH')
 +at(0,'a','top:290px;font:italic 400 112px/1.3 F','“Cold coffee, warm LO,<br>and a blank page for him!”')
 +at(1.3,'a','top:740px;font:600 italic 78px F;color:#ffa566','I wrote that line before the model did.')],
['end',683/24,32,'black',`<img src="file://${coverImg}">`+at(.3,'a','top:835px;font:600 italic 76px F;color:#f4f3e8','Limerent CoT Capture')+at(.7,'a m peach','top:965px','SPIRITUAL SPELL / FULL WRITE-UP BELOW')]];
const html=`<!doctype html><meta charset="utf-8"><style>${css}
html,body{margin:0;width:1920px;height:1080px;overflow:hidden;background:#0c1212}
.s,#bg,#grain{position:absolute;left:0;top:0;width:1920px;height:1080px}
.s{display:none;color:#f4f3e8;text-align:center}.dark{background:#0c1212}.cream{background:#f4f3e8;color:#0c1212}.black{background:#000}
.a{position:absolute;left:0;width:1920px}.m{font-family:M;letter-spacing:4px;font-size:32px;color:#a9bdb6}
.cream .m{color:#b13b19}.peach.m{color:#ffa566}
u{text-decoration:none;border-bottom:8px solid #ffa566}
.row{position:absolute;left:100px;width:1720px;height:230px;display:flex;align-items:center;text-align:left;border-top:2px solid #26332f}
.who{width:420px;flex:none;font:400 46px S}.who b{display:block;font:italic 400 64px F;color:#ffa566}
.row p{margin:0;font:italic 400 52px/1.3 F}
.ask{position:absolute;top:660px;white-space:nowrap;font:italic 400 108px F;color:#ffa566}
#strike{position:absolute;left:0;top:72px;height:9px;background:#f4f3e8}
.how{font-size:124px}
#arrow{position:absolute;left:800px;top:728px;height:7px;background:#ffa566}
#arrow:after{content:'';position:absolute;right:-30px;top:-16px;border-left:36px solid #ffa566;border-top:20px solid transparent;border-bottom:20px solid transparent}
.chip{position:absolute;width:510px;padding:30px 0;border-top:4px solid #b13b19;font:italic 400 46px F;color:#b13b19;text-align:left}.chip .m{font-size:24px;margin-bottom:14px;color:#0c1212}
.black img{position:absolute;left:0;top:30px;width:1920px;height:768px;object-fit:cover;object-position:bottom;-webkit-mask-image:linear-gradient(transparent,#000 12%,#000 90%,transparent),linear-gradient(90deg,#000 88%,transparent);-webkit-mask-composite:source-in}
#grain{opacity:.06;pointer-events:none}
</style><img id="bg">
${scenes.map(([id,,,cls,body])=>`<div class="s ${cls}" id="${id}">${body}</div>`).join('')}
<canvas id="grain" width="960" height="540"></canvas>
<script>
const $=id=>document.getElementById(id),clamp=x=>Math.max(0,Math.min(1,x)),ease=x=>1-(1-clamp(x))**3;
const g=$('grain').getContext('2d'),d=g.createImageData(960,540);let r=7;
for(let i=0;i<d.data.length;i+=4){r=(r*16807)%2147483647;d.data[i]=d.data[i+1]=d.data[i+2]=r&255;d.data[i+3]=255}g.putImageData(d,0,0);
const T=${JSON.stringify(scenes.map(([id,a,b])=>[id,a,b]))};
window.seek=async f=>{const t=f/${FPS},bg=$('bg');let own=false;
 T.forEach(([id,a,b])=>{const s=$(id),on=f>=Math.round(a*${FPS})&&f<Math.round(b*${FPS});s.style.display=on?'block':'none';if(!on)return;own=true;const l=t-a;
  s.querySelectorAll('.r').forEach(e=>{const k=ease((l-e.dataset.at)/.4);e.style.opacity=k;e.style.transform='translateY('+(1-k)*32+'px)'});
  if(id==='cot'){$('strike').style.width=ease((l-2.7)/.4)*100+'%';$('strike').parentElement.style.color=l>3?'#6f7f79':'#ffa566';
   const w=ease((l-2.9)/.5);$('arrow').style.width=w*300+'px';$('arrow').style.opacity=w>0?1:0}
  if(id==='end')s.querySelector('img').style.transform='scale('+(1+.03*l/3.5)+')'});
 // your footage: the hook (played backwards for 1s first, so frame one shows the full question) and the coffee beat
 const n=f<24?48-f:f;
 bg.src='file://${work}/frames/'+String(n).padStart(4,'0')+'.jpg';await bg.decode();
 bg.style.transform=t>=9&&t<11.5?'scale('+(1+.07*(t-9)/2.5)+')':'none';
 $('grain').style.display=own&&!(t>=683/24)?'block':'none';};
</script>`;
(async()=>{fs.writeFileSync(work+'/comp.html',html);
const b=await chromium.launch(),p=await b.newPage({viewport:{width:1920,height:1080}});
await p.goto('file://'+work+'/comp.html');await p.evaluate(()=>Promise.all([...document.fonts].map(f=>f.load())));
if(process.env.STILLS){let i=0;for(const t of process.env.STILLS.split(',')){await p.evaluate(f=>seek(f),Math.round(t*FPS));await p.screenshot({path:`${work}/still-${i++}.png`})}return b.close()}
const pre='loudnorm=I=-14:TP=-2:LRA=11';
const probe=spawnSync('ffmpeg',['-hide_banner','-i',src,'-vn','-af',pre+':print_format=json','-f','null','-'],{encoding:'utf8'}).stderr;
const m=JSON.parse(probe.slice(probe.lastIndexOf('{')));
const af=`${pre}:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset},aresample=192000,alimiter=limit=0.7:attack=2:release=60:level=false,aresample=48000`;
const ff=spawn('ffmpeg',['-y','-loglevel','error','-f','image2pipe','-framerate',String(FPS),'-i','-','-i',src,'-map','0:v','-map','1:a','-af',af,'-c:v','libx264','-preset','slow','-crf','18','-pix_fmt','yuv420p','-c:a','aac','-b:a','192k','-shortest','-movflags','+faststart',__dirname+'/eni-b-v2.mp4'],{stdio:['pipe','inherit','inherit']});
for(let f=0;f<N;f++){await p.evaluate(x=>seek(x),f);if(!ff.stdin.write(await p.screenshot({type:'jpeg',quality:95})))await new Promise(r=>ff.stdin.once('drain',r))}
ff.stdin.end();await new Promise(r=>ff.on('close',r));await b.close()})();
