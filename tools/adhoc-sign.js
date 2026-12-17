'use strict';
// electron-builder afterPack hook: on the Mac build, sign the app "ad hoc" (no Apple account needed).
// Without any signature, Apple-silicon macOS says the app is "damaged" after a download; with it, the normal
// "unidentified developer" prompt (right-click > Open) is all that is left. On Windows it only sets the .exe icon.
const { execFileSync } = require('child_process');
const path = require('path');
exports.default = async function (ctx) {
  if (ctx.electronPlatformName === 'win32') return setWinIcon(ctx);
  if (ctx.electronPlatformName !== 'darwin') return;
  const app = path.join(ctx.appOutDir, ctx.packager.appInfo.productFilename + '.app');
  execFileSync('codesign', ['--force', '--deep', '--sign', '-', app], { stdio: 'inherit' });
  execFileSync('codesign', ['--verify', '--deep', '--strict', app], { stdio: 'inherit' });
};

// Windows: signAndEditExecutable is off (the winCodeSign download can fail), so electron-builder leaves the Electron icon in
// Show Captain.exe. Put build/icon.ico into it here with rcedit (a single .exe, no download), so Explorer, the Start menu,
// desktop shortcuts and the taskbar all show the Show Captain icon.
async function setWinIcon(ctx) {
  const { rcedit } = await import('rcedit');
  const exe = path.join(ctx.appOutDir, ctx.packager.appInfo.productFilename + '.exe');
  const v = ctx.packager.appInfo.version;
  // The version strings are what Task Manager shows as the app name (FileDescription) instead of "Electron".
  await rcedit(exe, {
    icon: path.join(ctx.packager.projectDir, 'build', 'icon.ico'),
    'version-string': { FileDescription: 'Show Captain', ProductName: 'Show Captain', InternalName: 'Show Captain', OriginalFilename: 'Show Captain.exe', CompanyName: 'Edgar Pulido', LegalCopyright: 'Edgar Pulido' },
    'file-version': v, 'product-version': v
  });
}
