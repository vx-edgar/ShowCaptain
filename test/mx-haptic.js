'use strict';
// MX Master 4 haptics: a pretend Haptic Web Plugin (HTTPS + WebSocket on 127.0.0.1, certificate for local.jmw.nz) checks that
// Show Captain connects, sends one masked byte per tap with the right tap style, limits fast ticks, and stops when switched off.
// Run: node test/mx-haptic.js   (needs openssl to make a throwaway certificate)
const tls = require('tls'), crypto = require('crypto'), fs = require('fs'), os = require('os'), path = require('path');
const { execFileSync } = require('child_process');
const assert = require('assert');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mxh-'));
const key = path.join(dir, 'k.pem'), crt = path.join(dir, 'c.pem');
execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', crt, '-days', '2', '-subj', '/CN=local.jmw.nz', '-addext', 'subjectAltName=DNS:local.jmw.nz'], { stdio: 'ignore' });

const got = [];
let conns = 0;
const srv = tls.createServer({ key: fs.readFileSync(key), cert: fs.readFileSync(crt) }, (s) => {
  conns++;
  let buf = Buffer.alloc(0), up = false;
  s.on('data', (d) => {
    buf = Buffer.concat([buf, d]);
    if (!up) {
      const e = buf.indexOf('\r\n\r\n'); if (e < 0) return;
      const head = buf.slice(0, e).toString();
      assert(/^GET \/ws HTTP\/1\.1/.test(head), 'asks for /ws');
      const k = /Sec-WebSocket-Key: (.+)/i.exec(head)[1].trim();
      const acc = crypto.createHash('sha1').update(k + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
      s.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${acc}\r\n\r\n`);
      up = true; buf = buf.slice(e + 4);
    }
    while (buf.length >= 7) {               // binary, masked, 1-byte frames
      assert.strictEqual(buf[0], 0x82); assert.strictEqual(buf[1], 0x81);
      got.push(buf[6] ^ buf[2]); buf = buf.slice(7);
    }
  });
  s.on('error', () => {});
});

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
srv.listen(0, '127.0.0.1', async () => {
  const mxh = require('../mxhaptic');
  mxh._test({ port: srv.address().port, ca: fs.readFileSync(crt) });
  const seen = [];
  mxh.onStatus((s) => seen.push(s));
  assert.strictEqual(mxh.tap('tap'), false, 'off: nothing sent');
  mxh.setEnabled(true);
  await wait(400);
  assert.strictEqual(mxh.status().status, 'ok', 'connected');
  mxh.tap('tap'); await wait(30);
  mxh.tap('go'); await wait(30);
  mxh.tap('mode'); await wait(30);
  mxh.tap('snap'); await wait(30);
  mxh.tap('nonsense'); await wait(30);            // unknown kinds play the normal tap
  for (let i = 0; i < 10; i++) mxh.tap('tick');   // 10 ticks in a burst: only the first gets through (45 ms apart at most)
  await wait(60); mxh.tap('tick');
  await wait(100);
  const W = mxh._wave;
  assert.deepStrictEqual(got, [W.tap, W.go, W.mode, W.snap, W.tap, W.tick, W.tick], 'tap styles: ' + JSON.stringify(got));
  mxh.setEnabled(false);
  assert.strictEqual(mxh.status().status, 'off');
  await wait(60);
  assert.strictEqual(mxh.tap('go'), false, 'off again: nothing sent');
  assert.strictEqual(conns, 1, 'one connection kept open');
  // the plugin isn't running: status says so, and nothing throws
  srv.close();
  mxh._test({ port: 1 });
  mxh.setEnabled(true); mxh.tap('tap'); await wait(300);
  assert.strictEqual(mxh.status().status, 'missing', 'plugin not found');
  mxh.setEnabled(false);
  console.log('mx-haptic: ok', JSON.stringify(got), seen.join(' > '));
  fs.rmSync(dir, { recursive: true, force: true });
  process.exit(0);
});
setTimeout(() => { console.error('mx-haptic: timed out'); process.exit(1); }, 8000).unref();
