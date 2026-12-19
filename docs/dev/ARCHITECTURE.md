# Show Captain architecture

Read this first. It describes how the app is built today (1.7.14). Keep it short and true: if you change something
described here, update this file in the same change.

## Processes and windows

Show Captain is an Electron app (Electron 45, plain JavaScript, no framework).

| Part | File(s) | Job |
|---|---|---|
| Main process | `main.js` | Starts the app, owns every window, files, the session, UDP sockets (Art-Net / OSC / UDP text out), the remote web server, Stream Deck USB, WATCHOUT 7 links, MX haptics, NTP. |
| Bridge | `preload.js` (`window.native`), `pop-preload.js` (Show window) | The only way a window talks to the main process. Windows are sandboxed with no Node access. |
| TC Timeline + Surface window | `renderer/index.html`, `renderer/app.js` (+ small helpers in `renderer/`) | Master clock, cues, timelines, markers, Devices and command presets, Surface (Fire page), Stream Deck drawing, Schedule, undo. |
| TC Cue window | `renderer-basic/` | The simple cue-list view. Has its **own copy** of the clock and outputs (see KNOWN_ISSUES). |
| Surface engine | `renderer/index.html?engine=1` (hidden) | While TC Cue is on screen and the remote or Schedule is on, a hidden copy of the Surface keeps Surface buttons working. It runs no clock and only reports Surface state back (`engine:fire`). |
| iPad / browser remote, Show window | `remote.js` (server, port 8088), `remote/index.html` | Draws the Surface from a layout the Surface window sends (`remoteLayoutPayload()`). Has its own drawing code (must be kept in step, see MODULES). |
| Start page, Mini window | `launcher/`, `renderer/mini.*` | |

Switching TC Timeline <-> Surface is instant (same window). Switching to or from TC Cue reloads the window.

## The timing path (most sensitive part)

1. A Worker posts a tick every 2 ms to the view's `tick()` (`renderer/app.js` "main tick"; `renderer-basic/app.js` has its own).
2. `tick()` works out the position from `performance.now()` (the page is the master clock), fires markers, ends cues, follows
   external TC / audio files, and tells the **timecode sender worker** the clock line (`tcsPush()` -> `SCTcSend.sync`, 1.7.23).
3. Art-Net / OSC / UDP timecode frames are sent by that worker (`renderer/tcsend.js` page side, `renderer/tcsend-worker.js` with
   `tc.js` in front), on its own thread, straight to main through a MessagePort (`udp:port` in `main.js` -> `udpSendMsg` -> `dgram`).
   So drawing in the window (video background, page transitions, big redraws) no longer makes frames late. The packets come from
   `TC.framePackets` (tc.js), used by the worker and by the page's own `sendFrameOutputs`, which sends only until the worker has
   its line (`SCTcSend.on`). The worker stops sending when the page says so (pause, stop, cue end, external TC hold) or when it
   has not heard from the page for 0.5 s. Both views (TC Timeline / Surface and TC Cue) use it. Test: `test/tc-sender.js`, `-cue.js`.
4. LTC is generated in an AudioWorklet (`renderer/ltc-worklet.js`), its own real-time thread. MTC is scheduled ahead through Web MIDI.

Rules:
- Nothing slow may run on the main process or in the window's main thread while timecode runs. In particular never parse,
  stringify or write the whole session synchronously on every action (that paused timecode for up to 0.27 s before 1.7.14).
- `test/timing-save.js` measures Art-Net frame spacing while the app saves a show with a 20 MB picture. Run it after touching
  saving, the clock, or anything called on every press.
- Every place that changes the clock goes through `clockSet()` (or calls `tcsPush()`), so the worker hears about it at once.
- The page background video plays only while it can be seen (`bgVidSeen()`: Surface showing, window not hidden / minimised
  (`win:seen` from main), never in the hidden Surface engine). The Properties thumbnail is a still.

## Session and projects

- **Session** = everything open right now (`settings.json` in `%APPDATA%\Show Captain`). Every edit calls `scheduleSave()`
  in the view, which sends the session to main (`settings:save`). Main keeps it **in memory** and writes it in the background
  (`storeSession()` in `main.js`).
- Surface pictures are stored in `settings-media.json`, written only when the pictures change. The Surface view leaves
  unchanged pictures out of a save (`mediaRef`); main fills them back in. Versions up to 1.7.13 kept them inside `settings.json`;
  that still loads.
- `settings.json.bak` / `settings-media.json.bak` = last copy that could be read, refreshed at start-up. A damaged session
  comes back from it, with a status-bar message.
- **Projects** (`.edg`, older `.tcproj` still open) are written by `project:save`. All files are written crash-safe
  (`safefile.js`: temporary file, flush, swap). The replaced version stays as `<name> (backup).edg`. While a project has unsaved
  changes, `AutoSave_<name>.edg` is written next to it every 3 minutes and removed when it is saved (like SketchUp).
- TC Cue only knows part of the session; main merges what it sends onto the stored session.

## Safety nets (main.js "show safety")

- Single instance: a second start brings the running one to the front and quits.
- Start with Windows (`autostart.js`, wired in `main.js`): offered by the Schedule view (first entry added or "Schedule running" ticked; `askAutoStart` in `renderer/app.js`) and kept as a tick box in the Schedule header. Registers `PORTABLE_EXECUTABLE_FILE` (the real portable .exe, not the temp copy `process.execPath`) with `app.setLoginItemSettings`. Session keys `autoStart`, `autoStartAsked`, `autoStartPath`. `heal()` at every start rewrites the Windows entry when the .exe was moved; it never switches the option on by itself. Windows only, packaged only.
- Tray / menu bar (1.7.21, `main.js` "tray"): closing the main window hides it (`close` handler in `createWindow`), the page keeps running; Tray menu = our own small window (`tray-menu.html`, `openTrayMenu` in main.js; native menus can't bold): four modes (active one bold), Device map, Remote on/off (Surface page: `tray:cmd` -> `S.remote.on` + `applyRemote`; TC Cue: main sets session `remote.on` + `syncEngine`), then Exit. `test/tray-menu.js`. `quitting` (set in `before-quit` and on Windows `session-end`) lets real closes through. Tests (`--sc-test`) keep close = quit unless `SC_TRAY_TEST` is set. `test/tray.js`.
- While timecode runs (views report `app:runState`) or the network remote is on, Windows is kept awake (`powerSaveBlocker`).
- A crashed window (`render-process-gone`) reloads itself and shows a status message; after 3 crashes in a minute it stops trying.
- Main-process errors go to `%APPDATA%\Show Captain\logs\show-captain.log` (no pop-up). Save problems are logged and shown in the
  status bar (`app:warn`).

## Updates

`updater.js` (pure functions, tested by `test/test-updater.js`) reads the public GitHub Releases list and picks the newest **full** build
(`build-<version>-full-<run>`) newer than the running one (version, then run number from `scBuild`, which the workflow stamps in full builds).
`main.js` ("Update check") exposes `update:check/download/run/page`; the Help menu item is in `renderer/app.js` (`showUpdate`). Installed Windows
only downloads and starts the Setup .exe (sha256 from GitHub checked, never while timecode runs); portable and Mac open the page. No token.

## Standing rules that shape the code

- Undo/redo: one shared history (`renderer/undo.js`). Never bind Ctrl+Z / Ctrl+Y elsewhere. Keep selection and view state out of
  `S.cues` / `S.fire` (put it in `S.ui` or locals).
- Mouse wheel changes an entry field only with Ctrl held. Surface knobs and Stream Deck dials keep the plain wheel.
- Every Surface change must look and work the same on the iPad / browser remote (`remote/index.html`, `remoteLayoutPayload()`).
- Look: native Windows 11 theme (Dark / Light, accent colour), no "AI" styling. New screens follow the active theme and Windows scaling.
- Device commands only from makers' documents; mark anything unverified (see DEVICE_INTEGRATIONS).
- Tests: `--sc-test` exposes `window.__sc` hooks in the views. Tests use their own temporary user-data folder.

## Stream Deck pages
- A deck item stores `dpages: [{ name, keys, dials }]` (older files with `keys` / `dials` straight on the deck load as page 1, see `cleanDeck`). Never read `deck.keys` / `deck.dials`: use `dkeys(deck)` / `ddials(deck)` (the page showing) or `deckAllKeys` / `deckAllDials`.
- The page showing is live state in `E.deckPg` (deck id to index), not saved and not an undo step. `deckGoPage` changes it, clears the USB drawing cache, redraws the Surface picture and queues the remote layout.
- Key ids (`<deck id>~k3`) are the same on every page and resolve on the showing page, so the remote, Companion / HTTP and the picture need no page logic. Page keys are keys with `nav` = `up | down | jump | num` (handled first in `deckKeyPress`).

## Device map

A view (tab next to Schedule, page element `#devMapPage` built like the Schedule page) that draws the machines in Devices plus a few inputs (timecode source,
Stream Decks, the web remote). It adds **no new checks**: it uses the Monitor pane's `monDevices()` / `monState()` and the same poller (`monRun`), which now also
runs while the map is open (`dmWatching()`, every 5 s) or while an iPad has it open (the iPad posts `__devmap` through `/api/press` every 30 s; the PC keeps checking for 70 s).

- `renderer/devmap.js` draws from a plain model (`DM.html(model)`), no state, no events. The Surface window and `remote/index.html` both use it; keep the model in `dmModel()` the only place that knows about Show Captain.
- The side pane's **Settings** tab is not a new form: `renderDevicesInto(target)` renders the Devices drawer into a detached element and the pane takes that device's own rows. The Devices handlers are bound to both `#devBody` and the pane (`for (const body of [...])` in `initDevices`), so one set of editing code serves both.
- The iPad is view only. The latest model is sent as a sticky `devmap` event (`main.js`), so an iPad that connects later still gets it.
- Input rows (timecode, Stream Deck, remote) have no probes and no Settings tab: their pips are hollow ("can't be known").
- Test: `test/devmap.js`.

## Companion modules (1.7.20)
- `companion.js` (main process): runs each Companion module as a child process (the app's own Node via `ELECTRON_RUN_AS_NODE`, `child_process.fork`, env `MODULE_MANIFEST` / `CONNECTION_ID` / `VERIFICATION_TOKEN`) and speaks the host side of the module IPC (calls `{direction, name, payload (JSON), callbackId}`; module API 1.x). `sync(list)` makes the running set match the connection list; `run(step)` executes one action; `snapshot()` / events `comp:event` (state, fields, actions, presets, config) go to every window. The program file is always taken from the module's own manifest in main, never from a path sent by a window.
- Data: `S.devices.comp = { mods:[{id,name,dir,…}], conns:[{id,label,mod,on,config,secrets,upIdx}] }` (saved in the session and in projects; module files stay where they are, `.tgz` packages unpack to `<userData>/companion-modules`). `upIdx` = the module's upgrade index; keep it, or the module starts as "first init" and replaces the saved settings with defaults.
- Renderer: `renderer/comp-ui.js` (`window.SCComp`: draws and reads module option fields, turns a preset into steps; no app state), `renderer/app.js` ("Companion modules" block: `COMP`, `compSyncNow`, `compPush`, `compOnEvent`, `compPresetGroups`; Devices section `compDevHtml`; step editor `compStepHtml`). Step type `companion` = `{conn, act, opts}`; it runs through `expandDeviceStep` -> `cmd:run` -> `commands.js` -> `companion.run`. Insert preset uses `allPresetGroups()` (built-in groups + one group per running connection).
- Fields' `isVisibleFn` is not evaluated (all fields shown). Tests: `node test/companion.js` (host, real `@companion-module/base` 1.15.1 module in `test/fixtures/companion-mod`), `test/companion-app.js` (in the app).
