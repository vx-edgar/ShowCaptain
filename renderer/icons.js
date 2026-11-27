/* Surface icons: a small, plain line set for AV control, drawn for Show Captain (24 × 24 grid, 1.75 stroke, round ends).
   Shared by the Surface (renderer/app.js) and the iPad / browser remote (remote.js serves it at /icons.js).
   The colour comes from CSS (currentColor): on a Surface button it is a soft version of the text colour that suits the
   button's colour (light on dark buttons, dark on light ones), never full white or black.
   SCIcons.list = [{ k, n (name), g (group) }] · SCIcons.svg(key) = '<svg …>' or '' */
(function (root) {
  'use strict';
  // [key, name, group, path data]; a path starting with '*' is filled instead of stroked
  const I = [
    ['play', 'Play', 'Transport', 'M8 5.5v13l10.5-6.5z'],
    ['pause', 'Pause', 'Transport', 'M8.5 5.5v13M15.5 5.5v13'],
    ['stop', 'Stop', 'Transport', 'M7 6h10a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1z'],
    ['record', 'Record', 'Transport', 'M12 6.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11z|*M12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z'],
    ['prev', 'Previous', 'Transport', 'M17.5 6.5 10 12l7.5 5.5zM6.5 6v12'],
    ['next', 'Next', 'Transport', 'M6.5 6.5 14 12l-7.5 5.5zM17.5 6v12'],
    ['rewind', 'Rewind', 'Transport', 'M11.5 7 5 12l6.5 5zM19 7l-6.5 5 6.5 5z'],
    ['ffwd', 'Fast forward', 'Transport', 'M5 7l6.5 5L5 17zM12.5 7 19 12l-6.5 5z'],
    ['loop', 'Loop', 'Transport', 'M16.5 4 19.5 7l-3 3M4.5 11.5V9.5a2.5 2.5 0 0 1 2.5-2.5h12.5M7.5 20l-3-3 3-3M19.5 12.5v2a2.5 2.5 0 0 1-2.5 2.5H4.5'],
    ['go', 'GO', 'Transport', 'M4.5 12h14M13.5 6.5 19 12l-5.5 5.5'],
    ['cue', 'Cue / marker', 'Transport', 'M6.5 21V4M6.5 4.5h11l-2.5 4 2.5 4h-11'],
    ['timer', 'Timer', 'Transport', 'M12 7a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM12 10.5V14l2 1.5M10 3h4'],

    ['volume', 'Volume', 'Audio', 'M4 9.5h3L11.5 6v12L7 14.5H4zM15 9.2a4 4 0 0 1 0 5.6M17.6 6.6a7.5 7.5 0 0 1 0 10.8'],
    ['volume-low', 'Volume low', 'Audio', 'M5.5 9.5h3L13 6v12l-4.5-3.5h-3zM16.5 9.2a4 4 0 0 1 0 5.6'],
    ['mute', 'Mute', 'Audio', 'M4 9.5h3L11.5 6v12L7 14.5H4zM15.5 9.5l5 5M20.5 9.5l-5 5'],
    ['mic', 'Microphone', 'Audio', 'M12 3.5a2.75 2.75 0 0 0-2.75 2.75v5.5a2.75 2.75 0 0 0 5.5 0v-5.5A2.75 2.75 0 0 0 12 3.5zM6.5 11.5a5.5 5.5 0 0 0 11 0M12 17v3.5M9 20.5h6'],
    ['mic-off', 'Microphone off', 'Audio', 'M14.75 9.5V6.25a2.75 2.75 0 0 0-5.3-1M9.25 9.5v2.25a2.75 2.75 0 0 0 4.4 2.2M6.5 11.5a5.5 5.5 0 0 0 9.2 4.1M17.5 11.5a5.4 5.4 0 0 1-.4 2M12 17v3.5M9 20.5h6M4.5 4.5l15 15'],
    ['headphones', 'Headphones', 'Audio', 'M4.5 17v-4a7.5 7.5 0 0 1 15 0v4M4.5 14.5h2a1 1 0 0 1 1 1v3.5a1 1 0 0 1-1 1h-1a1 1 0 0 1-1-1zM19.5 14.5h-2a1 1 0 0 0-1 1v3.5a1 1 0 0 0 1 1h1a1 1 0 0 0 1-1z'],
    ['speaker', 'Speaker', 'Audio', 'M7 3.5h10a1 1 0 0 1 1 1v15a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1v-15a1 1 0 0 1 1-1zM12 11.5a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 7h.01'],
    ['music', 'Music', 'Audio', 'M9 17.5V6l10-2v11.5M9 17.5a2 2 0 1 1-4 0 2 2 0 0 1 4 0zM19 15.5a2 2 0 1 1-4 0 2 2 0 0 1 4 0z'],

    ['projector', 'Projector', 'Video', 'M4.5 8h15a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-15a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2zM15.5 10a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM6 12.5h4M6 17v2M18 17v2'],
    ['display', 'Screen', 'Video', 'M4.5 4.5h15a1.5 1.5 0 0 1 1.5 1.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 15V6a1.5 1.5 0 0 1 1.5-1.5zM9 20h6M12 16.5V20'],
    ['blackout', 'Blackout', 'Video', 'M4.5 4.5h15a1.5 1.5 0 0 1 1.5 1.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 15V6a1.5 1.5 0 0 1 1.5-1.5zM9 20h6M12 16.5V20|*M5.5 7h13v7.5h-13z'],
    ['camera', 'Camera', 'Video', 'M5 7h9a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2zM16 10.5l5-3v9l-5-3'],
    ['film', 'Video clip', 'Video', 'M5.5 3.5h13a1.5 1.5 0 0 1 1.5 1.5v14a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 19V5a1.5 1.5 0 0 1 1.5-1.5zM8 3.5v17M16 3.5v17M4 8h4M4 12h4M4 16h4M16 8h4M16 12h4M16 16h4'],
    ['image', 'Picture', 'Video', 'M5 5h14a1.5 1.5 0 0 1 1.5 1.5v11A1.5 1.5 0 0 1 19 19H5a1.5 1.5 0 0 1-1.5-1.5v-11A1.5 1.5 0 0 1 5 5zM9 8.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zM20.5 16l-5-5-8 8'],
    ['input', 'Input / source', 'Video', 'M10.5 4h8a1.5 1.5 0 0 1 1.5 1.5v13a1.5 1.5 0 0 1-1.5 1.5h-8M3.5 12h10M10.5 8.5 14 12l-3.5 3.5'],
    ['switch', 'Switcher', 'Video', 'M3.5 7h4l9 10h4M3.5 17h4l3-3.3M13.5 10.3l3-3.3h4M18 4.5 20.5 7 18 9.5M18 14.5l2.5 2.5-2.5 2.5'],
    ['fade', 'Fade', 'Video', 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16z|*M12 4a8 8 0 0 1 0 16z'],
    ['layers', 'Layers', 'Video', 'M12 4l8 4-8 4-8-4zM4 12l8 4 8-4M4 16l8 4 8-4'],
    ['multiview', 'Multiview', 'Video', 'M5 4.5h5a.5.5 0 0 1 .5.5v5a.5.5 0 0 1-.5.5H5a.5.5 0 0 1-.5-.5V5a.5.5 0 0 1 .5-.5zM14 4.5h5a.5.5 0 0 1 .5.5v5a.5.5 0 0 1-.5.5h-5a.5.5 0 0 1-.5-.5V5a.5.5 0 0 1 .5-.5zM5 13.5h5a.5.5 0 0 1 .5.5v5a.5.5 0 0 1-.5.5H5a.5.5 0 0 1-.5-.5v-5a.5.5 0 0 1 .5-.5zM14 13.5h5a.5.5 0 0 1 .5.5v5a.5.5 0 0 1-.5.5h-5a.5.5 0 0 1-.5-.5v-5a.5.5 0 0 1 .5-.5z'],

    ['light', 'Light', 'Lighting', 'M9.5 17.5h5M10.5 20.5h3M12 3.5a6 6 0 0 0-3.6 10.8c.7.5 1.1 1.3 1.1 2.2v1h5v-1c0-.9.4-1.7 1.1-2.2A6 6 0 0 0 12 3.5z'],
    ['bright', 'Brightness', 'Lighting', 'M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zM12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4'],
    ['spot', 'Spotlight', 'Lighting', 'M9 3.5h6l-.8 5h-4.4zM9.8 8.5 5 20.5h14l-4.8-12'],
    ['strobe', 'Strobe', 'Lighting', 'M13 3 5.5 13.5h5.5l-1 7.5 7.5-10.5H12z'],
    ['curtain', 'Curtain', 'Lighting', 'M3 4h18M5.5 4v16c3-3.5 4.5-9 4.5-16M18.5 4v16c-3-3.5-4.5-9-4.5-16'],
    ['haze', 'Haze', 'Lighting', 'M4 9.5h10a2.5 2.5 0 1 0-2.5-2.5M4 13.5h15a2.5 2.5 0 1 1-2.5 2.5M4 17.5h7'],

    ['power', 'Power', 'Control', 'M12 4v7.5M7.5 6.8a7 7 0 1 0 9 0'],
    ['lock', 'Lock', 'Control', 'M7.5 10.5h9a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2v-5.5a2 2 0 0 1 2-2zM8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5'],
    ['home', 'Home', 'Control', 'M4 11l8-6.5 8 6.5M6 9.5V20h12V9.5'],
    ['tune', 'Settings', 'Control', 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM9 15a2 2 0 1 0 0 4 2 2 0 0 0 0-4z'],
    ['network', 'Network', 'Control', 'M3.5 9.5a12 12 0 0 1 17 0M6.5 12.5a7.8 7.8 0 0 1 11 0M9.5 15.5a3.6 3.6 0 0 1 5 0|*M12 17.6a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 0 0 0-2.4z'],
    ['refresh', 'Reset', 'Control', 'M19.5 12a7.5 7.5 0 1 1-2.2-5.3M19.5 4.5V8H16'],
    ['warning', 'Warning', 'Control', 'M12 4.5l8.5 15h-17zM12 10v4M12 16.8h.01'],
    ['check', 'OK', 'Control', 'M5 12.5l4.5 4.5L19 7.5'],
    ['close', 'Off / close', 'Control', 'M6.5 6.5l11 11M17.5 6.5l-11 11'],
    ['plus', 'Up / plus', 'Control', 'M12 5v14M5 12h14'],
    ['minus', 'Down / minus', 'Control', 'M5 12h14'],
    ['up', 'Up', 'Control', 'M6 14.5l6-6 6 6'],
    ['down', 'Down', 'Control', 'M6 9.5l6 6 6-6'],
    ['left', 'Left', 'Control', 'M14.5 6l-6 6 6 6'],
    ['right', 'Right', 'Control', 'M9.5 6l6 6-6 6'],
    ['middle-finger', 'Middle finger', 'Fun', 'M10.5 12V4.5a1.5 1.5 0 0 1 3 0V12|M10.5 11.5V10.5a1.5 1.5 0 0 0-3 0V14|M13.5 11v-.5a1.5 1.5 0 0 1 3 0V14|M16.5 12a1.5 1.5 0 0 1 3 0v3|M7.5 14v1.5A5.5 5.5 0 0 0 13 21h.5a6 6 0 0 0 6-6|M7.5 14.5 5.8 13.2a1.3 1.3 0 0 0-2 1.6L6 18']
  ];
  const BY = Object.create(null);
  for (const [k, n, g, d] of I) BY[k] = { k, n, g, d };
  function svg(key) {
    const ic = BY[key];
    if (!ic) return '';
    const parts = ic.d.split('|').map((p) => (p[0] === '*' ? `<path d="${p.slice(1)}" fill="currentColor" stroke="none"/>` : `<path d="${p}"/>`)).join('');
    return `<svg class="scico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${parts}</svg>`;
  }
  root.SCIcons = { list: I.map(([k, n, g]) => ({ k, n, g })), svg, has: (k) => !!BY[k] };
})(typeof window !== 'undefined' ? window : globalThis);
