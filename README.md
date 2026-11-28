# Show Captain 1.7.10 — source

Windows show-control app (Electron). One master clock drives every timecode output at once, with a cue list, a timeline with command markers, and a Fire page of buttons and sliders that can also run from a browser or iPad on the network.

## Three views of one show
On start-up Show Captain asks which view to open:
* **Surface**: the Fire page: buttons and faders, pages, Show / Edit mode, iPad remote.
* **TC Cue**: the simple cue-list screen (cues, timecode outputs, audio files, mini window).
* **TC Timeline**: the same cues on a timeline, with markers that fire commands, and Devices.

All three share one session and the same project files, so a cue made in TC Cue or TC Timeline is right there in Surface (Quick link to a cue), and Surface buttons, markers and Devices survive a trip through TC Cue.
Switch with the **Surface | TC Cue | TC Timeline** control in the top bar. TC Timeline ↔ Surface switch instantly in the same window and timecode keeps running; going to or from TC Cue reloads the window (it asks first if timecode is running). **⌂** opens the start screen, where *Remember my choice* skips it next time (the app then opens in the view you used last).
Shortcut switches: `Show-Captain.exe --cue`, `--timeline`, `--panel`, or `--choose`.

## Surface: buttons, faders and knobs
* **Buttons** have a mode: **Momentary** fires on press; **Release** fires when you let go (slide off to cancel); **Toggle** alternates an ON and an OFF value, sent in each command's value field (OSC arguments, WATCHOUT variable value, Resolume / Hive value or on/off, Hive play mode, PJLink parameter such as POWR 1 / 0, TCP / UDP text, or `{value}` in an HTTP URL or body).
* **Knobs** drive the same targets as faders. **Min–max** stops at the ends; **Circular** wraps round past the maximum. Optional **centre button** shows ↻ circular / ↔ min–max and switches between them when pressed. Drag up / down or scroll to turn (Shift = fine), double-click to reset.
* All of it works on the iPad / browser remote too.

## Surface: pages and screen frame (1.7.2)
* **Pages**: the bar at the bottom of the Surface switches pages. In Edit mode add (＋ Page), rename (double-click a tab), reorder (◀ ▶) and delete pages; move an element with **Page** in its Properties. Page Up / Page Down switch pages, and a button action **Go to a Surface page** (a page, next or previous) switches the Surface and every remote.
* **Page bar in Show mode** (Edit mode, bottom bar): untick it to hide the bar while performing; it stays visible in Edit mode.
* **Grid** (Edit mode, bottom bar): Normal, Fine, Finer or Finest splits each cell 2×2, 3×3 or 4×4 so elements snap more finely. Elements keep their size on screen when you change it.
* **Frame**: outline of the screen the Surface is made for: 16:9, 16:10, 3:2, 4:3 or Custom. Drag its label to move it and its corner to resize it (presets keep their ratio). Shown only in Edit mode. On the remote the frame fills the screen.
* The mini window pops up on minimise only in TC Cue and TC Timeline, not in Surface.

## Surface: backgrounds, text and graphics (1.7.2)

* **Background** (page bar ▸ Background…, or click an empty spot in Edit mode): a picture per page with **Center**, **Stretch to fit** or **Top left**. It fills the screen frame when one is set, otherwise the whole Surface area. Center and Top left show the picture at its own size, growing and shrinking with the grid. "Use on every page" copies it to all pages.
* **＋ Text**: multi-line text with size, font (any installed font; type its name), colour, bold, italic, left / centre / right and top / middle / bottom alignment.
* **＋ Graphic**: a PNG, SVG, JPEG or WebP picture (up to 25 MB) with Fit / Fill / Stretch and opacity. "Match picture shape" sets the box to the picture's proportions.
* Text and graphics are only drawn: in Show mode and on the remote, presses go through them to the buttons underneath. Bring to front / Send to back set the drawing order.
* Pictures are stored inside the project file (`.edg`), so a project copied to another PC keeps them. Pictures no element uses are dropped. The iPad remote shows all of it; it loads pictures from `/media/<id>` (PIN protected).
* Test: `xvfb-run -a npx electron --no-sandbox test/panel-graphics.js`.

## Surface: Monitor pane, WATCHOUT timelines (1.7.2)

A Monitor pane shows either **Devices** (online / ready status, unchanged) or **WATCHOUT timelines** (choose in its Properties ▸ Monitor).
In WATCHOUT mode it lists the director's timelines in WATCHOUT's own order and folders (or one flat list by timeline ID: Properties ▸ Order) with play / pause / stop state (clickable),
current time and length, and **TOP** (always on top) / **AUTO** (autorun) tags. Pick all timelines or only some. The eye icon before a
name opens a live timeline view (layers, media / control / marker cues, moving playhead, zoom, follow). Drag the playhead or press the ruler to jump WATCHOUT to that time (`/v0/jump-to-time`; a playing timeline keeps playing, otherwise it waits there paused). Works the same on the iPad remote;
each device keeps its own view. Uses the WATCHOUT 7 HTTP API on port 3019 (`/v0/show`, `/v0/state`, `/v2/sse`, `/v0/play|pause|stop/<id>`),
whatever the WATCHOUT protocol choice in Devices. Code: `wo7.js` (main process), `renderer/wo-tl.js` (drawing, shared with `remote/index.html`).
Dataton does not document the JSON fields; folders, always on top and autorun names are guessed. **Not yet tried on a real WATCHOUT system.**
*Save WATCHOUT data…* in the pane's Properties saves what the director sends, to check the field names.
**Timeline inspector** (＋ Timeline inspector) is its own Surface element: the eye in a WATCHOUT timeline list shows that timeline there
(the inspectors on the same page; with no inspector the timeline opens inside the list as before). It remembers its timeline, shows cue names
(the cue's name, else its media file name such as video.mp4), and has play / pause / stop and the draggable playhead. On the iPad too.
Test: `xvfb-run -a npx electron --no-sandbox test/wo-timelines.js` (fake director on 127.0.0.1).

## Surface: Stream Deck (1.7.2)
Press **Stream Deck** on the Surface. Every Elgato model is supported: Stream Deck, MK.2, Mini, XL, Neo, Pedal, Studio, the 6 / 15 / 32 modules, and the ones with knobs and a touch strip (**Stream Deck +** and **+ XL**).
* Plugged-in decks are detected within a couple of seconds (hot-plug). **＋ Add to Surface** puts a picture of the deck on the Surface (scale it from ½× to 4× with the corner handle or the Size buttons); you can also add any model's layout without the device and programme it ahead of time. A layout goes live on the first connected unit of that model, or on one unit picked by serial number.
* In ✎ Edit mode click a key or knob in the picture to programme it. A **key** either runs its own commands (same editor as a Surface button: momentary / release / toggle, cues, WATCHOUT, Resolume, Hive, PJLink, OSC, TCP, UDP, HTTP, waits) or does the same as a button already on the Surface (same commands, toggle state and colour). A **knob** either drives its own target (OSC, WATCHOUT variable, Resolume or Hive parameter, like a Surface knob) or turns a Surface knob / fader; set how many clicks cover the full range, and an **Acceleration** (off, 2×, 5× or 10×) so turning fast takes bigger steps while slow turns stay fine. Pushing a knob, or tapping the touch strip above it, runs its *When pushed* commands or jumps back to the reset value.
* Show Captain draws the keys itself (label, colour, ON / OFF for toggles, white while busy, green / red flash for the result, green bar while the linked cue plays), the touch strip (name, value and a bar per knob), the Studio's LED rings, and the timecode on the Neo's info bar. Brightness is in the Stream Deck pop-up.
* Close the Elgato Stream Deck app while Show Captain drives a deck. A deck that another app holds is listed as *in use* with a **Retry** button.
* In ▶ Show mode the picture works like the device: click keys, scroll or drag knobs.

### Bitfocus Companion
Untick *Show Captain drives the Stream Decks* when Companion should own the hardware. The two connect both ways:
* **Companion → Show Captain**: turn on **Remote**; in Companion add a *Generic HTTP* connection and a POST action to `http://<PC>:8088/api/press` with header `x-sc: 1` (and `x-pin` if you set a PIN) and body `{"id":"Button 1"}`: the label or id of a Surface button or a Stream Deck key. Faders and knobs: `/api/slider` with `{"id":"…","value":0.5,"final":true}`. Each item's Properties show its exact body.
* **Show Captain → Companion**: enable OSC in Companion (port 12321) and use the *Bitfocus Companion* presets in any command list: press, hold / release, rotate left / right, set button text, set a custom variable, rescan surfaces.

## Devices and media-server commands (TC Timeline and Surface)
**Devices** (toolbar) holds every connection once, saved in the project. Commands and faders just pick an action and go to all ticked machines at the same time. It has four folding sections: **Media servers** (WATCHOUT, Resolume, Hive), **Video switchers**, **Projectors** (PJLink) and **Custom**.

| Device | Settings | How commands are sent |
|---|---|---|
| WATCHOUT 7 | Directors (any number) + other nodes; protocol | **WO6 commands**: TCP 3040, timelines by name (turn on the WATCHOUT 6 protocol on the director). **WO7 HTTP API**: port 3019, timelines by ID. Cue sets always use HTTP 3019; *Restart WATCHOUT services* goes to directors + nodes on port 3017. |
| Resolume | PCs (main, backup, …), OSC port 7000 | OSC; triggers sent as 1 then 0 (50 ms) |
| PJLink | Projectors: name, IP, port, password | PJLink steps target one projector or all of them |
| Hive | Queen IP, OSC port 8084 | OSC to the queen |
| Analog Way LivePremier / Zenith | Switchers: name, IP, port 10606 | AWJ (JSON + 0x04) over TCP: screen memory to PVW/PGM, master memory, TAKE per screen, multiviewer memory, custom AWJ path |
| Barco Event Master | IP, port 9999 (the master unit) | JSON-RPC over HTTP: activatePreset (number or name, PVW/PGM), allTrans, cut, recallNextPreset, activateCue, freezeDestSource, changeAuxContent, any method |
| PixelHue P10 / P20 / P80 / Q8 | IP, port 19998 | Unico API (same as Bitfocus Companion): token from the device, preset to PVW/PGM by number, TAKE, CUT, FTB, freeze per screen |
| IDK MSD / FDX-S | IP, port 1100 | `@SSW,in,out` (+ `@SSV` / `@SSA` on MSD), `@RCM` / `@SCM` crosspoint memories, `@SSC`, any `@` command; `@ERR` replies show as failures |
| Lightware MX2 | IP, port 6107 (LW3) | route input → output (0 = all outputs / no input), audio routing, mute / unmute and lock / unlock an output, load / save presets, status (input on each output), any LW3 command; `mE` / `pE` replies show as failures |
| NovaStar H series (H2 / H5 / H9 / H15 / H20) | IP, port 6000 (UDP) | load a preset on a screen, load a preset group, TAKE, screen brightness, fade to black on / off, freeze on / off, test pattern on / off, any H-series JSON command; refused commands show as failures |
| NovaStar MX series / COEX (MX20 / MX30 / MX40 Pro / CX80 Pro / KU20) | IP, port 8001 (HTTP, firmware 1.5+) | load a preset (first screen or a screen by name), switch input by name, brightness, normal / blackout / freeze, colour temperature, test patterns on / off, any COEX API call. Close VMP on other computers first ("device locked") |
| NovaStar NovaPro UHD Jr / VX400 / VX600 / VX1000 / VX16s / VX Pro / J6 | IP, port 5200 (TCP) | load a preset, brightness, normal / freeze / black, test patterns, any hex command |
| Custom | Name, IP, port, TCP / UDP / OSC / HTTP, named commands | Each command is sent as written (text with \r \n \xHH, or hex). A **Custom device command** step picks device + command |

The video switcher commands come from the makers' public protocol documents and are **not yet tried on real hardware**.

**Commands** (markers and Fire buttons)
* WATCHOUT: run, halt, kill, go to time, go to control cue, set variable with fade (ms), set cue set variant, reset, load show. *Restart WATCHOUT services* is offered on Fire buttons only (a marker skips it).
* Resolume: clips (trigger, select, play/pause/reverse, position, opacity, volume, speed), columns (trigger, select, next, previous), layers (clear, next/previous clip, bypass, solo, select, opacity, master, volume, speed, transition), groups, composition (clear all, master, opacity, volume, speed), decks, tap tempo / resync, custom OSC.
* Hive: play file from a folder (with play mode), file / folder select, play mode, intensity, speed, volume, blend mode, transition, layer mix L1↔L2, any other layer parameter, master brightness, playlist (row, next, play, pause, seek, use), timecode cue list on/off, custom OSC.

**Faders** (Fire page) send to: an OSC address, a WATCHOUT variable (with fade time; UDP on WO6, throttled HTTP on the WO7 API), a Resolume parameter, or a Hive parameter (including the layer mix).

## Manual
The user manual is `docs/manual.html` (plain language, guides, disclaimer). Update it before every build, together with the Version history row below. The build copies it next to the .exe as `Show Captain Manual.html` (in the download zip and in `dist/`).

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
| 1.7.0 | Start screen with three views of one show: TC Cue, TC Timeline, Surface; shared session; instant TC Timeline ↔ Surface switch |
| 1.7.1 | Surface: knobs (min–max or circular, optional centre button); button modes momentary / release / toggle |
| 1.7.2 | Stream Deck on the Surface (all models incl. + / + XL knobs and touch strip, Studio, Neo, Pedal); keys and knobs programmed in Show Captain or linked to Surface items; Bitfocus Companion both ways (HTTP press by label, OSC presets); Surface pages and screen frame; video switchers (LivePremier, Zenith, Event Master, PixelHue, IDK MSD, IDK FDX-S); custom devices; Devices in four sections; Insert preset groups fold open / closed; every PJLink class 1 + 2 command as a preset |
| 1.7.3 | First build with everything together: all 1.7.2 work plus Surface backgrounds, text and graphics with a Word-style font picker, grid density, macro button and element list, Monitor pane with WATCHOUT timelines and the Timeline inspector, PJLink network scan, Stream Deck picture scaling and knob acceleration, web remote fixes (works in TC Cue, Monitor on the iPad, full-window background), projects saved as .edg; portable .exe only |
| 1.7.4 | Windows 11 Dark / Light looks (Mica or Acrylic, Windows accent colour) on every screen: Surface, TC Cue, TC Timeline, Mini window, start screen and the iPad / browser remote; AV icon set for Surface buttons, faders and knobs; help ticker at the bottom right; Devices as a pop-up window; larger view switch with the project name beside the menus; folders in the Surface Elements list; larger left-aligned Fire header |
| 1.7.5 | Fixes to 1.7.4: Devices window floats again and the icon picker shows its icons (styles had been lost); Windows 11 is the default look; Mini window resizable; start screen shows only a border on the selected mode; toolbar transport bigger and hidden in Surface mode |
| 1.7.6 | iPad / browser fader and monitor look like the PC Surface; Timeline inspector and monitor titles stay small; TC Timeline markers without glow and with their own colour; Surface panes resizable; select several Surface elements or markers (Ctrl / Shift + click) and edit what they share; Elements list works as layers (top = front, drag elements and folders); Surface header Edit / Show, Stream Deck and Remote aligned right |
| 1.7.7sch | Surface Schedule: press Surface buttons, or run TC Cue / TC Timeline cues, at set times; Schedule tab in the view switch; Day view as Column (like Outlook) or Row (like Hive) with 5 / 15 / 30 / 60 min grid, double-click to add, drag to move; one-time or repeating on chosen weekdays, with an end date or never; schedule items can hold their own commands; ⓘ help next to the title. Also: Always on top button on the Surface, softer glow, no glow under menus, drawers and pop-ups or round the Show pop-out, rename folders in the Elements list. Second update: Schedule is its own view (not a pop-up); 1 min grid step, −/+ zoom (buttons, numpad, Ctrl+/−, Ctrl+wheel); arrow keys move the selected time; shaded sections; new times named New; clicking a time keeps your place; File > Save a copy; WATCHOUT presets on any timeline; Stream Deck keys show timeline status (red / green / orange); Surface header split left / right. Third update: timecode clock hidden when no timecode view is used; At end can go to any cue number; Ctrl+8 / numpad * jumps the Schedule to now; Schedule multi-select with shared settings, Delete key, repeating times ask "only this day" or "whole entry", Ctrl+Z undo; Devices: WATCHOUT section name and protocol check boxes. Fourth update: Panel renamed Surface; copy / cut / paste / duplicate for elements, cues, markers and Schedule times (Ctrl+C / X / V / D, right-click, works across projects); unsaved dot in the title bar; transport and timecode only in TC views or while a cue runs; Schedule Week / Month / Year views; text can act as a button; Icon element; press state; transparency slider; ticker names; Fire label removed; Elements list Sort and Filter; drag page tabs to reorder; remote matches the PC. Fifth update: Elements Sort and Filter menus fixed; orange unsaved dot; a graphic can act as a button; iPad ticker and transparency fixed; selecting on the Surface highlights it in the Elements list and a collapsed folder pulses; Surface Edit page zoom and middle-button pan; Monitor density (Compact / Cozy / Airy); faint border on faders in use; WATCHOUT timeline lock / open / hands-off icons and Hardware status; Lightware MX2 matrix presets; NovaStar H series, COEX MX and NovaPro UHD Jr / VX presets Sixth update: Devices: new **Lighting consoles** section for grandMA2 (Telnet), grandMA3 (OSC), ChamSys MagicQ (OSC) and Avolites Titan (WebAPI) with a “Lighting console command” step, presets for each console, and console checks in the Monitor and on the remote (not yet tried on a real console); undo / redo everywhere (Ctrl+Z, Ctrl+Y, Ctrl+Shift+Z); Surface Edit: Align and Spacing for several elements, guide lines while moving, duplicate a page with all its elements; Graphic and Icon rotate 90° and flip; Stream Deck right-click Delete fixed; toggle buttons hide presets without a value; Hardware status moved to the Devices monitor; WATCHOUT monitor chips aligned; long pick-lists scroll; TC Timeline / TC Cue: Ctrl+E markers right of the playhead, Ctrl+8 / numpad * to the playhead, Esc deselects, markers stay inside their cue, Time of day toggle, cue-name column can be widened (drag or double-click) and long names scroll as a ticker; Help ▸ Keyboard shortcuts as a grouped list; the manual (`Show Captain Manual.html`) comes in the download next to the .exe Seventh update: Surface Align works like Microsoft Office (to the selection or the Screen frame, Distribute, exact row / column gap) with bigger, clearer buttons; lock elements; drag-box selection (left to right = fully inside, right to left = anything touched); cyan guide lines for the Screen frame; bigger Bold / Italic / align text buttons; an Icon's typed label shows at once; a Stretch background graphic keeps its rotate / flip on the remote; Hardware status opens under its director's line in the Devices monitor; Resolume value steps can Fade (ms) from an optional From value, Show Captain sends the in-between values; TC Cue / TC Timeline show the live system time (as timecode at the project fps) next to the Time of day button; manual updated (selection, align, lock, rotate) |
| 1.7.8 | TC Timeline: **External TC** source: follow incoming LTC, MIDI Timecode or Art-Net timecode (the timeline chases it, plays the cue under it and fires markers), with an input offset and Reset, and a follow mode for weak or dropped signals (Lock / Smooth / Continue); paused timecode turns amber (TC Cue, TC Timeline, mini window, iPad); the timecode glow works in the Windows 11 look; the playhead stays where a cue ended or was stopped; Send offset has a Reset button; no flash of the old look at start-up; the mouse wheel changes timecode, number boxes and lists only with Ctrl held (plain wheel scrolls), Surface knobs and Stream Deck dials still turn with the plain wheel; Surface positions now count from the centre (0,0 in the middle, so layouts can go left and above; older projects move to the centre automatically, nothing changes between elements; new elements start near 0,0; X / Y boxes in Properties); the iPad keeps 0,0 in the middle of its screen and scales to fit the furthest element, and with a frame it hides anything outside the frame; every Surface page has its own screen frame (sits on 0,0, resize from its corner; older projects copy their one frame to every page) |
| 1.7.9 | TC Timeline: **several timelines** per project (the Timelines list shows each as a folder of cues; only the open one runs; copy / paste cues and markers between timelines); marker flags sit in the middle of the cue layer and markers on the same frame share a +n badge that fans them out; Audio file output and Volume only show when Audio file is the source. Surface: **Background** tick on graphics (behind everything, clicks and drag-box go through in Edit mode); Ctrl+A selects all and the Elements list takes Shift / Ctrl+Shift range and Ctrl+click; Fit frame (Ctrl+0), Show all (Ctrl+1), Ctrl+F opens Show full screen and the main window stays in Edit; the Show window is a full-screen kiosk over the taskbar with window buttons in the top-right corner (hover, tap or swipe), Ctrl+F / Ctrl+W, F11 removed; very subtle press animation on buttons; text shrinks with the zoom and small Stream Deck / Monitor / Timeline inspector elements clip cleanly. iPad / Android remote: haptic buzz on buttons and ticks on sliders and knobs, with a Haptics on/off switch |
| 1.7.10 | New start page with your recent projects (open one straight from it), the view picker and a paged What's New from this version history; the start page uses the Windows 11 look by default, or the last theme you used; the start page opens at 60% of the screen it is on; the start page text follows Windows display scaling like any other app, with no extra zoom; Help ▸ About shows the version, creator and GitHub link; new Edit menu with Theme & fonts and Devices (Ctrl+K); the Theme & fonts button left the toolbar; the Keyboard shortcuts window is bigger; **Logitech MX Master 4 haptics** (Edit ▸ Mouse haptics, needs the free Haptic Web Plugin in Logi Options+): the mouse taps on Surface presses in Show, ticks as sliders and knobs move, taps on GO, ▶ Fire now and ▶ Test, on view and Edit / Show switches, and when an element snaps to a guide while dragging; on / off switch and Test tap |
| next build (after 1.7.10) | User guide inside the app: Help ▸ User guide and a button on the start page; 5 pane layout presets (Alt+1–5 save, Ctrl+1–5 recall, View menu, saved in the project); TC Cue panes can be resized, with the same spacing as the other views; Surface Edit: Elements and Properties float over the Surface and can be hidden; Show all is now Shift+Z; Ctrl+8 jumps to now again; the main window keeps its maximized state, size and position across view switches and restarts; paused timecode blinks dimmer; double-click the mini window to go back to the main window; remote haptics on sliders and knobs as strong as buttons; Logitech MX Master 4 haptics (taps on Surface presses, ticks on sliders and knobs); Surface: an icon on a button or macro is 60% of the element height (also on the iPad / web remote); Surface Edit: Shift keeps the aspect ratio when resizing, Alt resizes from the centre, or both together; a ? button (user guide) at the right of the status bar in every view; no more brief TC Timeline flash when switching from TC Cue to Surface; Surface: button label text is 15% of the element height (also on the iPad / web remote); Surface: Label position option for buttons and macros (Inside / Above / Below the button), also on the iPad / web remote; Edit ▸ Defaults for new elements (label position, label size, icon size, label gap, size, colour, transparency, button mode, fader/knob/icon/text options), per-button Label size / Icon size / Label gap; Label position (above/below) also for faders, knobs and Icon elements; Theme & fonts: pressing Enter in the name box now saves the theme; mode tabs centred in the window; Surface: Schedule / Edit / Show / Always on top / Stream Deck / Remote move to the right of the Save / Mini window / Devices row, add buttons get the full row; Surface Elements list: several selected elements move into a folder together (drag, Folder in Properties, or + Folder) and keep their layering order; Elements list header on two lines (page info under the title) |

## Files
| File | Role |
|---|---|
| `main.js` | Electron main process: windows, menus, file dialogs, projects, UDP, IPC |
| `preload.js` | Safe bridge between main and the renderer (`window.native`) |
| `tc.js` | Timecode maths, LTC/MTC/Art-Net/OSC encoders |
| `commands.js` | Marker/fire command runner (TCP, UDP, OSC, HTTP, PJLink, grandMA2 Telnet login, wait) |
| `ntp.js` | SNTP client; regional pool from the PC's time zone |
| `remote.js` + `remote/index.html` | LAN web server for the Fire page (default port 8088); also takes Companion / HTTP presses |
| `streamdeck.js` | Stream Deck over USB: model layouts, hot-plug, key / strip images, input events (`@elgato-stream-deck/node`) |
| `launcher/index.html` | Start screen: TC Cue / TC Timeline / Surface |
| `renderer/` | TC Timeline + Surface UI (`app.js`), styles, LTC AudioWorklet, mini window (shared) |
| `renderer-basic/` | TC Cue UI (from v1.1.0) |
| `test/` | `npm test` — timecode, LTC decode, MTC, Art-Net, OSC. `test/panel-pages.js` — Surface pages, page bar and screen frame (`xvfb-run -a npx electron --no-sandbox test/panel-pages.js --panel --sc-test`). `test/streamdeck-e2e.js` — Stream Deck end-to-end in the real app with a simulated deck (`xvfb-run -a npx electron --no-sandbox test/streamdeck-e2e.js --panel --sc-test` on Linux, `npm run test:deck` on Windows) |

## Build
Needs Node.js 20+. Run `build.bat` (or `npm install && npm test && npm run dist`); the portable .exe lands in `dist/` (the installer target is off for now; add `nsis` back to the `dist` script to build it). `npm start` runs it without building.
macOS: `npm run dist:mac` makes `Show-Captain-<version>-mac-arm64.zip` (Apple Silicon) and `-mac-x64.zip` (Intel). They are not signed with an Apple Developer ID.

## Running on macOS
1. Unzip the file for your Mac (Apple menu → About This Mac: "Apple M…" chip = arm64, "Intel" = x64) and drag **Show Captain.app** into Applications.
2. Because the app is not signed by Apple, run this once in Terminal:
   `xattr -cr "/Applications/Show Captain.app" && codesign --force --deep --sign - "/Applications/Show Captain.app"`
3. Open it. Allow the microphone prompt (used only to name audio devices) and the local-network prompt (needed for Art-Net, OSC and the iPad remote).
Notes: MIDI timecode to other apps on the same Mac goes through the built-in IAC Driver (Audio MIDI Setup → MIDI Studio → IAC Driver → "Device is online"). F1–F12 cue keys may need the fn key. "Set system clock" in NTP sync is Windows-only; macOS keeps its own clock synced automatically.
