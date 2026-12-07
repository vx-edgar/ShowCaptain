'use strict';
// electron-builder afterPack hook: on the Mac build, sign the app "ad hoc" (no Apple account needed).
// Without any signature, Apple-silicon macOS says the app is "damaged" after a download; with it, the normal
// "unidentified developer" prompt (right-click > Open) is all that is left. Does nothing on Windows.
const { execFileSync } = require('child_process');
const path = require('path');
exports.default = async function (ctx) {
  if (ctx.electronPlatformName !== 'darwin') return;
  const app = path.join(ctx.appOutDir, ctx.packager.appInfo.productFilename + '.app');
  execFileSync('codesign', ['--force', '--deep', '--sign', '-', app], { stdio: 'inherit' });
  execFileSync('codesign', ['--verify', '--deep', '--strict', app], { stdio: 'inherit' });
};
