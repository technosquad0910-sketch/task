const {chromium}=require('/opt/node-tools/node_modules/playwright');
const http=require('http'),fs=require('fs'),path=require('path'),{spawn}=require('child_process');
const [,, ep, lang, mode, port0, only, frac] = process.argv; const DIR='work3/ep'+ep+'_'+lang;
const W=720,H=1280,FPS=24,PORT=+port0||8130;
const data=JSON.parse(fs.readFileSync(path.join(__dirname,DIR+'/shots.json')));
const mime={'.js':'text/javascript','.mjs':'text/javascript','.html':'text/html'};
const srv=http.createServer((q,res)=>{const p=path.join(__dirname,decodeURIComponent(q.url.split('?')[0]));fs.readFile(p,(e,d)=>{if(e){res.writeHead(404);res.end();return;}res.writeHead(200,{'Content-Type':mime[path.extname(p)]||'application/octet-stream'});res.end(d);});}).listen(PORT,async()=>{
 const b=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
 const pg=await b.newPage({viewport:{width:W,height:H}});
 pg.on('console',m=>{const t=m.text();if(!/GPU stall|GL Driver/.test(t))console.log('console',t)});pg.on('pageerror',e=>console.log('PAGEERR',e.message));
 await pg.goto(`http://localhost:${PORT}/scene2.html?w=${W}&h=${H}&ep=${ep}&lang=${lang}`);
 await pg.evaluate(d=>window.init(d),data);
 if(mode==='still'){
  fs.mkdirSync(''+DIR+'/still',{recursive:true}); const ids=only&&only!=='all'?only.split(',').map(Number):null;
  for(const s of data.shots){ if(ids&&!ids.includes(s.id))continue; const T=s.start+s.dur*(+frac||.5);
   try{ await pg.evaluate(T=>window.draw(T),T);}catch(e){console.log('ERR shot',s.id,e.message.slice(0,200));continue;}
   await pg.screenshot({path:`${DIR}/still/${String(s.id).padStart(2,'0')}.jpg`,type:'jpeg',quality:85}); }
 } else {
  const out=DIR+'/video.mp4';
  const ff=spawn('ffmpeg',['-y','-loglevel','error','-f','image2pipe','-framerate',String(FPS),'-c:v','mjpeg','-i','-','-c:v','libx264','-preset','veryfast','-crf','19','-pix_fmt','yuv420p',out],{stdio:['pipe','inherit','inherit']});
  const n=Math.ceil(data.total*FPS); const t0=Date.now();
  for(let i=0;i<n;i++){ await pg.evaluate(T=>window.draw(T),i/FPS); const buf=await pg.screenshot({type:'jpeg',quality:92}); if(!ff.stdin.write(buf)) await new Promise(r=>ff.stdin.once('drain',r)); if(i%200===0)console.log(i,'/',n,((Date.now()-t0)/1000|0)+'s'); }
  ff.stdin.end(); await new Promise(r=>ff.on('close',r));
 }
 await b.close();srv.close();process.exit(0);
});
