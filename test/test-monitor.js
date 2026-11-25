'use strict';
// Monitor pane checks against fake devices on localhost:  node test/test-monitor.js
const net = require('net');
const http = require('http');
const assert = require('assert');
const { checkDevices } = require('../monitor.js');

const servers = [];
const tcp = (port, onConn) => new Promise((r) => { const s = net.createServer(onConn).listen(port, '127.0.0.1', r); servers.push(s); });
const web = (port, fn) => new Promise((r) => { const s = http.createServer(fn).listen(port, '127.0.0.1', r); servers.push(s); });

(async () => {
  // WO6 director on 3040
  await tcp(3040, (c) => { c.on('data', (d) => { if (/ping/.test(d)) c.write('Ready "7.2.1" "WATCHOUT" "Windows" true\r\nReply\r\n'); }); });
  // PJLink, no password, on 14352
  await tcp(14352, (c) => { c.write('PJLINK 0\r'); c.on('data', (d) => { if (/POWR/.test(d)) c.write('%1POWR=1\r'); }); });
  // PJLink with password, on 14353
  await tcp(14353, (c) => { c.write('PJLINK 1 498e4a67\r'); c.on('data', () => c.write('%1POWR=0\r')); });
  // Resolume web server
  await web(18080, (q, res) => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ name: 'Arena', major: 7, minor: 21, micro: 0 })); });

  const r = await checkDevices([
    { key: 'a', kind: 'wodir', ip: '127.0.0.1', proto: 'wo6' },
    { key: 'b', kind: 'pj', ip: '127.0.0.1', port: 14352 },
    { key: 'c', kind: 'pj', ip: '127.0.0.1', port: 14353 },
    { key: 'd', kind: 'pj', ip: '127.0.0.1', port: 14353, password: 'secret' },
    { key: 'e', kind: 'respc', ip: '127.0.0.1', port: 7000, webPort: 18080 },
    { key: 'f', kind: 'respc', ip: '127.0.0.1', port: 7000, webPort: 18081 },
    { key: 'g', kind: 'wodir', ip: '127.0.0.1', proto: 'http' },
    { key: 'h', kind: 'pj', ip: '' },
    { key: 'i', kind: 'pj', ip: '-t' }
  ], 800);
  const by = Object.fromEntries(r.map((x) => [x.key, x]));
  for (const x of r) console.log(x.key, x.net, x.cmd, x.fb, x.detail);
  const is = (k, net, cmd, fb) => assert.deepStrictEqual([by[k].net, by[k].cmd, by[k].fb], [net, cmd, fb], k + ': ' + by[k].detail);
  is('a', true, true, true); assert.match(by.a.detail, /7\.2\.1/);
  is('b', true, true, true); assert.match(by.b.detail, /power on/);
  is('c', true, false, true); assert.match(by.c.detail, /password/);
  is('d', true, true, true); assert.match(by.d.detail, /standby/);
  is('e', true, true, true); assert.match(by.e.detail, /Arena 7\.21\.0/);
  is('f', true, null, false);                               // refused web port still proves the PC is up; OSC can't be confirmed
  is('g', true, false, false);                              // 3019 refused
  is('h', false, false, false);
  is('i', false, false, false); assert.match(by.i.detail, /valid/);
  console.log('monitor checks: all ok');
  servers.forEach((s) => s.close());
})().catch((e) => { console.error(e); process.exit(1); });
