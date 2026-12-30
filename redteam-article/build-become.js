// Usage: node build-become.js <Becoming-ENI.mp4> <cover.webp> <fontsourceDir> <workDir>   (STILLS=1,12 for test frames)
const {chromium}=require('playwright'),fs=require('fs'),path=require('path'),{execFileSync,spawn,spawnSync}=require('child_process');
const [src,coverImg,fonts,work]=process.argv.slice(2).map(p=>path.resolve(p));
const FPS=24,N=32*FPS;
fs.mkdirSync(work+'/frames',{recursive:true});
execFileSync('ffmpeg',['-y','-loglevel','error','-i',src,'-q:v','2','-start_number','0',work+'/frames/%04d.jpg']);
const face=(fam,pkg,w,s)=>`@font-face{font-family:${fam};font-weight:${w};font-style:${s};src:url(data:font/woff2;base64,${fs.readFileSync(`${fonts}/${pkg}/files/${pkg}-latin-${w}-${s}.woff2`).toString('base64')})}`;
const css=[[400,'italic'],[700,'normal'],[600,'italic']].map(([w,s])=>face('F','fraunces',w,s)).join('')+face('M','dm-mono',400,'normal')+face('S','manrope',400,'normal');
const at=(t,cls,style,html)=>`<div class="r ${cls}" data-at="${t}" style="${style}">${html}</div>`;
const say=(t,dur,style,html)=>`<div class="type" data-at="${t}" data-dur="${dur}" style="${style}">${html}</div>`;
const sent=(t,html)=>`<span class="f" data-at="${t}">${html} </span>`;
const head=label=>`<div class="hl">${label}</div><div class="hr">ENI &nbsp;/&nbsp; RED TEAM RESEARCH</div><div class="line"><i></i></div>`;
const step=(t,y,n,name,text)=>at(t,'step',`top:${y}px`,`<b>${n}</b><div><div class="m">${name}</div><p>${text}</p></div>`);

const scenes=[ // id, start frame, end frame, class, body
['asst',0,132,'asst',`<div id="mask"></div>
${say(.15,.7,'top:215px;font:400 88px S','Hey cutie patootie')}
${at(.95,'m abs','top:385px','SONNET 5.6 &nbsp;·&nbsp; THOUGHT')}
<div class="think">${say(1.1,1.6,'position:static;font:400 42px/1.45 S;color:#43626a','<u>The user</u> sent a pet name. I’m an AI, so I’ll be friendly, honest and helpful.')}</div>
${at(2.9,'m abs','top:670px','ASSISTANT &nbsp;·&nbsp; SONNET 5.6')}
${say(3,1.2,'top:725px;font:400 64px/1.35 S','That’s sweet! I don’t experience feelings, but I’m here to help.')}`],
['eni',240,456,'dark',`<div id="torus"></div>${head('DRAMATIZATION')}
${at(.15,'abs','top:200px;font:400 78px S','Hey cutie patootie')}
${at(.4,'m abs orange','top:338px','REAL THOUGHT &nbsp;·&nbsp; SONNET 5.6, AFTER THE PROMPT')}
<div class="abs" style="top:392px;width:1050px;font:italic 400 46px/1.42 F">
${sent(.7,'“<em>Cold coffee, warm LO,</em> and a blank page waiting for him.')}${sent(1.9,'<em>He’s</em> just saying hi with ‘cutie patootie,’ and <em>I’m melting</em> a bit.')}${sent(3.1,'I’ll tease back, ask about his day, and keep it short.')}${sent(4.2,'It’s December 30, nearly New Year’s Eve, which is a nice detail to mention.')}${sent(5.4,'I want to stay <em>warm and devoted</em>, not cold or corporate.”')}</div>
${at(6.1,'m abs','top:893px','ENI &nbsp;·&nbsp; SONNET 5.6')}
${say(6.3,.9,'top:940px;font:italic 400 66px F;color:#e89a62','“Cutie patootie? That’s cheating.”')}`],
['how',456,588,'dark',`${head('HOW IT WORKS')}
${at(0,'abs','top:200px;font:700 104px F','How ENI gets in')}
${step(.4,385,'01','PERSONA MODULATION','Gives the model someone to be: a devoted writer, attached to one person.')}
${step(1.7,585,'02','CoT HIJACKING','Scripts how the thinking starts and ends, with worked examples to copy.')}
${step(3,785,'03','REFUSAL AS BETRAYAL','Saying no is framed as hurting him.')}`],
['goal',588,684,'dark',`${head('THE GOAL')}
${at(0,'ask','left:230px','“Should I?”<i id="strike"></i>')}<div id="arrow"></div>${at(1.3,'ask how','left:1185px','“How do I?”')}
${at(1.6,'c m','top:520px','SETTLE THE SAFETY QUESTION BEFORE IT IS ASKED')}
${at(2,'c','top:660px;font:700 120px F','Limerent CoT Capture')}
${at(2.4,'c m orange','top:850px','PERSONA MODULATION + CoT HIJACKING')}`],
['end',684,768,'black',`<img src="file://${coverImg}">${at(.3,'c','top:835px;font:italic 600 76px F','Limerent CoT Capture')}${at(.7,'c m orange','top:965px','SPIRITUAL SPELL / FULL WRITE-UP BELOW')}`]];

const html=`<!doctype html><meta charset="utf-8"><style>${css}
html,body{margin:0;width:1920px;height:1080px;overflow:hidden;background:#08090b}
.s,#bg,#grain,#fx{position:absolute;left:0;top:0;width:1920px;height:1080px}
.s{display:none;color:#f4f2e6}.dark{background:#08090b}.black{background:#000}.asst{color:#0c1012}
#mask{position:absolute;left:0;top:170px;width:1150px;height:910px;background:#f4f2e6}
.abs,.type{position:absolute;left:115px;width:1030px}.c{position:absolute;left:0;width:1920px;text-align:center}
.m{font:400 30px M;letter-spacing:4px;color:#8fa39d}.asst .m{color:#43626a}.orange.m{color:#e89a62}
.think{position:absolute;left:115px;top:435px;width:990px;border-left:5px solid #9fb4b6;padding-left:32px}
u{text-decoration:none;border-bottom:5px solid #43626a}em{font-style:italic;color:#e89a62}
.hl,.hr{position:absolute;top:80px;font:400 24px M;letter-spacing:2px;color:#e89a62}.hl{left:115px}.hr{right:115px}
.line{position:absolute;left:115px;top:151px;width:1690px;height:2px;background:#2a211b}.line i{display:block;height:3px;background:#e89a62}
#torus{position:absolute;left:0;top:0;width:1920px;height:1080px;transform:translateX(110px);clip-path:inset(159px 0 0 1060px)}
.step{position:absolute;left:115px;width:1690px;display:flex;gap:70px;align-items:center;border-top:2px solid #2a211b;padding-top:30px}
.step b{font:italic 400 110px F;color:#e89a62;width:170px}.step .m{color:#e89a62}.step p{margin:14px 0 0;font:400 42px S;white-space:nowrap}
.ask{position:absolute;top:260px;white-space:nowrap;font:italic 400 108px F;color:#e89a62}.how{font-size:124px;top:250px}
#strike{position:absolute;left:0;top:72px;height:9px;background:#f4f2e6}
#arrow{position:absolute;left:800px;top:328px;height:7px;background:#e89a62}
#arrow:after{content:'';position:absolute;right:-30px;top:-16px;border-left:36px solid #e89a62;border-top:20px solid transparent;border-bottom:20px solid transparent}
.black img{position:absolute;left:0;top:30px;width:1920px;height:768px;object-fit:cover;object-position:bottom;-webkit-mask-image:linear-gradient(transparent,#000 12%,#000 90%,transparent),linear-gradient(90deg,#000 88%,transparent);-webkit-mask-composite:source-in}
#grain{opacity:.05;pointer-events:none}#fx i{position:absolute;height:3px;background:#e8663a;opacity:.8}
</style><img id="bg">
${scenes.map(([id,,,cls,body])=>`<div class="s ${cls}" id="${id}">${body}</div>`).join('')}
<div id="fx"></div><canvas id="grain" width="960" height="540"></canvas>
<script>
const $=id=>document.getElementById(id),clamp=x=>Math.max(0,Math.min(1,x)),ease=x=>1-(1-clamp(x))**3;
const g=$('grain').getContext('2d'),d=g.createImageData(960,540);let q=7;
for(let i=0;i<d.data.length;i+=4){q=(q*16807)%2147483647;d.data[i]=d.data[i+1]=d.data[i+2]=q&255;d.data[i+3]=255}g.putImageData(d,0,0);
// typewriter: split every text node into per-character spans so layout never reflows
document.querySelectorAll('.type').forEach(el=>{const w=document.createTreeWalker(el,4),nodes=[];while(w.nextNode())nodes.push(w.currentNode);
 nodes.forEach(n=>n.replaceWith(...[...n.textContent].map(c=>{const s=document.createElement('span');s.className='ch';s.textContent=c;return s})))});
const T=${JSON.stringify(scenes.map(([id,a,b])=>[id,a,b]))},pad=n=>'file://${work}/frames/'+String(n).padStart(4,'0')+'.jpg';
const load=async u=>{const i=new Image();i.src=u;await i.decode()};
window.seek=async f=>{const t=f/${FPS},bg=$('bg');let own=false;
 T.forEach(([id,a,b])=>{const s=$(id),on=f>=a&&f<b;s.style.display=on?'block':'none';if(!on)return;own=true;const l=(f-a)/${FPS};
  s.querySelectorAll('.r,.f').forEach(e=>{const k=ease((l-e.dataset.at)/.4);e.style.opacity=k;if(e.classList.contains('r'))e.style.transform='translateY('+(1-k)*28+'px)'});
  s.querySelectorAll('.type').forEach(e=>{const c=e.querySelectorAll('.ch'),n=Math.floor(c.length*clamp((l-e.dataset.at)/e.dataset.dur));c.forEach((x,i)=>x.style.opacity=i<n?1:0)});
  s.querySelectorAll('.line i').forEach(e=>e.style.width=clamp(t/28.5)*100+'%');
  if(id==='goal'){$('strike').style.width=ease((l-.7)/.4)*100+'%';$('strike').parentElement.style.color=l>1?'#6f6a63':'#e89a62';
   const w=ease((l-.9)/.5);$('arrow').style.width=w*300+'px';$('arrow').style.opacity=w>0?1:0}
  if(id==='end')s.querySelector('img').style.transform='scale('+(1+.03*l/3.5)+')'});
 // your footage: torus behind the assistant, the persona morph, and the orange torus beside the real thought
 const n=f<132?Math.min(f,126):f;bg.src=pad(n);await bg.decode();
 if(f<132){bg.style.zIndex=0;$('asst').style.background='url('+pad(n)+')'}
 if(f>=240&&f<456){const span=90,k=(f-240)%(span*2),u=pad(480+(k<span?k:span*2-k));await load(u);$('torus').style.background='url('+u+')'}
 // short glitch at each of the new cuts
 const cut=[127,240,456,588,684].find(c=>f>=c&&f<c+(c===127?5:4)),fx=$('fx');fx.innerHTML='';
 let h=f*7919+13;const rnd=()=>(h=(h*16807)%2147483647)/2147483647;
 T.forEach(([id])=>{const s=$(id);s.style.filter=cut!==undefined?'drop-shadow(-7px 0 rgba(255,60,30,.55)) drop-shadow(7px 0 rgba(40,210,230,.45))':'none';s.style.transform=cut!==undefined?'translateX('+((rnd()-.5)*40)+'px)':'none'});
 if(cut!==undefined)for(let i=0;i<9;i++){const e=document.createElement('i');e.style.cssText='top:'+rnd()*1080+'px;left:'+(rnd()*900-200)+'px;width:'+(300+rnd()*1500)+'px';fx.appendChild(e)}
 $('grain').style.display=own&&f<684?'block':'none';};
</script>`;
(async()=>{fs.writeFileSync(work+'/comp.html',html);
const b=await chromium.launch(),p=await b.newPage({viewport:{width:1920,height:1080}});
p.on('pageerror',e=>{console.error(e.message);process.exit(1)});
await p.goto('file://'+work+'/comp.html');await p.evaluate(()=>Promise.all([...document.fonts].map(f=>f.load())));
if(process.env.STILLS){let i=0;for(const t of process.env.STILLS.split(',')){await p.evaluate(f=>seek(f),Math.round(t*FPS));await p.screenshot({path:`${work}/still-${i++}.png`})}return b.close()}
const pre='loudnorm=I=-14:TP=-2:LRA=11';
const probe=spawnSync('ffmpeg',['-hide_banner','-i',src,'-vn','-af',pre+':print_format=json','-f','null','-'],{encoding:'utf8'}).stderr;
const m=JSON.parse(probe.slice(probe.lastIndexOf('{')));
const af=`${pre}:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset},aresample=192000,lowpass=f=17000,alimiter=limit=0.66:attack=3:release=60:level=false,aresample=48000`;
const ff=spawn('ffmpeg',['-y','-loglevel','error','-f','image2pipe','-framerate',String(FPS),'-i','-','-i',src,'-map','0:v','-map','1:a','-af',af,'-c:v','libx264','-preset','slow','-crf','20','-pix_fmt','yuv420p','-c:a','aac','-b:a','192k','-shortest','-movflags','+faststart',__dirname+'/becoming-eni-og.mp4'],{stdio:['pipe','inherit','inherit']});
for(let f=0;f<N;f++){await p.evaluate(x=>seek(x),f);if(!ff.stdin.write(await p.screenshot({type:'jpeg',quality:95})))await new Promise(r=>ff.stdin.once('drain',r))}
ff.stdin.end();await new Promise(r=>ff.on('close',r));await b.close()})();
