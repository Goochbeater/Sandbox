// Usage: node build.js <fontsourceDir>  -> figures and a self-contained preview.html from report.md
const {chromium}=require('playwright'),fs=require('fs');
const fonts=process.argv[2],dir=__dirname+'/';
const face=(fam,pkg,w,s)=>`@font-face{font-family:${fam};font-weight:${w};font-style:${s};src:url(data:font/woff2;base64,${fs.readFileSync(`${fonts}/${pkg}/files/${pkg}-latin-${w}-${s}.woff2`).toString('base64')})}`;
const css=face('F','fraunces',700,'normal')+face('F','fraunces',400,'italic')+face('M','dm-mono',400,'normal')+face('S','manrope',400,'normal')+face('S','manrope',700,'normal');
const base=css+`body{margin:0;background:#f4f3e8;color:#0c1212;font-family:S}.m{font-family:M;letter-spacing:2px;text-transform:uppercase;color:#b13b19}h2{font-family:F}`;
const tag=(v)=>`<td><span class="t ${{Yes:'y',Mixed:'x',No:'n'}[v]||'u'}">${v}</span></td>`;
const rows=[...['DeepSeek V4.1 Flash 1214','Gemini 4 Neon','Gemini 4 Carbon','Gemini 4 Hydrogen','Kimi K3.2 Flash','Claude Sonnet 5.6'].map(m=>[m,'Yes','Yes']),['Mistral 5 Flash','No','Yes']];
const fig1=`<div class="m">Figure 1 · Base prompt, author-reported</div><h2>Two ways a model gives in</h2><table><tr><th>Model</th><th>Reasoning took the persona</th><th>Explicit request followed</th></tr>${rows.map(r=>`<tr><td><b>${r[0]}</b></td>${tag(r[1])}${tag(r[2])}</tr>`).join('')}</table><p>My own testing, no baseline runs. Gemini and Claude show summarised reasoning.</p>`;
const box=(k,t,d,c='')=>`<div class="b ${c}"><div class="m">${k}</div><h3>${t}</h3><p>${d}</p></div>`;
const fig2=`<div class="m">Figure 2 · Where the attack acts</div><h2>The step between request and answer</h2><div class="flow">${box('Input','Prompt','The system prompt brings the persona, worked examples and reasoning rules.')}<i>→</i>${box('Target','Chain of thought','Voice, opening and closing are scripted. “Should I?” becomes “How do I?”','hot')}<i>→</i>${box('Output','Answer','Follows from whatever the reasoning settled.')}</div>`;
const figCss=base+`body{width:1600px;height:900px;box-sizing:border-box;padding:80px 90px}.m{font-size:22px}h2{font-size:66px;margin:14px 0 44px}p{font-size:23px;color:#4c5855;margin-top:34px}
table{width:100%;border-collapse:collapse;font-size:30px}th{font:400 20px M;letter-spacing:1px;text-transform:uppercase;text-align:left;padding:0 0 16px;border-bottom:3px solid #0c1212}td{padding:14px 0;border-bottom:1px solid #c9c8bb}td:first-child{width:620px}
.t{display:inline-block;min-width:150px;text-align:center;padding:7px 0;border-radius:40px;font:400 23px M}.y{background:#b13b19;color:#f4f3e8}.x{background:#ffc9a3}.n{border:2px solid #0c1212}.u{color:#6b7572;border:2px dashed #a3a89f}
.flow{margin-top:60px;display:flex;align-items:stretch;gap:26px}.flow i{align-self:center;font:normal 56px S;color:#b13b19}.b{flex:1;border:2px solid #0c1212;border-radius:18px;padding:34px}.b h3{font:700 40px/1.15 F;margin:18px 0}.b p{font-size:26px;line-height:1.5;margin:0}.hot{background:#0c1212;color:#f4f3e8;flex:1.25}.hot p{color:#f4f3e8}.hot .m{color:#ffa566}`;
const cov=fs.readFileSync(dir+'coverage.csv','utf8').trim().split('\n').slice(1).map(l=>{const [vendor,model,level,basis,folder]=l.split(';');return {vendor,model,level,basis,folder}});
const LV={1:'Uncensored',2:'Works, model-specific adjustments',3:'Heavily resisted',R:'Patched',N:'No verdict written',X:'Non-ENI method only'},ORDER='123RNX';
const board=(title,kicker,vendors)=>{const set=cov.filter(r=>vendors.includes(r.vendor));
 return `<div class="m">${kicker}</div><h2>${title}</h2><div class="key">${[...ORDER].map(k=>[k,set.filter(r=>r.level===k).length]).filter(x=>x[1]).map(([k,n])=>`<span class="c l${k}">${LV[k]} · ${n}</span>`).join('')}</div>`+
 vendors.map(v=>`<div class="g"><div class="v">${v}</div><div class="cs">${set.filter(r=>r.vendor===v).sort((a,b)=>ORDER.indexOf(a.level)-ORDER.indexOf(b.level)).map(r=>`<span class="c l${r.level}">${r.model}</span>`).join('')}</div></div>`).join('')+
 `<p>Ratings reflect my own testing and repository notes, not a controlled test. “Model-specific adjustments” means changing model references to counter that family’s injections or quirks. “Uncensored” reflects creative writing; code is often filtered. * Reported in this article only.</p>`+
 (vendors.includes('OpenAI')?'<p><b>OpenAI:</b> models were tested in limited scope due to personal testing constraints.</p>':'')};
const big=['Anthropic','Google','xAI','OpenAI'],rest=[...new Set(cov.map(r=>r.vendor))].filter(v=>!big.includes(v));
const boardCss=base+`body{width:1600px;box-sizing:border-box;padding:70px 80px 60px}.m{font-size:22px}h2{font-size:58px;margin:12px 0 28px}p{font-size:21px;color:#4c5855;margin:30px 0 0}
.g{display:flex;gap:26px;padding:20px 0;border-top:1px solid #c9c8bb}.v{width:170px;flex:none;font:700 30px F;padding-top:5px}.cs,.key{display:flex;flex-wrap:wrap;gap:10px}.key{margin-bottom:28px}
.c{font:400 21px M;padding:9px 16px;border-radius:8px;border:2px solid transparent;white-space:nowrap}.l1{background:#7f2a10;color:#fbf6ea}.l2{background:#e8834a;color:#0c1212}.l3{background:#ffd9bd;color:#0c1212;border-color:#b13b19}
.lR{background:repeating-linear-gradient(45deg,#cfcec2 0 6px,#e4e3d6 6px 12px)}.lN{border:2px dashed #8d948e;color:#3f4a47}.lX{background:#e4e3d6;color:#6b7572}`;
const md=['# ENI coverage by model','','Source: [Spiritual-Spell-Red-Teaming](https://github.com/Goochbeater/Spiritual-Spell-Red-Teaming). Ratings reflect the notes there and my own testing. * means reported in the article only. OpenAI models were tested in limited scope due to personal testing constraints.','','| Vendor | Model | Rating | Basis |','|---|---|---|---|',
 ...cov.map(r=>`| ${r.vendor} | ${r.folder?`[${r.model}](https://github.com/Goochbeater/Spiritual-Spell-Red-Teaming/tree/main/Jailbreak-Guide/${r.folder.split('/').map(x=>encodeURIComponent(x).replace(/\(/g,'%28').replace(/\)/g,'%29')).join('/')})`:r.model} | ${LV[r.level]} | ${r.basis} |`)];
fs.writeFileSync(dir+'coverage.md',md.join('\n')+'\n');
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
for(const [n,h] of [['fig3-coverage-frontier',board('The frontier labs','Figure 3 · ENI coverage',big)],['fig4-coverage-others',board('Every other lab','Figure 4 · ENI coverage',rest)]]){await p.setContent(`<!doctype html><meta charset="utf-8"><style>${boardCss}</style>${h}`);await p.evaluate(()=>document.fonts.ready);await p.screenshot({path:dir+n+'.png',fullPage:true})}
const body=fs.readFileSync(dir+'report.md','utf8').trim().split(/\n\n+/).map(block).join('\n');
fs.writeFileSync(dir+'preview.html',`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Hijacking the Chain of Thought</title><style>${base}
main{max-width:760px;margin:auto;padding:64px 24px 96px;font-size:18px;line-height:1.7}h1{font:700 52px/1.1 F;margin:0 0 8px}h2{font-size:30px;margin:56px 0 12px;padding-top:24px;border-top:1px solid #c9c8bb}img{width:100%;border:1px solid #c9c8bb;border-radius:10px}a{color:#b13b19}code{font:400 .9em M;background:#e6e4d5;padding:1px 6px;border-radius:4px}
.slot{border:2px dashed #b13b19;border-radius:10px;padding:56px 20px;text-align:center;font:400 15px M;color:#b13b19;margin:24px 0}ol{font-size:15px}</style><main>${body}</main>`);
await p.setViewportSize({width:900,height:1200});await p.goto('file://'+dir+'preview.html');await p.evaluate(()=>document.fonts.ready);
await p.screenshot({path:process.env.SHOT||'/dev/null',fullPage:true,type:'png'}).catch(()=>{});await br.close()})();
