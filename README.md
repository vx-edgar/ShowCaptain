# Show Captain 1.7.1 — source

Windows show-control app (Electron). One master clock drives every timecode output at once, with a cue list, a timeline with command markers, and a Fire page of buttons and sliders that can also run from a browser or iPad on the network.

## Three views of one show
On start-up Show Captain asks which view to open:
* **TC Cue**: the simple cue-list screen (cues, timecode outputs, audio files, mini window).
* **TC Timeline**: the same cues on a timeline, with markers that fire commands, and Devices.
* **Panel**: the Fire page: buttons and faders, Show / Edit mode, iPad remote.

All three share one session and the same project files, so a cue made in TC Cue or TC Timeline is right there in Panel (Quick link to a cue), and Panel buttons, markers and Devices survive a trip through TC Cue.
Switch with the **TC Cue | TC Timeline | Panel** control in the top bar. TC Timeline ↔ Panel switch instantly in the same window and timecode keeps running; going to or from TC Cue reloads the window (it asks first if timecode is running). **⌂** opens the start screen, where *Remember my choice* skips it next time (the app then opens in the view you used last).
Shortcut switches: `Show-Captain.exe --cue`, `--timeline`, `--panel`, or `--choose`.

## Panel: buttons, faders and knobs
* **Buttons** have a mode: **Momentary** fires on press; **Release** fires when you let go (slide off to cancel); **Toggle** alternates an ON and an OFF value, sent in each command's value field (OSC arguments, WATCHOUT variable value, Resolume / Hive value or on/off, Hive play mode, PJLink parameter such as POWR 1 / 0, TCP / UDP text, or `{value}` in an HTTP URL or body).
* **Knobs** drive the same targets as faders. **Min–max** stops at the ends; **Circular** wraps round past the maximum. Optional **centre button** shows ↻ circular / ↔ min–max and switches between them when pressed. Drag up / down or scroll to turn (Shift = fine), double-click to reset.
* All of it works on the iPad / browser remote too.

## Devices and media-server commands (TC Timeline and Panel)
**Devices** (toolbar) holds every connection once, saved in the project. Commands and faders just pick an action and go to all ticked machines at the same time.

| Device | Settings | How commands are sent |
|---|---|---|
| WATCHOUT 7 | Directors (any number) + other nodes; protocol | **WO6 commands**: TCP 3040, timelines by name (turn on the WATCHOUT 6 protocol on the director). **WO7 HTTP API**: port 3019, timelines by ID. Cue sets always use HTTP 3019; *Restart WATCHOUT services* goes to directors + nodes on port 3017. |
| Resolume | PCs (main, backup, …), OSC port 7000 | OSC; triggers sent as 1 then 0 (50 ms) |
| PJLink | Projectors: name, IP, port, password | PJLink steps target one projector or all of them |
| Hive | Queen IP, OSC port 8084 | OSC to the queen |

**Commands** (markers and Fire buttons)
* WATCHOUT: run, halt, kill, go to time, go to control cue, set variable with fade (ms), set cue set variant, reset, load show. *Restart WATCHOUT services* is offered on Fire buttons only (a marker skips it).
* Resolume: clips (trigger, select, play/pause/reverse, position, opacity, volume, speed), columns (trigger, select, next, previous), layers (clear, next/previous clip, bypass, solo, select, opacity, master, volume, speed, transition), groups, composition (clear all, master, opacity, volume, speed), decks, tap tempo / resync, custom OSC.
* Hive: play file from a folder (with play mode), file / folder select, play mode, intensity, speed, volume, blend mode, transition, layer mix L1↔L2, any other layer parameter, master brightness, playlist (row, next, play, pause, seek, use), timecode cue list on/off, custom OSC.

**Faders** (Fire page) send to: an OSC address, a WATCHOUT variable (with fade time; UDP on WO6, throttled HTTP on the WO7 API), a Resolume parameter, or a Hive parameter (including the layer mix).

## Version history
| Version | What changed |
|---|---|
| 1.0.0 (Timecode Station) | LTC, MTC, Art-Net, OSC, UDP outputs; native or audio-file source; cue list |
| 1.1.0 | Always-on-top floating mini window (timecode + play/pause/stop) |
| 1.2.0 | Watchout-style GUI, timeline with per-cue markers that send TCP/UDP/OSC/HTTP/PJLink commands (presets, wait steps), NTP atomic-clock sync, numpad +/- zoom |
| 1.3.0 | Renamed **Show Captain**; Fire tab (resizable buttons linked to cues/commands, OSC sliders) |
| 1.4.0 | Fire page served to any browser on the LAN (optional PIN); Edit / Show modes; faders horizontal or vertical by drawn size |
| 1.5.0 | Start-up Basic / Advanced picker; Basic = the 1.1.0 interface on the current engine |
| 1.5.1 | macOS builds (Apple Silicon and Intel): Mac app menu, permission prompts, mini window over full-screen apps |
| 1.6.0 | Devices panel (WATCHOUT directors, Resolume PCs, PJLink projectors, Hive queen); WATCHOUT / Resolume / Hive commands and presets; faders for WATCHOUT variables, Resolume and Hive parameters |
| 1.7.0 | Start screen with three views of one show: TC Cue, TC Timeline, Panel; shared session; instant TC Timeline ↔ Panel switch |
| 1.7.1 | Panel: knobs (min–max or circular, optional centre button); button modes momentary / release / toggle |

## Files
| File | Role |
|---|---|
| `main.js` | Electron main process: windows, menus, file dialogs, projects, UDP, IPC |
| `preload.js` | Safe bridge between main and the renderer (`window.native`) |
| `tc.js` | Timecode maths, LTC/MTC/Art-Net/OSC encoders |
| `commands.js` | Marker/fire command runner (TCP, UDP, OSC, HTTP, PJLink, wait) |
| `ntp.js` | SNTP client; regional pool from the PC's time zone |
| `remote.js` + `remote/index.html` | LAN web server for the Fire page (default port 8088) |
| `launcher/index.html` | Start screen: TC Cue / TC Timeline / Panel |
| `renderer/` | TC Timeline + Panel UI (`app.js`), styles, LTC AudioWorklet, mini window (shared) |
| `renderer-basic/` | TC Cue UI (from v1.1.0) |
| `test/` | `npm test` — timecode, LTC decode, MTC, Art-Net, OSC |

## Build
Needs Node.js 20+. Run `build.bat` (or `npm install && npm test && npm run dist`); the portable .exe and the installer land in `dist/`. `npm start` runs it without building.
macOS: `npm run dist:mac` makes `Show-Captain-<version>-mac-arm64.zip` (Apple Silicon) and `-mac-x64.zip` (Intel). They are not signed with an Apple Developer ID.

## Running on macOS
1. Unzip the file for your Mac (Apple menu → About This Mac: "Apple M…" chip = arm64, "Intel" = x64) and drag **Show Captain.app** into Applications.
2. Because the app is not signed by Apple, run this once in Terminal:
   `xattr -cr "/Applications/Show Captain.app" && codesign --force --deep --sign - "/Applications/Show Captain.app"`
3. Open it. Allow the microphone prompt (used only to name audio devices) and the local-network prompt (needed for Art-Net, OSC and the iPad remote).
Notes: MIDI timecode to other apps on the same Mac goes through the built-in IAC Driver (Audio MIDI Setup → MIDI Studio → IAC Driver → "Device is online"). F1–F12 cue keys may need the fn key. "Set system clock" in NTP sync is Windows-only; macOS keeps its own clock synced automatically.
