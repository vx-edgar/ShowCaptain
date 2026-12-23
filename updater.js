'use strict';
// Update check against the GitHub Releases page of Show Captain (public repo, no token).
// Only "full" builds count (tag build-<version>-full-<run>); the one-view test builds are ignored.
// Windows installed copy: downloads the Setup .exe (checked against GitHub's sha256 when given) and starts it.
// Portable .exe and Mac: only tells that a new version exists and opens the download page.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const REPO = 'vx-edgar/ShowCaptain';
const API = 'https://api.github.com/repos/' + REPO + '/releases?per_page=30';
const PAGE_PREFIX = 'https://github.com/' + REPO + '/releases/';

const verParts = (v) => String(v).split('.').map((n) => parseInt(n, 10) || 0);
function cmp(a, b) { for (let i = 0; i < 3; i++) { const d = (a[i] || 0) - (b[i] || 0); if (d) return d; } return 0; }

// "build-1.7.18-full-126" -> { v: [1,7,18], run: 126 }, anything else -> null
function parseTag(tag) {
  const m = /^build-(\d+(?:\.\d+){1,2})-full-(\d+)$/.exec(String(tag || ''));
  return m ? { v: verParts(m[1]), run: Number(m[2]), label: m[1] } : null;
}

// current = { version: '1.7.18', run: 126 }. Returns the newest full release that is newer than current, or null.
function pickNewer(releases, current) {
  const cur = { v: verParts(current.version), run: Number(current.run) || 0 };
  let best = null;
  for (const r of Array.isArray(releases) ? releases : []) {
    if (!r || r.draft) continue;
    const t = parseTag(r.tag_name);
    if (!t || typeof r.html_url !== 'string' || !r.html_url.startsWith(PAGE_PREFIX)) continue;
    // The build run number only ever grows, also across the 2026-12 renumbering from 1.7.x back to 1.0.1, so it decides when this copy knows its own run.
    // A copy without a run number (a dev copy) still compares version numbers.
    const newer = cur.run ? t.run > cur.run : (cmp(t.v, cur.v) > 0 || (cmp(t.v, cur.v) === 0 && t.run > cur.run));
    if (!newer) continue;
    if (best && (cur.run ? t.run <= best.t.run : (cmp(t.v, best.t.v) < 0 || (cmp(t.v, best.t.v) === 0 && t.run <= best.t.run)))) continue;
    best = { t, r };
  }
  if (!best) return null;
  const setup = (best.r.assets || []).find((a) => /^Show-Captain-Setup-.*\.exe$/.test(a.name || '') && String(a.browser_download_url || '').startsWith(PAGE_PREFIX + 'download/'));
  return { version: best.t.label, run: best.t.run, page: best.r.html_url, setup: setup ? { name: setup.name, url: setup.browser_download_url, size: setup.size || 0, sha256: /^sha256:([0-9a-f]{64})$/i.test(setup.digest || '') ? setup.digest.slice(7).toLowerCase() : '' } : null };
}

async function fetchReleases(fetchFn) {
  const res = await fetchFn(API, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Show-Captain-update-check' } });
  if (!res.ok) throw new Error('GitHub answered ' + res.status);
  return res.json();
}

// Downloads the setup file to dir; onProgress(0..1). Returns the file path. Throws when the file is incomplete or does not match.
async function download(fetchFn, setup, dir, onProgress) {
  const res = await fetchFn(setup.url, { headers: { 'User-Agent': 'Show-Captain-update-check' } });
  if (!res.ok || !res.body) throw new Error('Download failed (' + res.status + ')');
  const total = Number(res.headers.get('content-length')) || setup.size || 0;
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, setup.name);
  const part = file + '.part';
  const out = fs.createWriteStream(part), hash = crypto.createHash('sha256');
  let got = 0;
  try {
    for await (const chunk of res.body) {
      hash.update(chunk); got += chunk.length;
      if (!out.write(chunk)) await new Promise((r) => out.once('drain', r));
      if (total && onProgress) onProgress(Math.min(1, got / total));
    }
    await new Promise((r, j) => out.end((e) => (e ? j(e) : r())));
    if (total && got !== total) throw new Error('The download is incomplete');
    if (setup.sha256 && hash.digest('hex') !== setup.sha256) throw new Error('The downloaded file does not match GitHub\'s checksum');
    fs.renameSync(part, file);
    return file;
  } catch (e) { try { out.destroy(); fs.unlinkSync(part); } catch (_) {} throw e; }
}

module.exports = { parseTag, pickNewer, fetchReleases, download, PAGE_PREFIX };
