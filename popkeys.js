// Show window keys: Ctrl+F / Ctrl+W on Windows+Linux, Cmd+F / Cmd+W on Mac (Ctrl stays off on Mac so it can't clash).
function popKey(input, platform) {
  if (input.type !== 'keyDown' || input.shift || input.alt) return null;
  const mod = platform === 'darwin' ? (input.meta && !input.control) : input.control;
  if (!mod) return null;
  const k = String(input.key).toLowerCase();
  return k === 'f' ? 'fullscreen' : k === 'w' ? 'close' : null;
}
module.exports = { popKey };
// Mac: Cmd+F / Cmd+W are menu shortcuts (the app menu gets key equivalents first, whichever window has the keyboard).
// While the Show window is open full screen, or has focus, they act on it even when macOS left focus on the main window.
function macMenuKey(key, s) {
  const onPop = s.popAlive && (s.popKiosk || s.focusedIsPop);
  if (key === 'f') return onPop ? (s.popKiosk ? 'pop-exit' : 'pop-enter') : 'page';     // 'page': the focused page handles Cmd+F as before
  if (key === 'w') return onPop ? 'pop-close' : 'close-focused';
  return null;
}
module.exports.macMenuKey = macMenuKey;
