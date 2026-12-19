'use strict';
// Companion module host (companion.js): starts a real module built on @companion-module/base 1.15 (test/fixtures/companion-mod),
// reads its config fields, actions and presets, changes its config, runs an action, and checks refusal / failure paths.
// Run with plain Node: node test/companion.js
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const comp = require('../companion.js');

const fixture = path.join(__dirname, 'fixtures', 'companion-mod');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-comp-'));
const mod = path.join(tmp, 'mod');
fs.cpSync(fixture, mod, { recursive: true });
fs.symlinkSync(path.join(__dirname, '..', 'node_modules'), path.join(mod, 'node_modules'), 'junction');      // the module finds @companion-module/base here
const out = path.join(tmp, 'out.txt');

const events = [];
comp.setEmitter((e) => events.push(e));
const until = async (fn, what, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { const v = fn(); if (v) return v; await new Promise((r) => setTimeout(r, 25)); } throw new Error('timed out waiting for ' + what); };

(async () => {
  // manifest + folder install
  const info = await comp.install(mod, tmp);
  assert.strictEqual(info.id, 'test-module'); assert.strictEqual(info.supported, true); assert.ok(info.entry.endsWith('main.js'));
  const empty = path.join(tmp, 'empty'); fs.mkdirSync(empty);
  await assert.rejects(comp.install(empty, tmp), /not a Companion module/);
  const v2 = path.join(tmp, 'v2'); fs.mkdirSync(path.join(v2, 'companion'), { recursive: true }); fs.writeFileSync(path.join(v2, 'main.js'), '');
  fs.writeFileSync(path.join(v2, 'companion', 'manifest.json'), JSON.stringify({ id: 'x', name: 'X', runtime: { api: 'nodejs-ipc', apiVersion: '3.0.0', entrypoint: '../main.js' } }));
  const i2 = comp.readManifest(v2); assert.strictEqual(i2.supported, false); assert.ok(/3\.0\.0/.test(i2.why));

  // "0.0.0" (a module used from its source folder): the version comes from the module library inside it
  const dev = path.join(tmp, 'dev'); fs.cpSync(mod, dev, { recursive: true, filter: (f) => path.basename(f) !== 'node_modules' }); fs.symlinkSync(path.join(__dirname, '..', 'node_modules'), path.join(dev, 'node_modules'), 'junction'); const mf = path.join(dev, 'companion', 'manifest.json');
  fs.writeFileSync(mf, fs.readFileSync(mf, 'utf8').replace('"1.15.1"', '"0.0.0"'));
  const d0 = comp.readManifest(dev); assert.strictEqual(d0.supported, true); assert.strictEqual(d0.apiVersion, '1.15.1');
  const nm = path.join(dev, 'node_modules'); try { fs.unlinkSync(nm); } catch (_) { fs.rmdirSync(nm); }      // a symlink on Linux/Mac, a junction on Windows
   assert.strictEqual(comp.readManifest(dev).supported, false); assert.ok(/yarn install/.test(comp.readManifest(dev).why));

  // start with no config: module defaults come back, status asks for config
  const spec = { id: 'c1', label: 'Test 1', on: true, mod: info, config: {}, secrets: {}, upIdx: undefined };
  await comp.sync([spec]);
  await until(() => comp.snapshot().c1 && comp.snapshot().c1.state === 'running', 'running');
  await until(() => comp.snapshot().c1.fields.length, 'fields');      // the module's settings arrive a moment after it starts running
  let s = comp.snapshot().c1;
  assert.deepStrictEqual(s.fields.map((f) => f.id), ['out', 'label']);
  await until(() => comp.snapshot().c1.actions.length, 'actions');
  s = comp.snapshot().c1;
  assert.strictEqual(s.actions[0].id, 'say'); assert.strictEqual(s.actions[0].options[1].type, 'number');
  assert.strictEqual(s.presets.length, 3); assert.deepStrictEqual(s.presets[0].acts, [{ actionId: 'say', options: { text: 'hello', n: 2 }, delay: 100 }]);
  assert.deepStrictEqual(s.presets[1].acts, [{ actionId: 'say', options: { text: 'late', n: 1 }, delay: 500 }]);      // actions held under a delay number
  assert.deepStrictEqual(s.presets[2].acts, []);                                                                       // release-only preset: nothing to run on press
  assert.strictEqual(s.presets[0].category, 'Greetings');
  assert.strictEqual(s.status.status, 'bad_config');
  assert.deepStrictEqual(s.config, { out: '', label: 'one' });                                  // defaults the module made on its first start
  assert.ok(events.some((e) => e.kind === 'config' && e.upIdx === -1));

  // config change reaches the module without a restart
  await comp.sync([Object.assign({}, spec, { config: { out, label: 'two' } })]);
  await until(() => comp.snapshot().c1.status.status === 'ok', 'status ok after config');

  // run an action
  let r = await comp.run({ conn: 'c1', act: 'say', opts: { text: 'go', n: 5 }, timeout: 4000 });
  assert.deepStrictEqual(r, { ok: true, info: 'Say → Test 1' });
  assert.deepStrictEqual(fs.readFileSync(out, 'utf8').trim().split('\n').map(JSON.parse), [{ label: 'two', text: 'go', n: 5 }]);
  r = await comp.run({ conn: 'c1', act: 'say', opts: { text: 'fail' } });
  assert.strictEqual(r.ok, false); assert.ok(/boom/.test(r.info));
  r = await comp.run({ conn: 'c1', act: 'nope', opts: {} });
  assert.strictEqual(r.ok, false); assert.ok(/not found/i.test(r.info));
  r = await comp.run({ conn: 'zzz', act: 'say' });
  assert.strictEqual(r.ok, false);

  // switched off -> process gone; on again -> new process
  const upIdx = comp.snapshot().c1.upIdx; assert.strictEqual(upIdx, -1);      // the app keeps this number with the connection
  await comp.sync([Object.assign({}, spec, { on: false })]);
  assert.strictEqual(comp.snapshot().c1, undefined);
  await comp.sync([Object.assign({}, spec, { config: { out, label: 'two' }, upIdx })]);
  await until(() => comp.snapshot().c1 && comp.snapshot().c1.state === 'running' && comp.snapshot().c1.status.status === 'ok', 'running again');
  comp.stopAll();
  console.log('companion: all checks passed');
  fs.rmSync(tmp, { recursive: true, force: true });
  process.exit(0);
})().catch((e) => { console.error(e); comp.stopAll(); process.exit(1); });
