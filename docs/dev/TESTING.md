# Testing

Three layers. Layers 1 and 2 run by themselves before every build; layer 3 is Edgar with real equipment.
Never report a test as passed without having seen it pass.

## Layer 1: quick tests (under a minute)

`npm test`: timecode maths, device monitor, undo engine, LTC reading, cue export, crash-safe saving. Plain Node, no window.

## Layer 2: app tests (about 20 minutes, or 5 on the build machine)

Each `test/*.js` that requires Electron starts the real app in a temporary user-data folder, drives it through
`window.__sc` (`--sc-test`), and checks the result, often against fake devices on 127.0.0.1.

- All: `npm run test:app` (= `node test/run-all.js`). One quarter: `node test/run-all.js 2/4`. By name: `node test/run-all.js panel`.
- One test by hand: `xvfb-run -a npx electron --no-sandbox test/<name>.js <flags>`; the flags are in the test's header line.
  On Windows leave out `xvfb-run -a`.
- The build workflow runs all of them in 4 parts on Linux (job `app-tests`) before the Windows .exe is made. A failing test stops the build.
- Tests run one at a time inside a part, because many use fixed local ports.
- In the cloud container, first `npm ci` (it downloads Electron).

Important ones:
| Test | Covers |
|---|---|
| `smoke.js` | TC Cue: Art-Net, OSC and UDP timecode on the wire, no skipped frames, pause / resume, cue GO |
| `timing-save.js` | Art-Net frame spacing while saving a show with a 20 MB picture (fails if a frame is 2 frames late) |
| `tc-sender.js`, `tc-sender-cue.js` | Art-Net / OSC / UDP timecode from the sender worker (TC Timeline, TC Cue): on time while the window is busy for 0.4 s, follows pause / stop / send offset, back after a reload |
| `safe-save.js` | damaged session recovery, `(backup).edg`, AutoSave, save errors reported |
| `autostart-ui.js` (+ `test-autostart.js` in `npm test`) | Start with Windows question, tick box, moved .exe repair (pretend Windows entry) |
| `show-safety.js` | one copy only, Windows kept awake, crashed window reopens, errors logged |
| `remote-*.js`, `monitor-remote.js` | the iPad / browser remote matches the Surface |
| `switchers.js`, `lighting.js`, `novastar.js`, `media-servers.js`, `kommander.js`, `companion.js`, `companion-app.js`, `devices-wo.js`, `wo-*.js` | exact bytes and replies with fake devices |
| `undo-e2e.js`, `undo-cue.js` | shared undo |

When a planned change breaks a test, update the test in the same change and say so in the commit. When a test fails for a reason you
do not understand, treat it as an app bug until proven otherwise.

## Layer 3: Edgar's checks

- Per build: the short "Please check" list in the build message (only what changed).
- Before a real show, on the show PC with the build that will be used:
  1. Start from the folder or USB stick that will be used; open the show project.
  2. Run timecode into the real receivers (LTC and / or Art-Net / MTC) for at least 10 minutes.
  3. Press every Surface button that will be used once, from the PC and from the iPad.
  4. Unplug and replug one device's network cable: the app keeps running and reports it.
  5. Save, close, reopen: everything is there.
- Real-hardware results go in DEVICE_INTEGRATIONS.md.
