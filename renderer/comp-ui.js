'use strict';
// Companion modules (Devices ▸ Companion modules): drawing and reading the input fields a Companion module describes
// (its connection settings and its action options), and turning a module preset into Show Captain steps. No app state in here.
// Field types handled: textinput, textwithvariables, secret-text, number, checkbox, dropdown, multidropdown, colorpicker,
// custom-variable (as text), static-text. Anything else (bonjour-device …) is drawn as a plain text box.
// A field's "show only when…" function (isVisibleFn) is NOT run: every field is always shown.
window.SCComp = (function () {
  const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const toHex = (n) => '#' + (Number(n) >>> 0 & 0xffffff).toString(16).padStart(6, '0');
  const choicesOf = (f) => (Array.isArray(f.choices) ? f.choices.filter((c) => c && c.id !== undefined).slice(0, 2000) : []);
  const isSecret = (f) => f.type === 'secret-text';

  // the value a new field starts with
  function defaultOf(f) {
    if (f.type === 'static-text') return undefined;
    if (f.default !== undefined) return JSON.parse(JSON.stringify(f.default));
    switch (f.type) {
      case 'checkbox': return false;
      case 'number': return f.min !== undefined ? f.min : 0;
      case 'multidropdown': return [];
      case 'dropdown': { const c = choicesOf(f)[0]; return c ? c.id : ''; }
      case 'colorpicker': return 0;
      default: return '';
    }
  }
  function defaults(fields) {
    const o = {};
    for (const f of fields || []) { if (!f || typeof f.id !== 'string') continue; const d = defaultOf(f); if (d !== undefined) o[f.id] = d; }
    return o;
  }

  // one field -> HTML. attr = the data attribute that names the field in the DOM (data-cf for settings, data-so for action options)
  function fieldHtml(f, v, attr) {
    if (!f || typeof f.id !== 'string') return '';
    const id = esc(f.id), label = esc(f.label || f.id), tip = f.tooltip ? ` title="${esc(f.tooltip)}"` : '', a = `${attr}="${id}"`, req = f.required ? ' <b class="req" title="Required">*</b>' : '';
    if (f.type === 'static-text') return `<div class="sf wide muted compstatic">${f.label ? `<b>${label}</b> ` : ''}${esc(String(f.value ?? '').replace(/<[^>]*>/g, ''))}</div>`;
    let ctl;
    switch (f.type) {
      case 'checkbox': return `<label class="check sf wide"${tip}><input type="checkbox" ${a}${v ? ' checked' : ''}> ${label}</label>`;
      case 'number': ctl = `<input type="number" ${a} value="${esc(v)}"${f.min !== undefined ? ` min="${esc(f.min)}"` : ''}${f.max !== undefined ? ` max="${esc(f.max)}"` : ''}${f.step ? ` step="${esc(f.step)}"` : ' step="any"'}>`; break;
      case 'dropdown': {
        const cs = choicesOf(f);
        if (f.allowCustom || !cs.length) { ctl = `<input type="text" ${a} value="${esc(v)}" spellcheck="false"${cs.length ? ` list="${id}-dl-${attr}"` : ''}>${cs.length ? `<datalist id="${id}-dl-${attr}">${cs.map((c) => `<option value="${esc(c.id)}">${esc(c.label)}</option>`).join('')}</datalist>` : ''}`; break; }
        const known = cs.some((c) => String(c.id) === String(v));
        ctl = `<select ${a}>${known ? '' : `<option value="${esc(v)}" selected>${esc(v === '' || v === undefined ? '—' : v)}</option>`}${cs.map((c) => `<option value="${esc(c.id)}"${String(c.id) === String(v) ? ' selected' : ''}>${esc(c.label ?? c.id)}</option>`).join('')}</select>`;
        break;
      }
      case 'multidropdown': {
        const cs = choicesOf(f), on = new Set((Array.isArray(v) ? v : []).map(String));
        ctl = `<select multiple size="${Math.min(6, Math.max(2, cs.length))}" ${a}>${cs.map((c) => `<option value="${esc(c.id)}"${on.has(String(c.id)) ? ' selected' : ''}>${esc(c.label ?? c.id)}</option>`).join('')}</select>`;
        break;
      }
      case 'colorpicker': ctl = `<input type="color" ${a} value="${typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : toHex(v)}">`; break;
      case 'secret-text': ctl = `<input type="password" ${a} value="${esc(v)}" spellcheck="false" autocomplete="off">`; break;
      default: ctl = `<input type="text" ${a} value="${esc(v)}" spellcheck="false">`;
    }
    return `<label class="sf wide"${tip}>${label}${req}${ctl}</label>`;
  }

  // the value in a form control -> what the module expects for that field
  function readValue(el, f) {
    switch (f.type) {
      case 'checkbox': return !!el.checked;
      case 'number': { const n = Number(el.value); return el.value === '' || !Number.isFinite(n) ? (f.default !== undefined ? f.default : 0) : n; }
      case 'multidropdown': { const cs = choicesOf(f); return [...el.selectedOptions].map((o) => { const c = cs.find((x) => String(x.id) === o.value); return c ? c.id : o.value; }); }
      case 'dropdown': { const c = choicesOf(f).find((x) => String(x.id) === el.value); return c ? c.id : el.value; }
      case 'colorpicker': { const n = parseInt(String(el.value).slice(1), 16) || 0; return f.returnType === 'string' ? el.value : n; }
      default: return el.value;
    }
  }

  // a module preset { id, category, name, acts:[{actionId, options, delay}] } -> Show Captain steps for one connection
  function presetSteps(p, connId) {
    const steps = [];
    p.acts.forEach((a, i) => {
      if (a.delay > 0 && i > 0) steps.push({ type: 'wait', ms: Math.min(600000, Math.round(a.delay)) });
      steps.push({ type: 'companion', conn: connId, act: a.actionId, opts: JSON.parse(JSON.stringify(a.options || {})) });
    });
    return steps;
  }

  // config form: the module's fields with the values in conn.config / conn.secrets
  function configHtml(fields, conn) {
    return (fields || []).map((f) => fieldHtml(f, isSecret(f) ? (conn.secrets || {})[f.id] : (conn.config || {})[f.id], 'data-cf')).join('');
  }
  return { esc, defaults, defaultOf, fieldHtml, readValue, presetSteps, configHtml, isSecret };
}());
