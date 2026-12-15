'use strict';
// Surface page backgrounds, Text and Graphic elements, and the remote showing them:
//   xvfb-run -a npx electron --no-sandbox test/panel-graphics.js
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const http = require('http');

const PORT = 18791, PIN = '4321';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-gfx-'));
app.setPath('userData', tmp);
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({
  rateKey: '25',
  remote: { on: true, port: PORT, pin: PIN },
  fire: { items: [{ id: 'b1', kind: 'button', label: 'Go', color: '#3b8eea', x: 1, y: 1, w: 2, h: 2, actions: [] }] }
}));
process.argv.push('--panel', '--sc-test');
require('../main.js');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const check = (name, ok, extra) => { console.log((ok ? '  ok  ' : 'FAIL  ') + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); if (!ok) failed = true; };
const get = (p) => new Promise((resolve) => {
  http.get({ host: '127.0.0.1', port: PORT, path: p }, (res) => { const b = []; res.on('data', (c) => b.push(c)); res.on('end', () => resolve({ code: res.statusCode, type: res.headers['content-type'], body: Buffer.concat(b) })); }).on('error', () => resolve({ code: 0 }));
});
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100"><rect width="200" height="100" fill="#f0a020"/></svg>';

app.whenReady().then(async () => {
  await sleep(3500);
  const win = BrowserWindow.getAllWindows().find((w) => w.isVisible());
  win.setSize(1400, 860);
  const errs = [];
  win.webContents.on('console-message', (_e, level, msg) => { if (level >= 2) errs.push(msg); });
  const run = (js) => win.webContents.executeJavaScript(js);
  const shot = async (name) => { if (process.env.SHOTS) { await sleep(300); fs.writeFileSync(path.join(process.env.SHOTS, name), (await win.webContents.capturePage()).toPNG()); } };
  await run(`__sc.setPage('fire')`); await sleep(200);

  // ---- pictures of every accepted type
  const ids = await run(`(async () => {
    const cv = document.createElement('canvas'); cv.width = 320; cv.height = 180;
    const g = cv.getContext('2d'); const gr = g.createLinearGradient(0, 0, 320, 180); gr.addColorStop(0, '#203a80'); gr.addColorStop(1, '#a0306a'); g.fillStyle = gr; g.fillRect(0, 0, 320, 180);
    const out = {};
    out.png = await __sc.addMedia('bg.png', cv.toDataURL('image/png'));
    out.jpeg = await __sc.addMedia('photo.jpg', cv.toDataURL('image/jpeg'));
    out.webp = await __sc.addMedia('pic.webp', cv.toDataURL('image/webp'));
    out.svg = await __sc.addMedia('logo.svg', 'data:image/svg+xml;base64,' + btoa(${JSON.stringify(SVG)}));
    out.gif = await __sc.addMedia('x.gif', 'data:image/gif;base64,R0lGODlhAQABAAAAACw=');
    out.junk = await __sc.addMedia('bad.png', 'data:image/png;base64,AAAA');
    return out;
  })()`);
  check('PNG, JPEG, WebP and SVG pictures accepted', ids.png && ids.jpeg && ids.webp && ids.svg, ids);
  check('other types and broken files refused', ids.gif === null && ids.junk === null);
  check('picture size measured (SVG 200 × 100)', await run(`(() => { const m = __sc.S.fire.media['${ids.svg}']; return m.w === 200 && m.h === 100 && m.type === 'image/svg+xml'; })()`));

  // ---- Text element
  await run(`document.getElementById('fireAddText').click()`); await sleep(100);
  const tid = await run(`__sc.S.fire.items[__sc.S.fire.items.length - 1].id`);
  check('＋ Text adds a text element, drawn', (await run(`__sc.fireItem('${tid}').kind`)) === 'text' && (await run(`!!document.querySelector('#fireGrid .ftext[data-id="${tid}"]')`)));
  await run(`(() => { const ta = document.querySelector('#fireInsp textarea[data-ff=text]'); ta.value = 'MAIN STAGE\\nDoors 19:00'; ta.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  check('typing updates the text live and its name in the list', (await run(`document.querySelector('#fireGrid .ftext[data-id="${tid}"] .ftx').textContent`)) === 'MAIN STAGE\nDoors 19:00' && (await run(`document.querySelector('#fireList .frow[data-id="${tid}"] .fname').textContent`)) === 'MAIN STAGE');
  await run(`(() => {
    const q = (s) => document.querySelector('#fireInsp ' + s);
    q('[data-tset=bold]').click(); q('[data-tset=italic]').click(); q('[data-tset=align][data-v=right]').click(); q('[data-tset=valign][data-v=top]').click();
    const sz = q('input[data-ff=size]'); sz.value = '48'; sz.dispatchEvent(new Event('change', { bubbles: true }));
    q('[data-col="#f0a020"]').click();
    const w = q('input[data-ff=w]'); w.value = '30'; w.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
  const T = await run(`({ ...__sc.fireItem('${tid}') })`);
  check('text: bold, italic, right, top, size, colour, wide box', T.bold && T.italic && T.align === 'right' && T.valign === 'top' && T.size === 48 && T.color === '#f0a020' && T.w === 30, T);
  const cs = await run(`(() => { const el = document.querySelector('#fireGrid .ftext[data-id="${tid}"]'), s = getComputedStyle(el.querySelector('.ftx')); return { fw: s.fontWeight, fs: s.fontStyle, ta: s.textAlign, ff: s.fontFamily, col: s.color, jc: getComputedStyle(el).justifyContent, px: parseFloat(s.fontSize) }; })()`);
  check('text drawn with those styles', cs.fw === '700' && cs.fs === 'italic' && cs.ta === 'right' && cs.col === 'rgb(240, 160, 32)' && cs.jc === 'flex-start' && cs.px > 40, cs);
  // font picker: Word-style list, each font in its own face, type to search, arrows preview, Enter keeps, Esc goes back
  const typeIn = (txt) => run(`(() => { const q = document.querySelector('#fontPop .fp-q'); q.value = ${JSON.stringify(txt)}; q.dispatchEvent(new Event('input')); })()`);
  const key = (k) => run(`document.querySelector('#fontPop .fp-q').dispatchEvent(new KeyboardEvent('keydown', { key: '${k}', bubbles: true }))`);
  await run(`document.querySelector('#fireInsp [data-fa=fontpick]').click()`); await sleep(1500);
  const fp = await run(`(() => { const r = [...document.querySelectorAll('#fontPop .fp-row')]; return { n: r.length, own: r.slice(1, 6).every((x) => x.style.fontFamily.includes(x.textContent)), first: r[0] && r[0].textContent, focus: document.activeElement === document.querySelector('#fontPop .fp-q') }; })()`);
  await shot('font-picker.png');
  check('font picker opens: scrolling list, each font in its own face, search box focused', fp.n > 5 && fp.own && fp.first === 'Theme font' && fp.focus, fp);
  check('no symbol / icon fonts in the list', await run(`![...document.querySelectorAll('#fontPop .fp-row')].some((x) => /wingding|webding|symbol|dingbat|emoji|marlett/i.test(x.textContent))`));
  await typeIn('a'); await key('ArrowDown');
  const pv = await run(`(() => { const on = document.querySelector('#fontPop .fp-row.on'); return { on: on && on.textContent, ff: document.querySelector('#fireGrid .ftext[data-id="${tid}"]').style.fontFamily }; })()`);
  check('arrow keys try the font on the text', pv.on && pv.ff.includes(pv.on), pv);
  await key('Escape');
  check('Esc closes and goes back to the old font', !(await run(`!!document.getElementById('fontPop')`)) && (await run(`__sc.fireItem('${tid}').font`)) === '');
  await run(`__sc.S.fire.items.find((i) => i.id === '${tid}') && document.querySelector('#fireInsp [data-fa=fontpick]').click()`); await sleep(300);
  const target = await run(`(() => { const r = [...document.querySelectorAll('#fontPop .fp-row')].map((x) => x.textContent); return r.includes('Impact') ? 'Impact' : r[3]; })()`);
  await typeIn(target); await key('Enter');
  check('typing a name and Enter keeps it', (await run(`__sc.fireItem('${tid}').font`)) === target && !(await run(`!!document.getElementById('fontPop')`)), target);
  check('picked font goes to the top under Recently used', await run(`(() => { document.querySelector('#fireInsp [data-fa=fontpick]').click(); const sec = document.querySelector('#fontPop .fp-sec'); const r = document.querySelectorAll('#fontPop .fp-row'); const ok = !!sec && r[1].textContent === ${JSON.stringify(target)}; document.querySelector('#fontPop .fp-q').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); return ok; })()`));
  const sym = await run(`(async () => {
    const font = (enc) => { const b = new DataView(new ArrayBuffer(12 + 16 + 4 + 8)); b.setUint32(0, 0x00010000); b.setUint16(4, 1); b.setUint32(12, 0x636d6170); b.setUint32(20, 28); b.setUint16(30, 1); b.setUint16(32, 3); b.setUint16(34, enc); return { blob: async () => new Blob([b.buffer]) }; };
    return [await __sc.isSymbolFont(font(0)), await __sc.isSymbolFont(font(1))];
  })()`);
  check('symbol fonts recognised by their character map', sym[0] === true && sym[1] === false, sym);
  await run(`__sc.fireItem('${tid}').font = 'Impact'; __sc.renderFire()`);

  // ---- Graphic element: ＋ Graphic opens a file picker (simulated), wrong types refused
  await run(`(async () => {
    const cv = document.createElement('canvas'); cv.width = 400; cv.height = 100; cv.getContext('2d').fillStyle = '#3fc380'; cv.getContext('2d').fillRect(0, 0, 400, 100);
    const webp = await new Promise((r) => cv.toBlob(r, 'image/webp'));
    window.__nextFile = new File([webp], 'Company Logo.webp', { type: 'image/webp' });
    HTMLInputElement.prototype.click = function () {
      if (this.type !== 'file') return;
      const dt = new DataTransfer(); dt.items.add(window.__nextFile); this.files = dt.files; this.dispatchEvent(new Event('change'));
    };
  })()`);
  const n0 = await run(`__sc.S.fire.items.length`);
  await run(`window.__nextFile = new File(['GIF89a'], 'anim.gif', { type: 'image/gif' }); document.getElementById('fireAddImage').click()`); await sleep(300);
  check('a GIF is refused with a message', (await run(`__sc.S.fire.items.length`)) === n0 && /not a PNG, SVG, JPEG or WebP/.test(await run(`document.getElementById('status').textContent`)));
  await run(`(async () => { const cv = document.createElement('canvas'); cv.width = 400; cv.height = 100; const g = cv.getContext('2d'); g.fillStyle = '#3fc380'; g.fillRect(0, 0, 400, 100); window.__nextFile = new File([await new Promise((r) => cv.toBlob(r, 'image/webp'))], 'Company Logo.webp', { type: 'image/webp' }); document.getElementById('fireAddImage').click(); })()`);
  await sleep(500);
  const G = await run(`({ ...__sc.S.fire.items[__sc.S.fire.items.length - 1] })`);
  check('＋ Graphic adds the chosen picture, named after the file, box in its shape', G.kind === 'image' && G.label === 'Company Logo' && G.w === 3 && G.h === 1 && !!(await run(`__sc.S.fire.media['${G.media}']`)), G);
  check('graphic drawn as a picture', await run(`(() => { const im = document.querySelector('#fireGrid .fimg[data-id="${G.id}"] img'); return !!im && im.complete && im.naturalWidth === 400 && im.src.startsWith('blob:'); })()`));
  await run(`(() => { const s = document.querySelector('#fireInsp select[data-ff=fit]'); s.value = 'stretch'; s.dispatchEvent(new Event('change', { bubbles: true })); const r = document.querySelector('#fireInsp input[data-ff=opacity]'); r.value = '60'; r.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  check('graphic fit and opacity', await run(`(() => { const it = __sc.fireItem('${G.id}'), im = document.querySelector('#fireGrid .fimg[data-id="${G.id}"] img'); return it.fit === 'stretch' && it.opacity === 60 && im.style.objectFit === 'fill' && im.style.opacity === '0.6'; })()`));
  // the SVG and JPEG as graphics too
  await run(`__sc.addFireItem('image', '${ids.svg}'); __sc.addFireItem('image', '${ids.jpeg}')`);
  check('SVG and JPEG graphics drawn', (await run(`document.querySelectorAll('#fireGrid .fimg img').length`)) === 3);

  // ---- page background
  await run(`(() => { __sc.renderFire(); })()`);
  await run(`(() => { document.querySelector('#fireMode [data-mode=edit]').click(); document.querySelector('#firePages [data-pa=bg]').click(); })()`);
  check('Background… in the page bar opens the page properties', await run(`!!document.querySelector('#fireInsp [data-pgbg=pick]')`));
  await run(`window.__nextFile = new File([Uint8Array.from(atob(__sc.S.fire.media['${ids.png}'].data.split(',')[1]), (c) => c.charCodeAt(0))], 'stage.png', { type: 'image/png' }); document.querySelector('#fireInsp [data-pgbg=pick]').click()`);
  await sleep(500);
  const bg = await run(`({ ...__sc.S.fire.pages[0].bg })`);
  check('background uploaded for this page, Stretch to fit by default', !!bg.media && bg.fit === 'stretch', bg);
  const sb = await run(`(() => { const s = document.getElementById('fireScroll').style; return { img: s.backgroundImage.slice(0, 9), size: s.backgroundSize }; })()`);
  check('no frame: background fills the Surface area', sb.img === "url(\"blob" && sb.size === '100% 100%', sb);
  for (const [fit, pos] of [['center', '50% 50%'], ['topleft', '0px 0px']]) {
    await run(`(() => { const s = document.querySelector('#fireInsp select[data-pgbg=fit]'); s.value = '${fit}'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    const st = await run(`(() => { const s = getComputedStyle(document.getElementById('fireScroll')); return { pos: s.backgroundPosition, size: s.backgroundSize }; })()`);
    check(`fit ${fit}: own size (grows with the grid), ${fit === 'center' ? 'centred' : 'top left'}`, st.pos === pos && /^\d+px \d+px$/.test(st.size), st);
  }
  await run(`__sc.setFrameRatio('16:9')`);
  check('with a screen frame the background fills the frame', await run(`(() => { const b = document.querySelector('#fireGrid .fbg'), f = document.querySelector('#fireGrid .fframe'); return !!b && !document.getElementById('fireScroll').style.backgroundImage && b.style.width === f.style.width && b.style.height === f.style.height; })()`));
  await run(`(() => { const s = document.querySelector('#fireInsp select[data-pgbg=fit]'); s.value = 'stretch'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await shot('panel-graphics-edit.png');

  // ---- Show mode: text and graphics never catch presses
  await run(`__sc.S.ui.fireEdit = false; __sc.renderFire()`); await sleep(100);
  await run(`(() => { const it = __sc.fireItem('${G.id}'), b = __sc.fireItem('b1'); it.x = b.x; it.y = b.y; it.w = b.w; it.h = b.h; const t = __sc.fireItem('${tid}'); t.w = 12; t.h = 2; t.x = 2; t.y = 4; __sc.renderFire(); })()`);
  check('Show mode: a graphic over a button lets the press through', await run(`(() => { const r = document.querySelector('#fireGrid .fbtn[data-id=b1]').getBoundingClientRect(); const el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!el.closest('.fbtn'); })()`));
  await shot('panel-graphics-show.png');
  await run(`document.querySelector('#fireMode [data-mode=edit]').click()`);

  // ---- layer order
  await run(`(() => { __sc.renderFire(); })()`);
  await run(`(() => { document.querySelector('#fireGrid .fimg[data-id="${G.id}"]').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: 0, clientY: 0 })); window.dispatchEvent(new PointerEvent('pointerup')); })()`);
  await run(`document.querySelector('#fireInsp [data-fa=back]').click()`);
  check('Send to back puts the graphic first (drawn behind)', (await run(`__sc.S.fire.items[0].id`)) === G.id);

  // ---- remote: layout, pictures behind the PIN, the remote page draws them
  await sleep(400);
  const L = await run(`__sc.remoteLayoutPayload().layout`);
  const rt = L.items.find((i) => i.id === tid), rg = L.items.find((i) => i.id === G.id);
  check('remote layout carries text, graphics, backgrounds and picture sizes (not the pictures)', rt && rt.text.startsWith('MAIN') && rt.bold && rt.font === 'Impact' && rg && rg.media === G.media && L.pages[0].bg && L.media[G.media].w === 400 && !JSON.stringify(L).includes('base64'));
  const noPin = await get(`/media/${G.media}`);
  const withPin = await get(`/media/${G.media}?k=${PIN}`);
  const svgRes = await get(`/media/${ids.svg}?k=${PIN}`);
  check('pictures served to the remote only with the PIN', noPin.code === 401 && withPin.code === 200 && withPin.type === 'image/webp' && withPin.body.length > 20, { noPin: noPin.code, withPin: withPin.code, type: withPin.type });
  check('SVG served as SVG', svgRes.code === 200 && svgRes.type === 'image/svg+xml' && svgRes.body.toString() === SVG);
  check('unknown picture: 404', (await get(`/media/nope?k=${PIN}`)).code === 404);

  const ipad = new BrowserWindow({ show: false, width: 1024, height: 768 });
  await ipad.webContents.session.clearStorageData();
  await ipad.loadURL(`http://127.0.0.1:${PORT}/`); await sleep(500);
  await ipad.webContents.executeJavaScript(`(() => { document.getElementById('pinIn').value = '${PIN}'; document.getElementById('pinForm').requestSubmit(); })()`);
  await sleep(2500);
  const R = await ipad.webContents.executeJavaScript(`(() => {
    const t = document.querySelector('.ftext .ftx'), imgs = [...document.querySelectorAll('.fimg img')];
    return { text: t && t.textContent, fw: t && getComputedStyle(t.parentElement).fontWeight, ta: t && getComputedStyle(t.parentElement).textAlign,
      imgs: imgs.length, loaded: imgs.filter((i) => i.complete && i.naturalWidth > 0).length, gridBg: document.getElementById('grid').style.backgroundImage.slice(0, 12), mainBg: document.getElementById('main').style.backgroundImage.slice(0, 12), layerBg: document.getElementById('bgl').style.backgroundImage.slice(0, 12), layerFits: (() => { const b = document.getElementById('bgl').getBoundingClientRect(); return document.body.classList.contains('hasbg') && b.left === 0 && b.top === 0 && b.width === innerWidth && b.height === innerHeight; })(), btn: !!document.querySelector('.fbtn') };
  })()`);
  check('remote page draws the text', R.text === 'MAIN STAGE\nDoors 19:00' && R.fw === '700' && R.ta === 'right', R);
  check('remote page loads the graphics', R.imgs === 3 && R.loaded === 3, R);
  check('remote page: Stretch background fills the whole browser area, not just the frame', R.layerBg.startsWith('url("media/') && R.layerFits && !R.mainBg && !R.gridBg && R.btn, R);
  ipad.setSize(1500, 640); await sleep(600);
  const R3 = await ipad.webContents.executeJavaScript(`(() => { const b = document.getElementById('bgl').getBoundingClientRect(); return { w: b.width, h: b.height, iw: innerWidth, ih: innerHeight }; })()`);
  check('remote page: background follows the browser window size and shape', R3.w === R3.iw && R3.h === R3.ih && R3.iw > 1400, R3);
  // a Stretch graphic laid over the whole screen frame acts as the background too
  await run(`(() => { const S = __sc.S, f = S.fire.frame, pg = S.fire.pages[0]; __sc.addFireItem('image', pg.bg.media); pg.bg.fit = 'center'; const it = S.fire.items[S.fire.items.length - 1]; Object.assign(it, { x: f.x, y: f.y, w: f.w, h: f.h, fit: 'stretch', opacity: 80 }); S.fire.items.splice(S.fire.items.indexOf(it), 1); S.fire.items.unshift(it); window.__bgItem = it.id; __sc.renderFire(); })()`);
  await sleep(1500);
  const R4 = await ipad.webContents.executeJavaScript(`(() => { const b = document.getElementById('bgl'); return { bg: b.style.backgroundImage.slice(0, 12), op: b.style.opacity, hasbg: document.body.classList.contains('hasbg'), imgs: document.querySelectorAll('.fimg img').length}; })()`);
  check('remote page: a Stretch graphic covering the whole frame fills the browser window', R4.bg.startsWith('url("media/') && R4.op === '0.8' && R4.hasbg && R4.imgs === 3, R4);
  await run(`(() => { const S = __sc.S; S.fire.items = S.fire.items.filter((i) => i.id !== window.__bgItem); S.fire.pages[0].bg.fit = 'stretch'; __sc.renderFire(); })()`);
  await sleep(800);
  if (process.env.SHOTS) fs.writeFileSync(path.join(process.env.SHOTS, 'remote-graphics.png'), (await ipad.webContents.capturePage()).toPNG());
  ipad.destroy();

  // ---- saved with the session / project, unused pictures dropped
  await sleep(1200);
  // the session keeps its pictures in settings-media.json (since 1.7.14)
  const readSaved = () => { const j = JSON.parse(fs.readFileSync(path.join(tmp, 'settings.json'), 'utf8')); if (j.fire && j.fire.mediaFile) j.fire.media = JSON.parse(fs.readFileSync(path.join(tmp, 'settings-media.json'), 'utf8')); return j; };
  let saved = readSaved();
  check('pictures saved inside the session (portable project)', saved.fire.media && saved.fire.media[G.media] && saved.fire.media[G.media].data.startsWith('data:image/webp;base64,') && saved.fire.pages[0].bg.media);
  check('pictures nothing uses are not kept', !saved.fire.media[ids.webp] && !saved.fire.media[ids.png], Object.keys(saved.fire.media));
  await run(`(() => { __sc.S.fire.items.filter((i) => i.kind === 'image').forEach((i) => { document.querySelector('#fireMode [data-mode=edit]'); }); })()`);
  const gid = G.id;
  await run(`(() => { const sc = __sc; sc.S.fire.items = sc.S.fire.items.filter((i) => i.id !== '${gid}'); sc.gcMedia(); sc.renderFire(); })()`);
  check('deleting the graphic drops its picture', !(await run(`!!__sc.S.fire.media['${G.media}']`)));
  const pj = await run(`(() => { const p = JSON.parse(JSON.stringify(__sc.S.fire)); return { n: Object.keys(p.media).length, bg: !!p.pages[0].bg }; })()`);
  check('project payload carries the remaining pictures', pj.n === 3 && pj.bg, pj);   // background + svg + jpeg graphics

  check('no console errors', errs.length === 0, errs);
  console.log(failed ? '\nFAILED' : '\nall panel-graphics checks passed');
  app.exit(failed ? 1 : 0);
});
