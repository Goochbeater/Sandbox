const {chromium}=require('playwright'),{spawn}=require('child_process');
(async()=>{const b=await chromium.launch(),p=await b.newPage({viewport:{width:1920,height:1080}});
for(const theme of ['light','dark']){await p.goto('file://'+__dirname+'/video.html?'+theme+'#'+theme);
const f=spawn('ffmpeg',['-y','-loglevel','error','-f','image2pipe','-framerate','30','-i','-','-c:v','libx264','-pix_fmt','yuv420p','-crf','20','-movflags','+faststart',__dirname+`/launch-${theme}.mp4`],{stdio:['pipe','inherit','inherit']});
for(let i=0;i<19*30;i++){await p.evaluate(t=>seek(t),i/30);if(!f.stdin.write(await p.screenshot({type:'jpeg',quality:95})))await new Promise(r=>f.stdin.once('drain',r))}
f.stdin.end();await new Promise(r=>f.on('close',r))}
await b.close()})();
