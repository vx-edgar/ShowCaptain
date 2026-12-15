'use strict';
// Probe: overlapping / overflowing items in the top bars and status bar, per mode, per look, per window width
//   xvfb-run -a npx electron --no-sandbox test/overlap-probe.js --panel|--timeline|--schedule|--cue --sc-test
const { app, BrowserWindow } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tcs-')); app.setPath('userData', tmp);
fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ rateKey: '25' }));
require('../main.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PROBE = `(() => {
  const out = [];
  const vis = (e) => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return r.width > 2 && r.height > 2 && cs.visibility !== 'hidden' && cs.display !== 'none' && cs.position !== 'absolute' && cs.position !== 'fixed'; };
  for (const sel of ['header.menubar', '.toolbar-bar', '.statusbar', '.tabs', '.devwin-head', '#modeTabs']) {
    for (const c of document.querySelectorAll(sel)) {
      if (!vis(c)) continue;
      const cr = c.getBoundingClientRect();
      const kids = [...c.children].filter(vis);
      kids.forEach((k, i) => {
        const r = k.getBoundingClientRect();
        if (r.right > cr.right + 2 || r.left < cr.left - 2) out.push(sel + ' overflows: ' + (k.id || k.className || k.tagName) + ' ' + Math.round(r.left) + '-' + Math.round(r.right) + ' in ' + Math.round(cr.left) + '-' + Math.round(cr.right));
        for (let j = i + 1; j < kids.length; j++) { const q = kids[j].getBoundingClientRect(); const ox = Math.min(r.right, q.right) - Math.max(r.left, q.left), oy = Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top); if (ox > 3 && oy > 3) out.push(sel + ' overlap: ' + (k.id || k.className || k.tagName) + ' x ' + (kids[j].id || kids[j].className || kids[j].tagName)); }
      });
      for (const d of c.querySelectorAll('*')) { if (!vis(d)) continue; if (d.scrollWidth > d.clientWidth + 3 && d.clientWidth > 0 && getComputedStyle(d).overflowX === 'visible' && d.childNodes.length && [...d.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) out.push(sel + ' text spills: ' + (d.id || d.className || d.tagName) + ' ' + d.clientWidth + '<' + d.scrollWidth); }
    }
  }
  return out;
})()`;
app.whenReady().then(async () => {
  await sleep(2500);
  const win = BrowserWindow.getAllWindows()[0], run = (js) => win.webContents.executeJavaScript(js);
  win.show();
  const looks = process.env.LOOKS ? process.env.LOOKS.split(',') : ['p:macOS Dark', 'p:Windows 11 Dark'];
  for (const look of looks) {
    if (await run(`!!document.querySelector('#themePreset')`) || await run(`!!document.querySelector('#editMenu [data-cmd="theme"]')`)) {
      await run(`(() => { const m = document.querySelector('#editMenu [data-cmd="theme"]'); if (m) m.click(); })()`); await sleep(300);
      await run(`(() => { const s = document.querySelector('#themePreset'); if (s) { s.value = ${JSON.stringify(look)}; s.dispatchEvent(new Event('change', { bubbles: true })); } const c = document.querySelector('.modal [data-close], #themeClose'); })()`); await sleep(300);
      win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' }); win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' }); await sleep(300);
    }
    for (const w of [1000, 1200, 1500, 1920]) {
      win.setSize(w, 860); await sleep(500);
      for (const page of (process.env.PAGES || 'cur').split(',')) {
        if (page !== 'cur') { await run(`(() => { const b = document.querySelector('[data-page="${page}"], #pg-${page}'); })()`); }
        const o = await run(PROBE);
        console.log(`${look} ${w}px ${process.argv.slice(2).filter((a) => a.startsWith('--') && a !== '--sc-test').join(' ')}: ${o.length ? '\n   ' + [...new Set(o)].join('\n   ') : 'clean'}`);
      }
    }
  }
  app.exit(0);
});
