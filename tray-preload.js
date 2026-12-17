'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('trayMenu', { pick: (id) => ipcRenderer.send('tray:pick', String(id)) });
