const http = require('http'), fs = require('fs'), path = require('path');
const { spawn } = require('child_process');
const { WebSocketServer } = require('ws');
const PASSWORD = process.env.APP_PASSWORD;
if (!PASSWORD) { console.error('APP_PASSWORD set korun'); process.exit(1); }

const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  fs.createReadStream(path.join(__dirname, 'public/index.html')).pipe(res);
});
const wss = new WebSocketServer({ server, maxPayload: 8e6 });
let busy = false;

wss.on('connection', ws => {
  let ff = null;
  const say = (type, text) => ws.readyState === 1 && ws.send(JSON.stringify({ type, text }));
  const fail = text => { say('error', text); ws.close(); };

  ws.on('message', (data, isBinary) => {
    if (isBinary) { if (ff && ff.stdin.writable) ff.stdin.write(data); return; }
    if (ff) return;
    let c; try { c = JSON.parse(data); } catch { return fail('Bad request'); }
    if (c.password !== PASSWORD) return fail('Password vul');
    if (busy) return fail('Arekta live already cholche');
    const clean = k => (typeof k === 'string' ? k.trim() : '');
    const yt = clean(c.youtube), fb = clean(c.facebook);
    if ([yt, fb].some(k => /[\s|\[\]\\']/.test(k))) return fail('Stream key thik nei');
    const out = [];
    if (yt) out.push('[f=flv:onfail=ignore]rtmp://a.rtmp.youtube.com/live2/' + yt);
    if (fb) out.push('[f=flv:onfail=ignore]rtmps://live-api-s.facebook.com:443/rtmp/' + fb);
    if (!out.length) return fail('Kompokkhe ekta stream key din');

    busy = true;
    ff = spawn('ffmpeg', ['-loglevel', 'error', '-i', 'pipe:0', '-map', '0:v', '-map', '0:a',
      '-c:v', 'libx264', '-preset', 'veryfast', '-tune', 'zerolatency', '-pix_fmt', 'yuv420p',
      '-r', '30', '-g', '60', '-b:v', '3000k', '-maxrate', '3000k', '-bufsize', '6000k',
      '-c:a', 'aac', '-b:a', '128k', '-ar', '44100', '-flags', '+global_header',
      '-f', 'tee', out.join('|')]);
    ff.stdin.on('error', () => {});
    ff.stderr.on('data', d => {
      let msg = d.toString();
      [yt, fb].filter(Boolean).forEach(k => { msg = msg.split(k).join('***'); });
      console.log(msg); say('log', msg.slice(0, 200));
    });
    ff.on('error', () => fail('Server-e ffmpeg nei'));
    ff.on('close', () => { busy = false; fail('Stream bondho hoyeche'); });
    say('ready');
  });

  ws.on('close', () => {
    if (!ff) return;
    const p = ff;
    p.stdin.end();
    setTimeout(() => p.kill('SIGKILL'), 5000);
  });
});
server.listen(process.env.PORT || 3000);
