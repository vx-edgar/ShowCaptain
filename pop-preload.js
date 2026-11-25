'use strict';
// Pop-out Show window (the remote page served to this PC): only the "Always on top" switch talks to the app.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('scPop', {
  setTop: (on) => ipcRenderer.send('pop:top', !!on),
  onTop: (cb) => ipcRenderer.on('pop:top', (_e, on) => cb(!!on))
});
