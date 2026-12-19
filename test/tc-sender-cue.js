'use strict';
// The same checks as tc-sender.js, in TC Cue (it has its own copy of the clock, see docs/dev/KNOWN_ISSUES.md).
//   xvfb-run -a npx electron --no-sandbox test/tc-sender-cue.js --cue --sc-test
require('electron');
require('./tc-sender.js');
