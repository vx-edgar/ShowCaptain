# Known issues and limits

Open problems, untested areas and deliberate limits. Remove an entry when it is fixed, with the version.

## Open

- **TC Cue with the iPad pressing Surface toggles, in a show with very large pictures (not measured).** The fast-save fix of 1.7.14
  covers TC Timeline and Surface. In TC Cue the hidden Surface engine still sends the whole Surface (pictures included) to main and
  on to TC Cue after each toggle press. Measure with a variant of `test/timing-save.js` before changing it.
- **TC Cue has its own copy of the clock and outputs** (`renderer-basic/app.js`, 117 of its 121 functions have a twin in
  `renderer/app.js`). A timing fix must be checked in both. Planned: one shared timecode engine (2.0).
- **Surface drawing exists twice** (PC `renderer/app.js` and iPad `remote/index.html`). Kept in step by hand and by the `remote-*` tests.
- **iPad remote, no screen frame:** a Stretch graphic laid over all elements is drawn as a normal element, not as a full-window
  background (since centred coordinates in 1.7.8, the remote view adds a screen margin around the elements, so the graphic never
  covers it). With a screen frame it works. Needs Edgar's call on the intended look.
- **`renderer/app.js` is about 9,500 lines** in one closure. Find parts by section heading (MODULES.md). Splitting it is on the roadmap.
- **Most device presets are untested on real equipment.** See DEVICE_INTEGRATIONS.md.

## Limits by design

- Only one Show Captain runs at a time on a PC (1.7.14). A one-view test build and the full app also count as one: the second start
  brings the running one to the front. A test build and the full app share the same session.
- Haptics on tablets: Android only (iPad Safari cannot vibrate).
- iPad remote is plain HTTP on the local network; protect it with the PIN.
- Builds are not code-signed: Windows SmartScreen may warn on a new PC.
- Settings saved by 1.7.14 keep Surface pictures in `settings-media.json`; going back to 1.7.13 or older loses the pictures from the
  open session (not from saved projects).

## Test environment notes

- App tests run headless on Linux under `xvfb-run`; many use fixed local ports, so run them one at a time.
- The floating Elements / Properties panels cover parts of the Surface in a small window; tests that click the Surface place
  elements clear of them or use a wider window.
