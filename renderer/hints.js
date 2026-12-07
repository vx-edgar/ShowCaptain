/* Help ticker: instead of hover tooltips, the bottom-right of the status bar describes whatever the mouse is over
   (or whatever has keyboard focus). Text comes from, in order: a data-hint attribute, the HINTS table below,
   the element's title (moved into data-hint so Windows doesn't also pop up a tooltip), then aria-label / placeholder / label. */
(function () {
  'use strict';
  const editing = () => !!document.querySelector('.firepage.editing');
  const name = (el) => { const n = el.querySelector('.flabel, .fname, .ftx'); return n && n.textContent.trim() ? '"' + n.textContent.trim() + '"' : ''; };
  // [selector, text or function(el)]: the first match on the element or its parents wins
  const HINTS = [
    ['[data-p="copy"]', 'Save a copy: saves a dated copy of the project and keeps the current project open.'],
    ['#projBtn', 'File: new, open, save and recent projects.'],
    ['#viewSw [data-v="panel"]', 'Surface: your buttons, faders, knobs and monitors for running the show.'],
    ['#viewSw [data-v="cue"]', 'TC Cue: a simple list of timecode cues.'],
    ['#viewSw [data-v="timeline"]', 'TC Timeline: timecode cues laid out on a timeline, with markers that fire commands.'],
    ['#viewSw .vhome', 'Start screen: choose which part of Show Captain to open.'],
    ['#statePill', 'Timecode state: stopped, playing or paused.'],
    ['#projName', 'The open project. A dot next to it means there are unsaved changes.'],
    ['#btnGo', 'GO: start the selected cue from its start time (Enter).'],
    ['#themeBtn', 'Theme and fonts: colours, look, fonts and sizes for the whole app.'],
    ['#rate', 'Frame rate of the timecode that is generated and sent out.'],
    ['.cue-item .gobtn', 'GO: start this cue now.'],
    ['.cue-item', 'A cue. Click to select it and edit it on the right; double-click to GO.'],
    ['#seek', 'Position inside the running cue. Drag to jump.'],
    ['.source .tab[data-mode="native"]', 'Native generator: Show Captain makes the timecode itself.'],
    ['.source .tab[data-mode="file"]', 'Audio file: play an audio file and follow its time.'],
    ['#btnTod', 'Start the generator at the current time of day.'],
    ['#btnJump', 'Jump the timecode to the time in the Locate field.'],
    ['#btnPick', 'Choose the audio file to play.'],
    ['#fileDevice', 'Sound card output used for the audio file.'],
    ['#ltcDevice', 'Sound card output that carries the LTC timecode signal.'],
    ['#mtcPort', 'MIDI port that MIDI timecode (MTC) is sent to.'],
    ['#artLocal', 'Network adapter used to send Art-Net timecode.'],
    ['#artAuto', 'Fill in the broadcast address of the chosen network adapter.'],
    ['#tlSnap', 'Snap: cues and markers stick to whole seconds and to each other while dragging.'],
    ['#tlFollow', 'Follow: the timeline scrolls to keep the playhead in view.'],
    ['.lane-head', 'Cue lane. Click to select the cue.'],
    ['.lane-track', 'Drag a cue to move it, drag its edges to change its length, double-click to add a marker.'],
    ['.mk', 'Marker: fires its commands when the playhead passes. Drag to move it.'],
    ['#fireMode [data-mode="edit"]', 'Edit mode: add, move, resize and set up Surface elements.'],
    ['#fireMode [data-mode="show"]', 'Show mode: the Surface is live and elements fire when pressed.'],
    ['#fireTop', 'Always on top: keep the Surface window above all other windows.'],
    ['#fireAddBtn', 'Add a button that runs one or more commands.'],
    ['#fireAddSlider', 'Add a fader that sends a value while you drag it.'],
    ['#fireAddKnob', 'Add a knob that sends a value while you turn it.'],
    ['.fpg', (el) => (editing() ? 'Surface page. Click to open it, double-click to rename.' : 'Surface page. Click to open it.')],
    ['.fpg-add', 'Add a new Surface page.'],
    ['.fbtn.fmacro', (el) => 'Macro ' + name(el) + (editing() ? ': click to select, drag to move.' : ': press to fire the buttons it contains.')],
    ['.fbtn.toggle', (el) => 'Toggle button ' + name(el) + (editing() ? ': click to select, drag to move.' : ': press to switch it on or off.')],
    ['.fbtn', (el) => 'Button ' + name(el) + (editing() ? ': click to select, drag to move, drag the corner to resize.' : ': press to fire its commands.')],
    ['.fslider', (el) => 'Fader ' + name(el) + (editing() ? ': click to select, drag to move.' : ': drag to change the value.')],
    ['.fknob', (el) => 'Knob ' + name(el) + (editing() ? ': click to select, drag to move.' : ': drag up or down to turn it.')],
    ['.ftli', 'Timeline inspector: one WATCHOUT timeline, live.'],
    ['.fmon', 'Monitor: whether each device is online, ready for commands and sending feedback.'],
    ['.ftext', (el) => (editing() ? 'Text label: click to select, double-click to edit the text.' : 'Text label.')],
    ['.fimg', (el) => (editing() ? 'Graphic: click to select, drag to move.' : 'Graphic.')],
    ['.fdeck', 'Stream Deck: mirrors the buttons on the Stream Deck.'],
    ['.frow', 'Surface element. Click to select it; it is highlighted on the page.'],
    ['#remPort', 'Network port the remote page is served on.'],
    ['#remPin', 'PIN a browser must enter before it can use the Surface. Leave empty for none.'],
    ['#dkBri', 'Brightness of the Stream Deck keys.'],
    ['#dkModel', 'Which Stream Deck model to show.'],
    ['#devClose, #themeClose', 'Close this panel.'],
    ['#themePreset', 'Ready-made themes. Pick one, then adjust it below if you like.'],
    ['#themeLook', 'Look: the classic Show Captain style, or controls that look and behave like Windows 11.'],
    ['#themeSysAccent', 'Use the accent colour chosen in Windows Settings instead of the theme’s own.'],
    ['#themeBackdrop', 'Backdrop: Mica takes a soft tint from your wallpaper. Acrylic is frosted glass that lets the desktop show through faintly.'],
    ['#themeName', 'Name for saving your changes as your own theme.'],
    ['#themeSave', 'Save the current colours and fonts as a theme with the name above.'],
    ['#themeReset', 'Undo your changes and go back to the preset.'],
    ['#themeDelete', 'Delete this saved theme.'],
    ['#themeExport', 'Save this theme to a file to use on another PC.'],
    ['#themeImport', 'Load a theme from a file.'],
    ['#fontScan', 'List every font installed on this PC in the font fields.'],
    ['input[type="color"]', 'Pick a colour.']
  ];
  const IGNORE = 'html, body, main, .statusbar';

  function labelOf(el) {
    if (el.id) { const l = document.querySelector(`label[for="${CSS.escape(el.id)}"]`); if (l) return l.textContent.trim(); }
    const l = el.closest('label'); return l ? l.textContent.trim() : '';
  }
  function hintFor(start) {
    for (let el = start; el && el.nodeType === 1 && !el.matches(IGNORE); el = el.parentElement) {
      if (el.title) { el.dataset.hint = el.title; el.removeAttribute('title'); }     // ticker only: no Windows tooltip
      if (el.dataset.hint) return el.dataset.hint;
      for (const [q, t] of HINTS) if (el.matches(q)) { const s = typeof t === 'function' ? t(el) : t; if (s) return s; }
      const tag = el.tagName;
      if (/^(BUTTON|SELECT|INPUT|TEXTAREA|A)$/.test(tag) || el.getAttribute('role') === 'tab') {
        const t = el.getAttribute('aria-label') || labelOf(el) || el.getAttribute('placeholder') || (tag === 'BUTTON' || tag === 'A' ? el.textContent.trim() : '');
        if (t) return t.replace(/\s+/g, ' ');
      }
    }
    return '';
  }

  let box, txt, cur = null, anim = null;
  function show(s) {
    if (!txt || s === cur) return;
    cur = s; txt.textContent = s; box.classList.toggle('empty', !s);
    if (anim) { anim.cancel(); anim = null; }
    const over = txt.scrollWidth - box.clientWidth;
    if (s && over > 4 && txt.animate) {   // too long to fit: scroll it like a ticker, pause at both ends
      const ms = 1600 + over * 28;
      anim = txt.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(0)', offset: 0.2 }, { transform: `translateX(${-over}px)`, offset: 0.8 }, { transform: `translateX(${-over}px)` }],
        { duration: ms, iterations: Infinity, easing: 'ease-in-out' });
    }
  }
  function init() {
    const bar = document.querySelector('.statusbar'); if (!bar) return;
    box = document.createElement('span'); box.id = 'hintTicker'; box.className = 'hint-ticker empty'; box.setAttribute('aria-live', 'off');
    txt = document.createElement('span'); txt.className = 'hint-text'; box.appendChild(txt); bar.appendChild(box);
    if (window.native && window.native.openMail && !document.getElementById('bugBtn')) {      // Report a bug: opens an e-mail with the version filled in (same as the link in About)
      const g = document.createElement('button'); g.id = 'bugBtn'; g.className = 'bug-btn'; g.type = 'button'; g.textContent = 'Report a bug'; g.title = 'Report a bug: opens an e-mail with this version of Show Captain filled in'; g.setAttribute('aria-label', 'Report a bug');
      g.addEventListener('click', () => window.native.openMail()); bar.appendChild(g);
    }
    if (window.native && window.native.openManual && !document.getElementById('helpBtn')) {      // ? at the end of the bar: opens the user guide
      const q = document.createElement('button'); q.id = 'helpBtn'; q.className = 'help-q'; q.type = 'button'; q.textContent = '?'; q.title = 'User guide'; q.setAttribute('aria-label', 'User guide');
      q.addEventListener('click', () => window.native.openManual()); bar.appendChild(q);
    }
    document.addEventListener('mouseover', (e) => show(hintFor(e.target)), true);
    document.addEventListener('focusin', (e) => { if (e.target.matches(':focus-visible')) show(hintFor(e.target)); }, true);
    document.documentElement.addEventListener('mouseleave', () => show(''));
  }
  window.SCHints = { hintFor };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true }); else init();
})();
