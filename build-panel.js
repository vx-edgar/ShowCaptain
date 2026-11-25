// Panel-only TEST build (Edgar's quick test builds). Same as the normal build, except:
//  - TC Cue (renderer-basic/) and the start screen (launcher/) are left out of the app,
//  - the app always opens in Panel, and the TC Cue / TC Timeline switches are hidden,
//  - the file is named Show-Captain-<version>-PANEL-TEST-portable.exe, portable only.
// Use:   npx electron-builder --config build-panel.js --win portable --x64
// Full build (everything):   npm run dist   (or pick "full" when starting the GitHub build by hand)
'use strict';
const base = require('./package.json').build;
const LEAVE_OUT = ['renderer-basic/**/*', 'launcher/**/*'];
module.exports = {
  ...base,
  files: base.files.filter((f) => !LEAVE_OUT.includes(f)),
  extraMetadata: { scBuild: 'panel' },
  win: { ...base.win, target: [{ target: 'portable', arch: ['x64'] }] },
  portable: { artifactName: 'Show-Captain-${version}-PANEL-TEST-portable.${ext}' }
};
