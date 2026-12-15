# Roadmap

From the development audit of 2026-11-29 (approved by Edgar: Stage A, six threads, these documents). Status as of 1.7.14.

## Stage A: protect what works

| | Item | Status |
|---|---|---|
| H1 | All app tests run before every build; out-of-date tests fixed | Done (1.7.14) |
| H2 | Main code copy holds the full history; known-good builds marked | Main updated to 1.7.14 work (2026-12-03). Protection against rewrite / delete: Edgar sets it in GitHub Settings > Branches |
| H3 | Crash-safe saving, `(backup).edg`, AutoSave like SketchUp, damaged session restored | Done (1.7.14) |
| H4 | One copy only, Windows kept awake, crashed windows reopen, error log | Done (1.7.14) |
| H5 | Timecode steady while saving (measured: 274 ms worst gap -> 44 ms) | Done for TC Timeline / Surface; TC Cue + iPad not measured yet |

## Stage B: work faster and safer

| | Item | Benefit | Risk |
|---|---|---|---|
| M1 | Developer documents (this folder) | threads start from facts, not history | none |
| M2 | Six threads, one owner per area (MODULES.md) | fewer collisions | low |
| M3 | Style checker for typing mistakes (unknown names) | catches bugs in the big file | very low |
| M4 | Split `renderer/app.js` by area without changing behaviour (device presets first) | smaller files per thread, fewer merge errors | medium, one area at a time with full tests |
| M5 | Share Surface drawing between PC and iPad (like `wo-tl.js`) | the remote-match rule becomes automatic | medium |
| M6 | Real-hardware sign-off (DEVICE_INTEGRATIONS.md) | know what is safe for a show | none |

## Stage C: 2.0 and later

- One shared timecode engine for TC Cue and TC Timeline (needs `timing-save.js`-style tests first).
- Modules split (Surface core, TC Cue / Timeline / Schedule as modules, Modules on/off).
- Trial mode and per-PC unlock keys: checked at start only, never during a show; main process only.
- Companion modules (own branch, never in regular builds).
- Later: keep-open connections for chatty devices, remote PIN retry limit, start-up time, code signing.

## Edgar's later list (not scheduled)

Companion-style Stream Deck pages; TC Cue audio playlist; Surface element list lock icon next to the eye; WATCHOUT director scan;
separate command presets for WATCHOUT 6 and 7 protocols; Surface access in full screen ("dmg file"); Schedule auto start when activated.
