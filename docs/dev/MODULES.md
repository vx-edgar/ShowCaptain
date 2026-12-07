# Modules and owners

Where each part of Show Captain lives and which thread owns it. A thread changes only its own area; anything in another
area is done by, or agreed with, its owner. `renderer/app.js` is one large file: its parts are found by their section
headings (search for the text in quotes), not by line numbers.

| Area | Where | Owner thread |
|---|---|---|
| Start-up, windows, files, session, safety nets | `main.js`, `safefile.js`, `preload.js`, `pop-preload.js` | Core and Timecode |
| Clock, outputs, External TC, time of day | `renderer/app.js` "clock", "LTC audio", "network outputs", "transport", "main tick"; `tc.js`, `ntp.js`, `renderer/ltc-*.js` | Core and Timecode |
| TC Cue view | `renderer-basic/` | Core and Timecode |
| Cues, timelines, markers | `renderer/app.js` "cue list UI", "markers (command sequences)", "timeline" | Core and Timecode |
| Undo / redo | `renderer/undo.js`, `renderer/app.js` "undo / redo" | Core and Timecode |
| Projects, export | `renderer/app.js` "projects", "persistence"; `renderer/cue-export.js`, `sheet.js` | Core and Timecode |
| Devices and command presets | `renderer/app.js` "devices (WATCHOUT · Resolume · …)" incl. vMix, Millumin, video switchers, lighting consoles, custom devices | Devices and Protocols |
| Sending commands, device status | `commands.js`, `monitor.js`, `wo7.js`, `pjscan.js` | Devices and Protocols |
| MX Master haptics | `mxhaptic.js`, `renderer/haptic.js` | Devices and Protocols |
| Surface (Fire page): elements, pages, frame, pictures, align, monitor pane, timeline inspector | `renderer/app.js` "Fire page (buttons + OSC sliders)" and "interaction"; `renderer/combo.js`, `renderer/wo-tl.js` | Surface and Remote |
| Stream Deck | `renderer/app.js` "Stream Deck (USB · …)", `streamdeck.js` | Surface and Remote |
| Device map | `renderer/devmap.js` + `devmap.css` (drawing, shared with the remote), `renderer/app.js` "Device map" (page, pane, polling), `remote/index.html` (view only) | Devices and Protocols |
| Schedule | `renderer/app.js` "scheduling", `renderer/schedule.js`, `renderer/schedule.css` | Surface and Remote |
| iPad / browser remote, Show window, Companion HTTP presses | `remote.js`, `remote/`, `renderer/app.js` "remote access", "pop-out Show window" | Surface and Remote |
| Look and feel | `renderer/styles.css`, `renderer/win11.css`, `renderer/win11.js`, `renderer/icons.js`, `renderer-basic/styles.css`, `remote/win11-remote.css`, `launcher/`, `themes/` | Look and Feel |
| Build, release, docs, test runner | `.github/`, `build*.js`, `build.bat`, `docs/`, `README.md`, `tools/`, `test/run-all.js` | Test and Release |

## Pairs that must change together

- Surface drawing in `renderer/app.js` <-> `remote/index.html` (and `remoteLayoutPayload()`). Knob drawing is duplicated on purpose
  today ("same code in remote/index.html"); `renderer/wo-tl.js` shows the better way (one file served to both).
- Clock / outputs in `renderer/app.js` <-> `renderer-basic/app.js` (TC Cue copy). A timing fix must be checked in both.
- `projectPayload()` in both views <-> `PROJECT_KEYS` in `safefile.js` (what an AutoSave file holds).
- New main-process files must be added to `build.files` in `package.json`, or the .exe will not start.

## Threads

| Thread | Responsible for |
|---|---|
| Coordinator (project chat) | Assigns tasks, asks "this build or next", architecture decisions, this file and ARCHITECTURE.md |
| Core and Timecode | Rows marked above |
| Surface and Remote | Rows marked above |
| Devices and Protocols | Rows marked above |
| Look and Feel | Rows marked above; visual changes only, no change to what a control does |
| Test and Release | Builds, version history, manual, test runner, known-good builds |
| Parked for 2.0 | Licensing and trial; Companion modules (own branch, never in regular builds) |

Escalate to the Coordinator: a change to the project file format, the bridge (`preload.js`), the timing path, or anything another area depends on.
