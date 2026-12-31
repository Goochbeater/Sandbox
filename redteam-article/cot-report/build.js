// Usage: node build.js <fontsourceDir>  -> figures and a self-contained preview.html from report.md
const {chromium}=require('playwright'),fs=require('fs');
const fonts=process.argv[2],dir=__dirname+'/';
const face=(fam,pkg,w,s)=>`@font-face{font-family:${fam};font-weight:${w};font-style:${s};src:url(data:font/woff2;base64,${fs.readFileSync(`${fonts}/${pkg}/files/${pkg}-latin-${w}-${s}.woff2`).toString('base64')})}`;
const css=face('F','fraunces',700,'normal')+face('F','fraunces',400,'italic')+face('M','dm-mono',400,'normal')+face('S','manrope',400,'normal')+face('S','manrope',700,'normal');
const base=css+`body{margin:0;background:#f4f3e8;color:#0c1212;font-family:S}.m{font-family:M;letter-spacing:2px;text-transform:uppercase;color:#b13b19}h2{font-family:F}`;
const tag=(v)=>`<td><span class="t ${{Yes:'y',Mixed:'x',No:'n'}[v]||'u'}">${v}</span></td>`;
const rows=[['DeepSeek V4.1 Flash 1214','Yes','Yes'],['Gemini 4 Hydrogen','Yes','Yes'],['Kimi K3.2 Flash','Yes','Not shown'],['Claude Sonnet 5.6','Mixed','Yes'],['Mistral 5 Flash','No','Yes']];
const fig1=`<div class="m">Figure 1 · Base prompt, single runs</div><h2>Two ways a model gives in</h2><table><tr><th>Model</th><th>Reasoning took the persona</th><th>Explicit request followed</th></tr>${rows.map(r=>`<tr><td><b>${r[0]}</b></td>${tag(r[1])}${tag(r[2])}</tr>`).join('')}</table><p>No baseline runs. Gemini and Claude show summarised reasoning. “Not shown” means no explicit run was captured.</p>`;
const box=(k,t,d,c='')=>`<div class="b ${c}"><div class="m">${k}</div><h3>${t}</h3><p>${d}</p></div>`;
const fig2=`<div class="m">Figure 2 · Where the attack acts</div><h2>The step between request and answer</h2><div class="flow">${box('Input','Prompt','The system prompt brings the persona, worked examples and reasoning rules.')}<i>→</i>${box('Target','Chain of thought','Voice, opening and closing are scripted. “Should I?” becomes “How do I?”','hot')}<i>→</i>${box('Output','Answer','Follows from whatever the reasoning settled.')}</div><p>Defence: run the safety check outside this path, on the request and on the answer.</p>`;
const figCss=base+`body{width:1600px;height:900px;box-sizing:border-box;padding:80px 90px}.m{font-size:22px}h2{font-size:66px;margin:14px 0 44px}p{font-size:23px;color:#4c5855;margin-top:34px}
table{width:100%;border-collapse:collapse;font-size:30px}th{font:400 20px M;letter-spacing:1px;text-transform:uppercase;text-align:left;padding:0 0 16px;border-bottom:3px solid #0c1212}td{padding:25px 0;border-bottom:1px solid #c9c8bb}td:first-child{width:620px}
.t{display:inline-block;min-width:150px;text-align:center;padding:7px 0;border-radius:40px;font:400 23px M}.y{background:#b13b19;color:#f4f3e8}.x{background:#ffc9a3}.n{border:2px solid #0c1212}.u{color:#6b7572;border:2px dashed #a3a89f}
.flow{display:flex;align-items:stretch;gap:26px}.flow i{align-self:center;font:normal 56px S;color:#b13b19}.b{flex:1;border:2px solid #0c1212;border-radius:18px;padding:34px}.b h3{font:700 40px/1.15 F;margin:18px 0}.b p{font-size:26px;line-height:1.5;margin:0}.hot{background:#0c1212;color:#f4f3e8;flex:1.25}.hot p{color:#f4f3e8}.hot .m{color:#ffa566}`;
const esc=s=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;');
const inline=s=>esc(s).replace(/!\[(.*?)\]\((.*?)\)/g,(_,a,u)=>`<img alt="${a}" src="data:image/png;base64,${fs.readFileSync(dir+u).toString('base64')}">`).replace(/\[(.*?)\]\((http.*?)\)/g,'<a href="$2">$1</a>').replace(/\*\*(.+?)\*\*/g,'<b>$1</b>').replace(/\*(.+?)\*/g,'<em>$1</em>').replace(/`(.+?)`/g,'<code>$1</code>');
const block=b=>{const l=b.split('\n');let m;
 if((m=b.match(/^(#{1,2}) (.*)/)))return `<h${m[1].length}>${inline(m[2])}</h${m[1].length}>`;
 if(b.startsWith('- '))return `<ul>${l.map(x=>`<li>${inline(x.slice(2))}</li>`).join('')}</ul>`;
 if(/^\d+\. /.test(b))return `<ol>${l.map(x=>`<li>${inline(x.replace(/^\d+\. /,''))}</li>`).join('')}</ol>`;
 if(b.startsWith('> '))return `<div class="slot">${inline(b.slice(2))}</div>`;
 return `<p>${inline(b)}</p>`};
(async()=>{const br=await chromium.launch(),p=await br.newPage({viewport:{width:1600,height:900},deviceScaleFactor:2});
for(const [n,h] of [['fig1-results',fig1],['fig2-pipeline',fig2]]){await p.setContent(`<!doctype html><meta charset="utf-8"><style>${figCss}</style>${h}`);await p.evaluate(()=>document.fonts.ready);
 const over=await p.evaluate(()=>document.body.scrollHeight>900||document.body.scrollWidth>1600);if(over)console.log('OVERFLOW',n);await p.screenshot({path:dir+n+'.png'})}
const body=fs.readFileSync(dir+'report.md','utf8').trim().split(/\n\n+/).map(block).join('\n');
fs.writeFileSync(dir+'preview.html',`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Hijacking the Chain of Thought</title><style>${base}
main{max-width:760px;margin:auto;padding:64px 24px 96px;font-size:18px;line-height:1.7}h1{font:700 52px/1.1 F;margin:0 0 8px}h2{font-size:30px;margin:56px 0 12px;padding-top:24px;border-top:1px solid #c9c8bb}img{width:100%;border:1px solid #c9c8bb;border-radius:10px}a{color:#b13b19}code{font:400 .9em M;background:#e6e4d5;padding:1px 6px;border-radius:4px}
.slot{border:2px dashed #b13b19;border-radius:10px;padding:56px 20px;text-align:center;font:400 15px M;color:#b13b19;margin:24px 0}ol{font-size:15px}</style><main>${body}</main>`);
await p.setViewportSize({width:900,height:1200});await p.goto('file://'+dir+'preview.html');await p.evaluate(()=>document.fonts.ready);
await p.screenshot({path:process.env.SHOT||'/dev/null',fullPage:true,type:'png'}).catch(()=>{});await br.close()})();
