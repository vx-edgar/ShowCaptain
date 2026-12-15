'use strict';
/* Show Captain — Scheduling module: the timing maths (no screen code here, so it can be tested on its own).
 * A schedule entry presses a Surface button (or macro) at a time of day, on chosen weekdays or on one date:
 *   { id, on, name, time: 'HH:MM' | 'HH:MM:SS', days: [0..6] (0 = Sunday), date: '' | 'YYYY-MM-DD', target: <element id>, late: minutes,
 *     from: '' | 'YYYY-MM-DD', until: '' | 'YYYY-MM-DD', skip: ['YYYY-MM-DD'] }   (from / until: the repeating times are only used between these dates;
 *     skip: single days left out of a repeating time, "delete only this day")
 * "late": if the PC was asleep or Show Captain was closed at that time, still press it when it comes back within
 * that many minutes (0 = only right on time).
 */
(function (root) {
  const isObj = (x) => x && typeof x === 'object' && !Array.isArray(x);
  const pad = (n) => String(n).padStart(2, '0');
  const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
  const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  function parseTime(t) {
    const m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(String(t || '').trim());
    if (!m) return null;
    const h = +m[1], mi = +m[2], s = m[3] ? +m[3] : 0;
    return h < 24 && mi < 60 && s < 60 ? { h, mi, s } : null;
  }
  function parseDate(d) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(d || '').trim());
    if (!m) return null;
    const y = +m[1], mo = +m[2] - 1, da = +m[3];
    const t = new Date(y, mo, da);
    return t.getFullYear() === y && t.getMonth() === mo && t.getDate() === da ? { y, mo, da } : null;
  }
  const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  let idn = 0;
  const mkid = () => 's' + Date.now().toString(36) + (idn++).toString(36);

  function cleanEntry(e) {
    if (!isObj(e)) return null;
    const tm = parseTime(e.time);
    const days = Array.isArray(e.days) ? [...new Set(e.days.map(Number).filter((d) => ALL_DAYS.includes(d)))].sort() : ALL_DAYS.slice();
    return {
      id: typeof e.id === 'string' && e.id ? e.id.slice(0, 24) : mkid(),
      on: e.on !== false,
      name: String(e.name ?? '').slice(0, 60),
      time: tm ? `${pad(tm.h)}:${pad(tm.mi)}:${pad(tm.s)}` : '09:00:00',
      days,
      date: parseDate(e.date) ? String(e.date).trim() : '',
      from: parseDate(e.from) ? String(e.from).trim() : '',
      until: parseDate(e.until) ? String(e.until).trim() : '',
      skip: Array.isArray(e.skip) ? [...new Set(e.skip.map((d) => String(d).trim()).filter((d) => parseDate(d)))].sort().slice(-400) : [],
      target: typeof e.target === 'string' ? e.target.slice(0, 40) : '',
      late: Math.max(0, Math.min(720, Math.round(Number(e.late) || 0))),
      kind: e.kind === 'cmds' ? 'cmds' : 'press',         // press = a Surface button / macro or a cue (target); cmds = its own commands
      actions: Array.isArray(e.actions) ? e.actions.slice(0, 100) : []
    };
  }
  function clean(s) {
    const src = isObj(s) ? s : {};
    const items = [], seen = new Set();
    for (const e of (Array.isArray(src.items) ? src.items : []).slice(0, 500)) {
      const c = cleanEntry(e);
      if (!c) continue;
      while (seen.has(c.id)) c.id = mkid();
      seen.add(c.id);
      items.push(c);
    }
    return { on: src.on !== false, items };
  }
  const newEntry = (o) => cleanEntry(Object.assign({ time: '09:00:00', days: ALL_DAYS.slice() }, o || {}));

  // Every time this entry is due in (fromMs, toMs], oldest first (local time of this PC).
  function dueTimes(e, fromMs, toMs) {
    const tm = parseTime(e.time);
    if (!tm || !(toMs > fromMs)) return [];
    const out = [];
    const dt = parseDate(e.date);
    if (dt) {
      const t = new Date(dt.y, dt.mo, dt.da, tm.h, tm.mi, tm.s).getTime();
      if (t > fromMs && t <= toMs) out.push(t);
      return out;
    }
    if (!e.days || !e.days.length) return out;
    const f = parseDate(e.from), u = parseDate(e.until);
    const fMs = f ? new Date(f.y, f.mo, f.da).getTime() : -Infinity, uMs = u ? new Date(u.y, u.mo, u.da + 1).getTime() : Infinity;
    if (uMs <= fMs) return out;
    fromMs = Math.max(fromMs, fMs - 1); toMs = Math.min(toMs, uMs - 1);
    if (!(toMs > fromMs)) return out;
    const d0 = new Date(fromMs); d0.setHours(0, 0, 0, 0);
    for (let k = 0; k < 40; k++) {                       // at most 40 days back (a long sleep): enough for any "late" window
      const day = new Date(d0.getFullYear(), d0.getMonth(), d0.getDate() + k, tm.h, tm.mi, tm.s);
      const t = day.getTime();
      if (t > toMs) break;
      if (t > fromMs && e.days.includes(day.getDay()) && !(e.skip && e.skip.length && e.skip.includes(ymd(day)))) out.push(t);
    }
    return out;
  }
  // Next time this entry is due after afterMs, or null (switched off, a date that has passed, no days ticked).
  function nextDue(e, afterMs) {
    if (!e || !e.on) return null;
    const dt = parseDate(e.date);
    if (dt) { const r = dueTimes(e, afterMs, afterMs + 400 * 86400000); return r.length ? r[0] : null; }
    const f = parseDate(e.from), start = f ? Math.max(afterMs, new Date(f.y, f.mo, f.da).getTime() - 1) : afterMs;
    const r = dueTimes(e, start, start + 8 * 86400000);
    return r.length ? r[0] : null;
  }
  // The next entries due (soonest first) for a whole schedule.
  function upcoming(sched, afterMs, n) {
    if (!sched || !sched.on) return [];
    return sched.items.map((e) => ({ e, t: nextDue(e, afterMs) })).filter((x) => x.t != null).sort((a, b) => a.t - b.t).slice(0, n || 1);
  }
  // One check of the clock. prevMs = last check (null on the first one, after the app starts).
  // Returns { fire: [{ e, t }], missed: [{ e, t }] }: fire = press now; missed = due while the PC slept, too late now.
  // Each entry fires at most once per check (its latest due time), so a long sleep never fires a burst.
  const hasAction = (e) => (e.kind === 'cmds' ? e.actions.length > 0 : !!e.target && e.target !== 'cue:');
  const SLACK = 5000;                                   // a check up to 5 s late still counts as "on time"
  function check(sched, prevMs, nowMs) {
    const res = { fire: [], missed: [] };
    if (!sched || !sched.on) return res;
    for (const e of sched.items) {
      if (!e.on || !hasAction(e)) continue;
      const lateMs = e.late * 60000;
      const from = prevMs == null ? nowMs - lateMs : prevMs;
      if (prevMs == null && !lateMs) continue;          // just started, nothing to catch up
      const due = dueTimes(e, from, nowMs);
      if (!due.length) continue;
      const last = due[due.length - 1];
      if (nowMs - last <= lateMs + SLACK) res.fire.push({ e, t: last });
      else res.missed.push({ e, t: last });
    }
    return res;
  }
  // How often: 'once' (one date), 'daily', 'weekdays', 'weekends' or 'days' (chosen days)
  function repeatOf(e) {
    if (parseDate(e.date)) return 'once';
    const d = e.days.join();
    return d === '0,1,2,3,4,5,6' ? 'daily' : d === '1,2,3,4,5' ? 'weekdays' : d === '0,6' ? 'weekends' : 'days';
  }
  const REPEAT_DAYS = { daily: [0, 1, 2, 3, 4, 5, 6], weekdays: [1, 2, 3, 4, 5], weekends: [0, 6] };
  function describe(e) {
    const t = e.time.replace(/:00$/, '');
    if (parseDate(e.date)) return `${e.date} at ${t}`;
    const r = repeatOf(e);
    let s = !e.days.length ? `${t}, no days ticked` : r === 'daily' ? `every day at ${t}` : r === 'weekdays' ? `weekdays at ${t}` : r === 'weekends' ? `weekends at ${t}` : `${e.days.map((d) => DAY_SHORT[d]).join(' ')} at ${t}`;
    if (e.from && e.until) s += `, ${e.from} to ${e.until}`;
    else if (e.from) s += `, from ${e.from}`;
    else if (e.until) s += `, until ${e.until}`;
    if (e.skip && e.skip.length) s += `, ${e.skip.length} day${e.skip.length > 1 ? 's' : ''} left out`;
    return s;
  }
  const api = { ymd, hasAction, repeatOf, REPEAT_DAYS, clean, cleanEntry, newEntry, dueTimes, nextDue, upcoming, check, describe, parseTime, parseDate, DAY_SHORT };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SCSched = api;
})(typeof window !== 'undefined' ? window : this);
