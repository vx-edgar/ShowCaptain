# Build and release

## Edgar's build words

- "build surface" / "build tc cue" / "build tc timeline": a test build with only that view (opens straight in it, shows a TEST BUILD tag).
- "build all": wait until every thread with work in progress has finished and added it to the shared build copy, then one full build.
- Plain "build": ask which, unless it is obvious. Bump the patch version (1.7.13 -> 1.7.14).
- Only one combined build, never one per thread. Portable .exe only (no installer) until Edgar says otherwise. Windows only;
  no Mac builds until a major release.
- For every new task, ask Edgar whether it goes in the current build or the next one.

## How a build is made

GitHub Actions, workflow "Build Windows .exe", started by hand (Actions > Run workflow > `panel` / `cue` / `timeline` / `full`).
1. `app-tests` (Linux, 4 parts at once): every app test. Any failure stops here.
2. `build` (Windows): `npm ci`, `npm test`, licences page (`tools/make-licenses.js`), electron-builder portable .exe,
   manual and licences next to it.
3. Published as a pre-release `build-<version>-<type>-<run>` on the Releases page with the .exe, `Show Captain Manual.html`,
   licence files. Older builds stay there, so any earlier build can be downloaded again.

Version label: `scLabel` (falls back to `version`) in `package.json`. One-view builds: `build-panel.js`, `build-cue.js`,
`build-timeline.js` (factory `build-only.js`). Local build: `build.bat` or `npm run dist`.

## Every build needs (before starting it)

1. A row in the README "Version history" table (plain language, one row per version), committed with `[skip ci]`; paste it in the build message.
2. `docs/manual.html` updated: version line, What's new, any changed feature, guides, disclaimer. Copy it to the project files
   (`show-captain/manual/Show-Captain-Manual.html`).
3. In the build message: the download link, what is in it, and a short "Please check" list (one line per change, something Edgar can try).
4. While it runs, a progress card in the chat, updated as the steps finish.
5. Known-good builds: when Edgar has used a build in a real show, mark it (see ROADMAP H2) so it can always be found again.

## Where the code lives

All threads add their work to the shared build copy, branch `claude/project-thread-vu9xbg`, after its tests pass. Companion modules
(2.0) live on their own branch and never join regular builds.
