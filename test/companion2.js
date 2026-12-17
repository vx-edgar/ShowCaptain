'use strict';
// Companion module API 2.x: companion.js runs a fake 2.x module (test/fixtures/companion-mod2) through companion2-host.mjs
// and reads its config fields, actions and presets, changes its config, runs an action and stops it.
// Run with plain Node: node test/companion2.js
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const comp = require('../companion.js');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-comp2-'));
const mod = path.join(tmp, 'mod');
fs.cpSync(path.join(__dirname, 'fixtures', 'companion-mod2'), mod, { recursive: true });
// the module finds @companion-module/base 2.x (the copy that comes with @companion-module/host)
fs.mkdirSync(path.join(mod, 'node_modules', '@companion-module'), { recursive: true });
fs.symlinkSync(path.join(__dirname, '..', 'node_modules', '@companion-module', 'host', 'node_modules', '@companion-module', 'base'), path.join(mod, 'node_modules', '@companion-module', 'base'), 'junction');
const out = path.join(tmp, 'out.txt');
comp.setEmitter(() => {});
const until = async (fn, what, ms = 10000) => { const t = Date.now(); while (Date.now() - t < ms) { const v = fn(); if (v) return v; await new Promise((r) => setTimeout(r, 25)); } throw new Error('timed out waiting for ' + what + ' ' + JSON.stringify(comp.snapshot())); };

(async () => {
  const info = await comp.install(mod, tmp);
  assert.strictEqual(info.supported, true); assert.strictEqual(info.api2, true);
  const spec = { id: 'c2', label: 'Two', on: true, mod: info, config: {}, secrets: {} };
  await comp.sync([spec]);
  await until(() => comp.snapshot().c2 && comp.snapshot().c2.state === 'running', 'running');
  await until(() => comp.snapshot().c2.actions.length && comp.snapshot().c2.presets.length, 'actions + presets');
  let s = comp.snapshot().c2;
  assert.deepStrictEqual(s.fields.map((f) => f.id), ['out', 'label']);
  assert.strictEqual(s.actions[0].id, 'say');
  const hello = s.presets.find((p) => p.name === 'Hello'), two = s.presets.find((p) => p.name === 'Two');
  assert.strictEqual(hello.category, 'Greetings');
  assert.deepStrictEqual(hello.acts, [{ actionId: 'say', options: { text: 'hello', n: 2 }, delay: 100 }]);   // expression wrapper unwrapped, internal: dropped
  assert.strictEqual(two.category, 'Greetings · Two');
  assert.deepStrictEqual(two.acts.map((a) => a.delay), [0, 300]);
  await until(() => comp.snapshot().c2.status.status === 'bad_config', 'bad_config');

  await comp.sync([Object.assign({}, spec, { config: { out, label: 'two' } })]);
  await until(() => comp.snapshot().c2.status.status === 'ok', 'status ok after config');
  let r = await comp.run({ conn: 'c2', act: 'say', opts: { text: 'go', n: 5 }, timeout: 4000 });
  assert.strictEqual(r.ok, true, JSON.stringify(r));
  assert.deepStrictEqual(fs.readFileSync(out, 'utf8').trim().split('\n').map(JSON.parse), [{ label: 'two', text: 'go', n: 5 }]);
  r = await comp.run({ conn: 'c2', act: 'say', opts: { text: 'fail' } });
  assert.strictEqual(r.ok, false); assert.ok(/boom/.test(r.info), r.info);

  await comp.sync([]);
  await until(() => !comp.snapshot().c2, 'stopped');
  console.log('companion2 OK');
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
