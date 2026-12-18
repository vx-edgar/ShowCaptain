'use strict';
// Lawo consoles (mc², diamond, crystal, sapphire, ruby) speak Ember+ (Lawo's open protocol, github.com/Lawo/ember-plus).
// Used by the "ember" command step (runs in the main process): connect, find one parameter by its path, write one value, disconnect.
// Library: emberplus-connection (MIT, made for Sofie; tested by its authors with Lawo Ruby, R3lay and MxGUI). Not tried on a real console yet.
// The path is the one shown in a tree viewer such as Ember+ Viewer: numbers "1.2.3" or names "Console.Faders.Fader 1.Position".
const { EmberClient } = require('emberplus-connection');

// "-6.5" -> number, "true" / "false" -> boolean, anything else stays text
function parseValue(text) {
  const t = String(text ?? '').trim();
  if (/^(true|false)$/i.test(t)) return t.toLowerCase() === 'true';
  if (t !== '' && Number.isFinite(Number(t))) return Number(t);
  return t;
}

async function send(host, port, path, value, timeoutMs) {
  const limit = Math.max(1000, Number(timeoutMs) || 5000);
  const client = new EmberClient(host, port);
  client.on('error', () => { /* connection errors surface through the timeout below */ });
  let timer;
  const fail = new Promise((_, rej) => { timer = setTimeout(() => rej(new Error(`no answer from ${host}:${port} (Ember+) within ${limit / 1000} s`)), limit); });
  try {
    return await Promise.race([fail, (async () => {
      const c = await client.connect();
      if (c instanceof Error) throw c;
      await (await client.getDirectory(client.tree)).response;      // the library only knows the tree after the root has been read
      const node = await client.getElementByPath(String(path).trim());
      if (!node) throw new Error(`Ember+ path "${path}" not found on ${host}:${port}`);
      const v = parseValue(value);
      const r = await client.setValue(node, v);
      await r.response;
      return { ok: true, info: `${path} = ${JSON.stringify(v)} → ${host}:${port}` };
    })()]);
  } finally {
    clearTimeout(timer);
    try { client.discard(); } catch (_) { /* */ }
  }
}

module.exports = { send, parseValue };
