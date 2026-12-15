'use strict';
// Device scan (devscan.js): plain Node test, fake devices on 127.0.0.x:   node test/devscan.js
const net = require('net');
const dgram = require('dgram');
const { scanDevices, classify, parseReply, ARTPOLL } = require('../devscan.js');

let failed = false;
const check = (name, ok, extra) => { console.log((ok ? '  ok  ' : 'FAIL  ') + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); if (!ok) failed = true; };

// --- ArtPoll bytes and ArtPollReply parsing
check('ArtPoll is "Art-Net\\0", opcode 0x2000 low byte first, version 14, 14 bytes', ARTPOLL.length === 14 && ARTPOLL.toString('latin1', 0, 8) === 'Art-Net\0' && ARTPOLL.readUInt16LE(8) === 0x2000 && ARTPOLL.readUInt16BE(10) === 14);
function reply() {
  const b = Buffer.alloc(239);
  b.write('Art-Net\0', 0, 'latin1'); b.writeUInt16LE(0x2100, 8); b.writeUInt16BE(0x1234, 20);
  b.write('Node A', 26, 'latin1'); b.write('Stage left DMX node', 44, 'latin1'); b.write('#0001 [0000] ok', 108, 'latin1');
  Buffer.from([1, 2, 3, 4, 5, 6]).copy(b, 201);
  return b;
}
const pr = parseReply(reply());
check('ArtPollReply fields', pr && pr.name === 'Node A' && pr.longName === 'Stage left DMX node' && pr.report === '#0001 [0000] ok' && pr.oem === '0x1234' && pr.mac === '01:02:03:04:05:06', pr);
check('short or foreign packets ignored', parseReply(Buffer.alloc(50)) === null && parseReply(Buffer.alloc(239)) === null);

// --- classification
const kinds = (o) => classify(o).map((c) => c.kind + (c.model ? ':' + c.model : '')).join();
check('3019 or 3040 = WATCHOUT director', kinds([3019]) === 'wodir' && kinds([3040, 3017]) === 'wodir');
check('3017 alone = WATCHOUT node', kinds([3017]) === 'wonode');
check('8001 beside 3017 is not NovaStar', kinds([8001, 3017]) === 'wonode' && kinds([8001]) === 'sw:nsmx');
check('each switcher / vMix port', kinds([10606]) === 'sw:lp' && kinds([9999]) === 'sw:em' && kinds([6107]) === 'sw:lwmx2' && kinds([5200]) === 'sw:nsvx' && kinds([8099]) === 'vmix');
check('nothing open = nothing', kinds([]) === '');

(async () => {
  const servers = [];
  const listen = (host, port) => new Promise((res) => { const s = net.createServer((c) => c.destroy()); s.on('error', (e) => { console.log('FAIL  cannot listen ' + host + ':' + port + ' ' + e.message); failed = true; res(); }); s.listen(port, host, () => { servers.push(s); res(); }); });
  await listen('127.0.0.2', 10606); await listen('127.0.0.3', 3019); await listen('127.0.0.3', 3040);
  await listen('127.0.0.4', 6107); await listen('127.0.0.5', 9999); await listen('127.0.0.5', 8099);
  // fake Art-Net node
  const ART = 17454;
  const node = dgram.createSocket({ type: 'udp4', reuseAddr: true });
  let polls = 0;
  node.on('message', (m, r) => { if (m.length >= 14 && m.readUInt16LE(8) === 0x2000) { polls++; node.send(reply(), ART, r.address); } });
  await new Promise((res) => node.bind(ART, '127.0.0.9', res));

  const hosts = ['127.0.0.2', '127.0.0.3', '127.0.0.4', '127.0.0.5', '127.0.0.6'];
  const R = await scanDevices({ hosts, timeout: 300, artPort: ART, artTo: ['127.0.0.9'] });
  const f = R.found.map((x) => x.ip + ' ' + x.kind + (x.model ? ':' + x.model : '')).join(' | ');
  check('finds LivePremier, director, Lightware, Event Master and vMix; empty host ignored', f === '127.0.0.2 sw:lp | 127.0.0.3 wodir | 127.0.0.4 sw:lwmx2 | 127.0.0.5 vmix | 127.0.0.5 sw:em', f);
  check('Art-Net node answered the poll', polls >= 1 && R.artnet.length === 1 && R.artnet[0].longName === 'Stage left DMX node', R.artnet);
  node.close(); servers.forEach((s) => s.close());
  console.log(failed ? '\nFAILED' : '\nall device scan checks passed');
  process.exit(failed ? 1 : 0);
})();
