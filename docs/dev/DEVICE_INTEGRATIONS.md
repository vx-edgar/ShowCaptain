# Device integrations

Every device Show Captain talks to, how, where the commands came from, and whether they have been tried on real
equipment. Rule: commands come only from makers' documents (or a published Bitfocus Companion module); anything guessed
is marked here and in the code. When something is confirmed on real gear, change "No" to the date and who checked it.

Code: presets and step building in `renderer/app.js` "devices (WATCHOUT · Resolume · …)"; sending in `commands.js`
(TCP, UDP, OSC, HTTP, PJLink, AWJ, PixelHue, NovaStar COEX, grandMA2 Telnet); status checks in `monitor.js`; device search in `devscan.js` (IPC `dev:scan`, must stay in package.json build files);
WATCHOUT 7 API links in `wo7.js`. Every TCP / UDP / HTTP command has a timeout and reports its reply as success or failure.

| Device | Protocol, port | Source | Real gear tested | Test with fake device |
|---|---|---|---|---|
| WATCHOUT 6 / 7 commands | WO6 text TCP 3040 (timelines by name) or WO7 HTTP API 3019 (by ID). Each step has `proto` ('' = as ticked in Devices, 'wo6', 'http'); separate WATCHOUT 6 and WATCHOUT 7 preset groups set it | Dataton docs | No | `devices-wo.js` |
| WATCHOUT 7 timelines monitor | HTTP 3019 `/v0/show`, `/v0/state`, SSE `/v2/sse`, `/v0/jump-to-time` | Companion WO7 module, a real 7.8.6 export for names; JSON fields not documented by Dataton | No (export file only) | `wo-timelines.js`, `wo7-parse.js`, `wo-hw.js` |
| Find devices (scan) | Art-Net ArtPoll UDP 6454 (we bind 6454, nodes answer by unicast); TCP port check 3019 / 3040 / 3017 WATCHOUT, 8099 vMix, 10606 AWJ, 9999 Event Master, 6107 LW3, 8001 COEX, 5200 NovaStar | Art-Net 4 spec rev 1.4 (ArtPoll layout, port, unicast replies read); ArtPollReply field positions NOT re-read; WATCHOUT ports from Dataton WO7 firewall page (3019, 3017) and WO6 article (3040). Not scanned: Millumin (OSC UDP only, docs name no TCP port / Bonjour name), NovaStar H (UDP 6000), Blackmagic (excluded by Edgar). A port answering = "probably", never proof | No | `devscan.js` |
| Resolume Arena / Avenue | OSC 7000 | Resolume OSC docs | No | `resolume-fade.js` |
| Hive (several queens) | OSC 8084 to the queen | Hive OSC command list | No | `hive-queens.js` |
| vMix | TCP API 8099, `FUNCTION ...` | vMix function reference, Companion module | No | `media-servers.js` |
| Millumin | OSC 5000 | anome/millumin-dev-kit OSC docs (V4, V5) | No | `media-servers.js` |
| StageWall Production | OSC UDP 47816 (`/stagewall/go 3`, `next`, `prev`, `play`, `pause`, `toggle`, `volume 0-1`, `display/<n>/volume 0-1`); HTTP 47815 `/status` used by the Monitor check. Step `stagewall`, `S.devices.stw` {port, webPort, pcs} | clintondue/StageWall-Production-Display-App README "Show control" and `chromium/control.js` (read, receiver not run) | No | `stagewall.js` |
| Kommander media server | WebSocket 1702, JSON `KommanderMsg_<Name>` after a login (`kommander.js`; the login values are copied from the Companion module) | bitfocus/companion-module-kommander-t3 `main.js` | No | `kommander.js` |
| Analog Way LivePremier / Aquilon / Zenith | AWJ JSON + 0x04, TCP 10606 | AWJ docs; TAKE fixed against Edgar's Aquilon simulator 2026-11-28 (firmware 4+: `$screenAuxGroup`, xTakeUp / xTakeDown) | Simulator only | `switchers.js` |
| Barco Event Master | JSON-RPC HTTP 9999 | Barco API | No | `switchers.js` |
| PixelHue P10 / P20 / P80 / Q8 | Unico HTTP API (token from device), 19998 | Companion pixelhue module | No | `switchers.js` |
| IDK MSD / FDX-S | `@` commands, TCP 1100 | IDK protocol docs | No | `switchers.js` |
| Lightware MX2 | LW3, TCP 6107 | Lightware LW3 docs (preset store guessed) | No | `switchers.js` |
| WyreStorm MX-0404-SCL | Text lines + LF, Telnet TCP 23 | WyreStorm "MX-0404-SCL API" v1.0 (Nov 2023). Doc has typos (examples `SETSW`, `SETEDID`); we send the syntax lines `SET SW in1 out1`. No login described. EDID, scaler and IR commands not added (use Custom). | No | `switchers.js` |
| NovaStar H series | JSON, UDP 6000 | NovaStar docs; screen / preset numbers sent minus 1 (guess) | No (Edgar has no NovaStar gear) | `novastar.js` |
| NovaStar MX / COEX | HTTP 8001 (firmware 1.5+), close VMP | COEX API | No | `novastar.js` |
| NovaStar NovaPro UHD Jr / VX | hex, TCP 5200 | NovaStar protocol | No | `novastar.js` |
| grandMA2 | Telnet TCP 30000 with login | MA docs, Companion module; some command forms unverified | No | `lighting.js` |
| grandMA3 | OSC `/cmd` 8000 | MA docs, Companion module; some forms unverified | No | `lighting.js` |
| ChamSys MagicQ | OSC 8000 | Companion module | No | `lighting.js` |
| Avolites Titan (v14+) | HTTP 4430 `/titan/script/2/...` | Companion module | No | `lighting.js` |
| Obsidian NX2 / ONYX | Telnet TCP (port 2323 is only the manual's example, set in ONYX), lines ended by CR: `GQL n`, `PQL n`, `RQL n`, `GTQ n,c`, `SQL n,0-255`, `CLRCLR`, `RAQL`, `RAQLDF`, `RAQLO`, `RAO` | Obsidian ONYX manual "Telnet and UDP commands". OSC mapping PDF (files.obsidiancontrol.com) could not be read, so OSC is not used. No GO BACK / GM / blackout documented. CR vs CRLF ending unverified | No | `lighting.js` |
| Yamaha CL / QL / RIVAGE PM / TF / DM3 / DM7 (Audio consoles) | RCP text lines + LF, TCP 49280: `set MIXER:Current/<InCh\|StInCh\|Mix\|Mtrx\|St\|DCA>/Fader/<Level\|On> X 0 val` (X 0-based, level 1/100 dB, -32768 = off), `set MIXER:Current/MuteMaster\|MuteGrpCtrl/On`, scenes `ssrecall_ex MIXER:Lib/Scene n` (CL/QL), `ssrecall_ex scene_a\|b n` (TF, DM3), `ssrecallt_ex MIXER:Lib/Scene "n.00"` (RIVAGE), `ssrecallt_ex scene_a\|b "n.00"` (DM7). Replies `ERROR …` make the step fail | Yamaha RCP parameter lists (copied in bitfocus/companion-module-yamaha-rcp `schemas/`) and its source. Scene text form "n.00" for RIVAGE / DM7 inferred from the parameter list default | No | `audio.js` |
| DiGiCo SD / Quantum | OSC UDP to the console's Rcv port (7001 only an example): `/Input_Channels\|Aux_Outputs\|Group_Outputs\|Matrix_Outputs\|Control_Groups\|Multis/n/fader` (float dB -150..10), `/…/mute` (float 0/1), `/Snapshots/Fire_Next_Snapshot`, `Fire_Prev_Snapshot`, `/Snapshots/Recall_Snapshot/n`, `/Macros/Buttons/press i` | bitfocus/companion-module-digico-osc (`digico_osc.csv`, `digico_entities.csv`, HELP.md). Snapshot index base unverified | No | `audio.js` |
| Allen & Heath SQ / dLive / Avantis / Qu / CQ / GLD | MIDI bytes over TCP 51325 (dLive Surface 51328). Scene = `BN 00 bank CN prog` (bank = (scene-1) div 128). SQ mute = NRPN `BN 63 msb BN 62 lsb BN 06 00 BN 26 0/1` (bases in `AH_SQ_NRPN`). dLive mute = Note On `9N+off note 7F` (on) / `3F` (off), offsets in `AH_DL`. Only scenes + custom bytes for Avantis / Qu / CQ / GLD | bitfocus/companion-module-allenheath-sq, -dlive, -avantis, -qu, -cq, -gld (source); the makers' MIDI protocol PDFs not read from here | No | `audio.js` |
| Midas M32 / M32R | OSC UDP 10023 (Behringer X32 protocol): `/ch/NN/mix/fader` (float 0-1, four-step dB law in `x32Float`), `/ch/NN/mix/on` (1 = not muted), `/dca/n/fader`, `/dca/n/on`, `/config/mute/n`, `/-action/goscene\|gosnippet\|gocue i`. Monitor sends `/xinfo` | bitfocus/companion-module-behringer-x32 (source). Midas has no own document for these; Pro / Heritage / HD96 have no published protocol (HD96 module is reverse engineered), so left out | No | `audio.js` |
| Lawo mc² / ruby / diamond / crystal / sapphire | Ember+ over TCP (default 9000 assumed), step `ember` in `commands.js` -> `ember.js`: connect, read the root, find the parameter by path, set the value, disconnect. Library `emberplus-connection` (MIT) | Lawo's Ember+ spec, library authors say tested with Lawo Ruby, R3lay, MxGUI | No (fake Ember+ provider in the test) | `audio.js` |
| PJLink projectors | TCP 4352, class 1 / 2, network scan | PJLink spec; scan password default `panasonic` | No | `test-monitor.js` |
| Custom devices | TCP / UDP / OSC / HTTP, user's own commands | user | n/a | `switchers.js` |
| Bitfocus Companion modules (run inside Show Captain) | Module = Node program, child process per connection, Node IPC ("nodejs-ipc", module API 1.x only); host side in `companion.js` | `@companion-module/base` 1.15 sources (host-api `api.d.ts`, `ipc-wrapper.js`, `entrypoint.js`, `module-api/base.js`); API 2.x modules refused with a message. Done: init, config fields, config changes, actions, presets (down actions), status, log, run action. NOT done: feedbacks, variables, `$(var)` text, Bonjour, HTTP handler, action recorder, shared UDP, OSC via host, upgrade scripts for old steps | No (test module only) | `companion.js`, `companion-app.js` |
| Bitfocus Companion | In: HTTP POST `/api/press` (header `x-sc: 1`). Out: OSC 12321 presets | Companion docs | No | `remote-views.js` |
| Elgato Stream Deck (all models) | USB HID, `@elgato-stream-deck/node` | library | No (simulated decks) | `streamdeck-e2e.js`, `deck-*.js` |
| Logitech MX Master 4 haptics | Haptic Web Plugin, `local.jmw.nz:41443` | plugin docs | Pending (Edgar) | `mx-haptic.js`, `mx-haptic-e2e.js` |

## Hardware sign-off list

When real gear is available, the minimum to check per device (record the result in the table above):
1. Devices: add the unit, Test connection shows it online.
2. Fire one command of each kind from a Surface button and from a timeline marker.
3. Fire the same button from the iPad remote.
4. Pull the network cable: the button shows a failure within its timeout, nothing freezes, and it works again when plugged back.
5. Save the reply file where the device offers one (WATCHOUT: "Save WATCHOUT data…") so it can become a test.

NovaStar specifics (Edgar, 2026-11-27): H series "load preset 1" must load the first preset (if it loads the second, the minus-1 guess is wrong);
MX with VMP closed: Blackout then Normal; UHD Jr / VX: brightness 50 %, white test pattern, pattern off.
