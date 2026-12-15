// One-view TEST builds for Edgar's quick testing: "build panel", "build tc cue", "build tc timeline".
// Same as the full build, except only that view is in the app: it always opens there, the other view switches are
// hidden, and the file is named Show-Captain-<version>-<VIEW>-TEST-portable.exe (portable only).
// Used by build-panel.js / build-cue.js / build-timeline.js. Full build ("build all"): npm run dist.
'use strict';
const base = require('./package.json').build;
const NAME = { panel: 'PANEL', cue: 'TC-CUE', timeline: 'TC-TIMELINE' };
module.exports = (view) => {
  // TC Cue needs renderer/ too: it runs a hidden Panel copy so the iPad / browser remote keeps working.
  const leaveOut = view === 'cue' ? ['launcher/**/*'] : ['renderer-basic/**/*', 'launcher/**/*'];
  return {
    ...base,
    files: base.files.filter((f) => !leaveOut.includes(f)),
    extraMetadata: { scBuild: view },
    win: { ...base.win, target: [{ target: 'portable', arch: ['x64'] }] },
    portable: { artifactName: 'Show-Captain-${version}-' + NAME[view] + '-TEST-portable.${ext}' }
  };
};
