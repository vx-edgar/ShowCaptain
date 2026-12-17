// Runs one Bitfocus Companion connection module built for module API 2.x (Devices ▸ Companion modules).
// API 2.x modules no longer talk to their host themselves: they export their instance class (default export) and the host
// app wraps it in process. This small program is that wrapper: companion.js starts it as the child process (instead of the
// module's own file), it loads the module with the official @companion-module/host library, and it speaks the same IPC
// as an API 1.x module (register, init, getConfigFields, executeAction…), so companion.js handles both versions alike.
// Not done (same limits as 1.x): feedbacks, variables, shared UDP sockets, sending OSC through the host, template presets,
// $(variables) / expressions in preset options (the typed text goes through as it is).
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { InstanceWrapper } from '@companion-module/host';

const require = createRequire(import.meta.url);
const { _Ipc: Ipc } = require('./companion.js');
const env = process.env;
let wrapper = null;
const ipc = new Ipc({
  init: async (m) => wrapper.init(m),
  getConfigFields: async () => ({ fields: await wrapper.getConfigFields() }),
  updateConfigAndLabel: async (m) => { await wrapper.configUpdateAndLabel(m.label, m.config, m.secrets); },
  executeAction: async (m) => wrapper.executeAction(m.action, m.surfaceId),
  updateActions: async () => undefined, updateFeedbacks: async () => undefined, upgradeActionsAndFeedbacks: async () => ({ updatedActions: [], updatedFeedbacks: [] }),
  destroy: async () => { try { await wrapper.destroy(); } finally { setTimeout(() => process.exit(0), 50); } }
}, (m) => { try { if (process.connected) process.send(m); } catch (_) { /* the parent is gone */ } });
process.on('message', (m) => ipc.receive(m));
process.on('disconnect', () => process.exit(0));
const log = (level, message) => ipc.notify('log-message', { level, message: String(message) });
globalThis.COMPANION_LOGGER = (source, level, message) => log(level, (source ? `[${source}] ` : '') + message);
process.on('uncaughtException', (e) => { log('error', 'uncaught: ' + ((e && e.stack) || e)); });
process.on('unhandledRejection', (e) => { log('error', 'unhandled: ' + ((e && e.stack) || e)); });

// An option value in a 2.x preset can be { isExpression, value }: use the value as typed (expressions are not evaluated here)
const plain = (v) => (v && typeof v === 'object' && !Array.isArray(v) && 'isExpression' in v ? v.value : v);
// 2.x presets -> the 1.x shape companion.js reads: { id, name, category, steps: [{ down: [{ actionId, options, delay }] }] }.
// 2.x delays are relative to the previous action; here they are added up. Companion's own "internal:" actions are left out.
function flattenPresets(structure, presets) {
  const cat = {};
  for (const sec of Array.isArray(structure) ? structure : []) {
    for (const d of Array.isArray(sec.definitions) ? sec.definitions : []) {
      if (typeof d === 'string') { cat[d] = cat[d] || sec.name; continue; }
      if (d && d.type === 'simple' && Array.isArray(d.presets)) for (const id of d.presets) cat[id] = cat[id] || (d.name ? `${sec.name} · ${d.name}` : sec.name);
    }
  }
  return Object.entries(presets || {}).filter(([, p]) => p && Array.isArray(p.steps)).map(([id, p]) => {
    let at = 0;
    const st = p.steps.find((s) => s && Array.isArray(s.down) && s.down.length) || {};
    const down = (st.down || []).filter((a) => a && typeof a.actionId === 'string' && !a.actionId.startsWith('internal:')).map((a) => {
      at += Math.max(0, Number(a.delay) || 0);
      return { actionId: a.actionId, options: Object.fromEntries(Object.entries(a.options || {}).map(([k, v]) => [k, plain(v)])), delay: at };
    });
    return { id, name: String(p.name || id), category: cat[id] || '', steps: [{ down }] };
  });
}

const host = {
  setActionDefinitions: (actions) => ipc.notify('setActionDefinitions', { actions }),
  setPresetDefinitions: (structure, presets) => ipc.notify('setPresetDefinitions', { presets: flattenPresets(structure, presets) }),
  setVariableDefinitions: (variables) => ipc.notify('setVariableDefinitions', { variables }),
  setStatus: (status, message) => ipc.notify('set-status', { status, message }),
  saveConfig: (config, secrets) => ipc.notify('saveConfig', { config, secrets }),
  sendOSC: () => ipc.notify('send-osc', {}),
  setFeedbackDefinitions: () => {}, updateFeedbackValues: () => {}, setCompositeElementDefinitions: () => {}, setVariableValues: () => {}, setCustomVariable: () => {}, recordAction: () => {},
  sharedUdpSocketJoin: async () => { throw new Error('Shared UDP sockets are not supported by Show Captain'); },
  sharedUdpSocketLeave: async () => undefined, sharedUdpSocketSend: async () => undefined
};

try {
  const manifestPath = env.MODULE_MANIFEST, manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const entry = path.resolve(path.dirname(manifestPath), String((manifest.runtime || {}).entrypoint || '../main.js'));
  const mod = await import(pathToFileURL(entry).href);
  const Factory = typeof mod.default === 'function' ? mod.default : mod.default && typeof mod.default.default === 'function' ? mod.default.default : null;
  if (!Factory) throw new Error('the module has no default export (its instance class)');
  const upgrades = Array.isArray(mod.UpgradeScripts) ? mod.UpgradeScripts : mod.default && Array.isArray(mod.default.UpgradeScripts) ? mod.default.UpgradeScripts : [];
  wrapper = new InstanceWrapper(env.CONNECTION_ID, host, Factory, upgrades, String((manifest.runtime || {}).apiVersion || '2.0.0'));
  await ipc.call('register', { connectionId: env.CONNECTION_ID, verificationToken: env.VERIFICATION_TOKEN }, 10000);
} catch (e) {
  log('error', 'could not load the module: ' + ((e && e.stack) || e));
  setTimeout(() => process.exit(1), 100);
}
