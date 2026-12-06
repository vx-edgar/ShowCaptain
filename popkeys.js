// Show window keys: Ctrl+F / Ctrl+W on Windows+Linux, Cmd+F / Cmd+W on Mac (Ctrl stays off on Mac so it can't clash).
function popKey(input, platform) {
  if (input.type !== 'keyDown' || input.shift || input.alt) return null;
  const mod = platform === 'darwin' ? (input.meta && !input.control) : input.control;
  if (!mod) return null;
  const k = String(input.key).toLowerCase();
  return k === 'f' ? 'fullscreen' : k === 'w' ? 'close' : null;
}
module.exports = { popKey };
