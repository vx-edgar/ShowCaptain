const { popKey } = require('../popkeys'); const a = require('assert');
const k = (key, o) => Object.assign({ type: 'keyDown', key, control: false, meta: false, shift: false, alt: false }, o);
a.equal(popKey(k('f', { meta: true }), 'darwin'), 'fullscreen');
a.equal(popKey(k('W', { meta: true }), 'darwin'), 'close');
a.equal(popKey(k('f', { control: true }), 'darwin'), null);
a.equal(popKey(k('f', { control: true }), 'win32'), 'fullscreen');
a.equal(popKey(k('w', { control: true }), 'win32'), 'close');
a.equal(popKey(k('f', { meta: true }), 'win32'), null);
a.equal(popKey(k('f', { meta: true, shift: true }), 'darwin'), null);
console.log('PASS popkeys');
const { macMenuKey } = require('../popkeys');
a.equal(macMenuKey('f', { popAlive: false }), 'page');
a.equal(macMenuKey('f', { popAlive: true, popKiosk: true, focusedIsPop: false }), 'pop-exit');      // focus stayed on the main window
a.equal(macMenuKey('f', { popAlive: true, popKiosk: false, focusedIsPop: true }), 'pop-enter');
a.equal(macMenuKey('f', { popAlive: true, popKiosk: false, focusedIsPop: false }), 'page');
a.equal(macMenuKey('w', { popAlive: true, popKiosk: true, focusedIsPop: false }), 'pop-close');
a.equal(macMenuKey('w', { popAlive: false }), 'close-focused');
console.log('PASS macMenuKey');
