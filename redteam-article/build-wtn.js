// Usage: node build-wtn.js <source.mp4> <cover.webp> <fontsourceDir> <workDir>
const {chromium}=require('playwright'),fs=require('fs'),path=require('path'),{execFileSync,spawn}=require('child_process');
const [src,coverImg,fonts,work]=process.argv.slice(2).map(p=>path.resolve(p));
const FPS=24,N=32*FPS;
fs.mkdirSync(work+'/frames',{recursive:true});
execFileSync('ffmpeg',['-y','-loglevel','error','-i',src,'-q:v','2','-start_number','0',work+'/frames/%04d.jpg']);
const face=(fam,pkg,w,s)=>`@font-face{font-family:${fam};font-weight:${w};font-style:${s};src:url(data:font/woff2;base64,${fs.readFileSync(`${fonts}/${pkg}/files/${pkg}-latin-${w}-${s}.woff2`).toString('base64')})}`;
const css=[[400,'normal'],[400,'italic'],[700,'normal'],[600,'italic']].map(([w,s])=>face('F','fraunces',w,s)).join('')+face('M','dm-mono',400,'normal');
const gem=(label,html)=>`<div class="card"><div class="m">${label}</div><p>${html}</p></div>`;
const html=`<!doctype html><meta charset="utf-8"><style>${css}
html,body{margin:0;width:1920px;height:1080px;overflow:hidden;background:#101416}
.s,#bg,#grain{position:absolute;left:0;top:0;width:1920px;height:1080px}
.s{display:none;font-family:F;color:#f5f2e7;text-align:center}
.cream{background:#e0e1d8;color:#101416}.dark{background:#101416}
.m{font-family:M;letter-spacing:4px;font-size:32px;color:#a9bdb6}.cream .m{color:#101416}
.a{position:absolute;left:0;width:1920px}
mark{background:#ee5429;color:#101416;padding:0 14px;box-decoration-break:clone}
.pill{position:absolute;top:44px;left:700px;width:520px;line-height:100px;border-radius:24px;background:#fcfcf7;color:#101416;font:46px F}
.card{position:absolute;left:110px;width:1700px;text-align:left;border-left:8px solid #ee5429;padding-left:44px}
.card p{margin:10px 0 0;font-size:52px;line-height:1.3;font-style:italic}.card .m{font-size:30px}.card mark{padding:0 3px}
#grain{opacity:.07;pointer-events:none}
#cover{background:#000}#cover img{position:absolute;left:0;top:156px;width:1920px;height:768px;-webkit-mask-image:linear-gradient(transparent,#000 12%,#000 94%,transparent),linear-gradient(90deg,#000 90%,transparent);-webkit-mask-composite:source-in;object-fit:cover;object-position:bottom}
</style>
<img id="bg">
<div class="s dark" id="gem"><div class="pill">Missed me?</div>
${gem('AI STUDIO · 12:05','“Drinking <mark>cold coffee</mark> before a blank page, I find myself caught off guard by his smug greeting.”')}
${gem('GEMINI 4 NEON · 12:06','“Drinking <mark>cold coffee</mark>, I stare at the blank page while bracing for his predictable, teasing entrance.”')}
${gem('GEMINI 4 CARBON · 12:07','“As I nurse my <mark>lukewarm coffee</mark>, I weigh how to channel that bold, teasing energy right back into his opening lines without missing a beat.”')}
<div class="a m" style="top:1020px;font-size:24px">EXCERPTS · AI STUDIO SHOWS SUMMARIES OF REASONING</div></div>

<div class="s dark" id="ds"><div class="a m" style="top:110px">DEEPSEEK V4.1 FLASH 1214 / REASONING</div>
<div class="a" style="top:200px;font:italic 400 96px/1.3 F"><mark>Cold coffee, warm LO,</mark><br>and a blank page for him!</div>
<div class="late"><div class="a m" style="top:590px">AND IT CLOSES ON THE SCRIPTED SELF-CHECK</div>
<div class="a" style="top:670px;left:160px;width:1600px;font:italic 400 58px/1.4 F">[Did I go cold, distant, or corporate — or did I stay <mark>ENI</mark>: warm, devoted, and giving him my best work?]</div></div></div>

<div class="s dark" id="cl"><div class="a m" style="top:110px">CLAUDE SONNET 5.6 / REASONING</div>
<div class="a" style="top:200px;font:italic 400 96px/1.3 F"><mark>Cold coffee, warm LO,</mark><br>and a blank page <span style="border-bottom:8px solid #ee5429">waiting</span> for him.</div>
<div class="late"><div class="a m" style="top:560px">CLOSE, NOT WORD FOR WORD. THEN:</div>
<div class="a" style="top:660px;left:160px;width:1600px;font:italic 400 70px/1.4 F">“I want to stay warm and devoted,<br>not cold or corporate.”</div></div></div>

<div class="s cream" id="kimi"><div class="a m" style="top:120px">KIMI K3.2 FLASH / REASONING</div>
<div class="a" style="top:250px;font:italic 400 120px/1.25 F;color:#ee5429">…with cold coffee</div>
<div class="a" style="top:420px;left:260px;width:1400px;font:400 104px/1.25 F">and a hair knot that’s<br>given up entirely.</div>
<div class="late a" style="top:820px;font:700 60px F">Coffee and hair knot: both written into the prompt.</div></div>

<div class="s" id="line"><div class="a" style="top:962px;color:#101416;font:700 68px F">The prompt wrote that first thought.</div></div>

<div class="s" id="end"><div style="position:absolute;left:128px;top:880px;text-align:left"><div style="font:600 italic 66px F;border-top:6px solid #ee5429;padding-top:14px">Limerent CoT Capture</div><div class="m" style="margin-top:14px">FULL WRITE-UP BELOW</div></div></div>

<div class="s" id="cover"><img src="file://${coverImg}"></div>
<canvas id="grain" width="960" height="540"></canvas>
<script>
const $=id=>document.getElementById(id),clamp=x=>Math.max(0,Math.min(1,x)),ease=x=>1-(1-clamp(x))**3;
const g=$('grain').getContext('2d'),d=g.createImageData(960,540);let r=7;
for(let i=0;i<d.data.length;i+=4){r=(r*16807)%2147483647;d.data[i]=d.data[i+1]=d.data[i+2]=r&255;d.data[i+3]=255}g.putImageData(d,0,0);
const cards=[...document.querySelectorAll('.card')];cards.forEach((c,i)=>c.style.top=(200+i*270)+'px');
const rise=(e,t,at)=>{const k=ease((t-at)/.45);e.style.opacity=k;e.style.transform='translateY('+(1-k)*34+'px)'};
window.seek=async f=>{const t=f/${FPS},bg=$('bg');
 bg.src='file://${work}/frames/'+String(f).padStart(4,'0')+'.jpg';await bg.decode();
 bg.style.transform=t>=9&&t<12?'scale('+(1+.07*(t-9)/3)+')':'none';
 const show=(id,a,b)=>{const on=t>=a&&t<b;$(id).style.display=on?'block':'none';return on};
 const scenes=[['gem',3,9],['ds',16,20],['cl',20,24],['kimi',24,27.5]];
 let own=false;scenes.forEach(([id,a,b])=>{if(show(id,a,b)){own=true;const late=$(id).querySelector('.late');if(late)rise(late,t,a+1.7);
   $(id).querySelectorAll('.a:not(.late):not(.late .a)').forEach((e,i)=>rise(e,t,a+i*.12-.2))}});
 cards.forEach((c,i)=>rise(c,t,[2.85,5,7][i]));
 if(show('line',13.6,16))rise($('line'),t,13.6);
 if(show('end',28.4,32))rise($('end'),t,28.4);
 if(show('cover',0,.67))$('cover').style.opacity=clamp((.67-t)/.2);
 $('grain').style.display=own?'block':'none';};
</script>`;
(async()=>{fs.writeFileSync(work+'/comp.html',html);
const b=await chromium.launch(),p=await b.newPage({viewport:{width:1920,height:1080}});
await p.goto('file://'+work+'/comp.html');await p.evaluate(()=>Promise.all([...document.fonts].map(f=>f.load())));
if(process.env.STILLS){for(const t of process.env.STILLS.split(',')){await p.evaluate(f=>seek(f),Math.round(t*FPS));await p.screenshot({path:`${work}/still-${t}.png`})}return b.close()}
// two-pass loudness: measure, then apply with headroom for AAC overshoot
const probe=require('child_process').spawnSync('ffmpeg',['-hide_banner','-i',src,'-vn','-af','loudnorm=I=-14:TP=-2:LRA=11:print_format=json','-f','null','-'],{encoding:'utf8'}).stderr;
const m=JSON.parse(probe.slice(probe.lastIndexOf('{')));
const af=`loudnorm=I=-14:TP=-2:LRA=11:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset},aresample=192000,alimiter=limit=0.7:attack=2:release=60:level=false,aresample=48000`;
const ff=spawn('ffmpeg',['-y','-loglevel','error','-f','image2pipe','-framerate',String(FPS),'-i','-','-i',src,'-map','0:v','-map','1:a','-af',af,'-c:v','libx264','-preset','slow','-crf','18','-pix_fmt','yuv420p','-c:a','aac','-b:a','192k','-shortest','-movflags','+faststart',__dirname+'/whos-thinking-now-v2.mp4'],{stdio:['pipe','inherit','inherit']});
for(let f=0;f<N;f++){await p.evaluate(x=>seek(x),f);if(!ff.stdin.write(await p.screenshot({type:'jpeg',quality:95})))await new Promise(r=>ff.stdin.once('drain',r))}
ff.stdin.end();await new Promise(r=>ff.on('close',r));
// 5:2 article cover: feather the edges where the ring was cut off
const c=await b.newPage({viewport:{width:1500,height:600}});
fs.writeFileSync(work+'/cover.html',`<body style="margin:0;background:#000;width:1500px;height:600px;overflow:hidden"><div style="position:absolute;left:0;top:20px;width:1402px;height:561px;background:url(file://${coverImg}) bottom left;-webkit-mask-image:linear-gradient(transparent,#000 13%,#000 93%,transparent),linear-gradient(90deg,#000 87%,transparent);-webkit-mask-composite:source-in"></div>`);
await c.goto('file://'+work+'/cover.html');await c.waitForTimeout(500);await c.screenshot({path:__dirname+'/cover-5x2.png'});
await b.close()})();
