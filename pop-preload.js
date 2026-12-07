'use strict';
// Pop-out Show window (the remote page served to this PC): only the "Always on top" switch talks to the app.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('scPop', {
  setTop: (on) => ipcRenderer.send('pop:top', !!on),
  onTop: (cb) => ipcRenderer.on('pop:top', (_e, on) => cb(!!on)),
  setKiosk: (on) => ipcRenderer.send('pop:kiosk', !!on),                       // full screen over everything, taskbar included
  onKiosk: (cb) => ipcRenderer.on('pop:kiosk', (_e, on) => cb(!!on)),
  haptic: (kind) => ipcRenderer.send('mxh:tap', String(kind)),                // MX Master 4 tap (same switch as the app)
  win: (act) => ipcRenderer.send('pop:winctl', String(act))                     // 'min' | 'close' (the kiosk corner buttons)
});
