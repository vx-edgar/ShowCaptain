'use strict';
const assert = require('assert');
const { parseTag, pickNewer } = require('../updater.js');
const P = 'https://github.com/vx-edgar/ShowCaptain/releases/';
const rel = (tag, extra) => Object.assign({ tag_name: tag, html_url: P + 'tag/' + tag, assets: [{ name: 'Show-Captain-Setup-1.7.19.exe', browser_download_url: P + 'download/' + tag + '/Show-Captain-Setup-1.7.19.exe', size: 5, digest: 'sha256:' + 'a'.repeat(64) }] }, extra);
assert.deepStrictEqual(parseTag('build-1.7.18-full-126').run, 126);
assert.strictEqual(parseTag('build-1.7.18-panel-126'), null);
const cur = { version: '1.7.18', run: 126 };
assert.strictEqual(pickNewer([rel('build-1.7.18-full-126')], cur), null, 'same build');
assert.strictEqual(pickNewer([rel('build-1.7.18-full-115')], cur), null, 'older build');
assert.strictEqual(pickNewer([rel('build-1.7.19-panel-130')], cur), null, 'test builds are ignored');
assert.strictEqual(pickNewer([rel('build-1.7.19-full-130', { draft: true })], cur), null, 'drafts are ignored');
assert.strictEqual(pickNewer([rel('build-1.7.19-full-130', { html_url: 'https://evil.example/x' })], cur), null, 'foreign page address refused');
assert.strictEqual(pickNewer([rel('build-1.7.18-full-127')], cur).run, 127, 'same version, newer build');
const n = pickNewer([rel('build-1.7.19-full-130'), rel('build-1.7.20-full-140'), rel('build-1.7.19-full-131')], cur);
assert.strictEqual(n.version, '1.7.20'); assert.ok(n.setup && n.setup.sha256.length === 64);
assert.strictEqual(pickNewer([rel('build-1.7.19-full-130', { assets: [{ name: 'Show-Captain-Setup-1.7.19.exe', browser_download_url: 'https://evil.example/a.exe' }] })], cur).setup, null, 'foreign download address refused');
assert.strictEqual(pickNewer([rel('build-1.8.0-full-1')], { version: '1.7.18', run: 0 }).version, '1.8.0');
console.log('updater tests ok');

// download(): checksum and size are enforced (local server, Node's own fetch)
(async () => {
  const http = require('http'), crypto = require('crypto'), os = require('os'), fs = require('fs'), path = require('path');
  const { download } = require('../updater.js');
  const body = Buffer.from('x'.repeat(100000));
  const srv = http.createServer((q, r) => { r.setHeader('content-length', body.length); r.end(body); }).listen(0);
  const url = 'http://127.0.0.1:' + srv.address().port + '/a.exe', dir = fs.mkdtempSync(path.join(os.tmpdir(), 'upd-'));
  const sha = crypto.createHash('sha256').update(body).digest('hex');
  let last = 0;
  const f = await download(fetch, { name: 'a.exe', url, size: body.length, sha256: sha }, dir, (p) => { last = p; });
  assert.ok(fs.existsSync(f) && last === 1, 'good download kept');
  await assert.rejects(download(fetch, { name: 'b.exe', url, size: body.length, sha256: 'b'.repeat(64) }, dir), /checksum/);
  assert.ok(!fs.existsSync(path.join(dir, 'b.exe')) && !fs.existsSync(path.join(dir, 'b.exe.part')), 'bad download removed');
  srv.close(); console.log('download tests ok');
})().catch((e) => { console.error(e); process.exit(1); });
// renumbering back to 1.0.1: the run number decides when the copy knows its own run
assert.strictEqual(pickNewer([rel('build-1.0.1-full-147')], { version: '1.7.23', run: 146 }).version, '1.0.1', '1.0.1 after 1.7.23 is offered by run number');
assert.strictEqual(pickNewer([rel('build-1.7.23-full-146')], { version: '1.0.1', run: 147 }), null, 'older run is not offered to 1.0.1');
assert.strictEqual(pickNewer([rel('build-1.0.1-full-147'), rel('build-1.0.2-full-150')], { version: '1.7.23', run: 146 }).run, 150, 'newest run wins');
console.log('renumbering ok');
