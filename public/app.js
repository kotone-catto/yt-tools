{
// ---------- helpers ----------
const $ = (id) => document.getElementById(id);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const safeUrl = (u) => (/^https:\/\//.test(u || '') ? u : '');
// A thumbnail with the video's length in a small dark badge in the corner, like YouTube.
const thumbBox = (v, alt = '') => `<span class="tb">${img(v.thumb, alt)}${v.duration ? `<span class="tbadge">${clock(v.duration)}</span>` : ''}</span>`;
const img = (u, alt = '') => (safeUrl(u) ? `<img src="${esc(u)}" alt="${esc(alt)}" loading="lazy" referrerpolicy="no-referrer">` : '<div class="noimg"></div>');
// Number formatters are costly to create, so make each one once (same output as toLocaleString()).
const NF = new Intl.NumberFormat(), CF1 = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }), CF0 = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 0 });
const full = (n) => (n == null ? '—' : NF.format(Number(n)));
const compact = (n) => (n == null ? '—' : (n < 1e4 ? CF1 : n < 1e6 ? CF0 : CF1).format(n));
const money = (n) => (n == null ? '—' : '$' + (n < 10000 ? NF.format(Math.round(n)) : compact(n)));
const vphFmt = (n) => (n == null ? '—' : n >= 100 ? compact(n) : String(n));
const pct = (n) => (n == null ? '—' : n + '%');
const ago = (iso) => {
  const d = (Date.now() - Date.parse(iso)) / 86400000;
  if (d < 1) return Math.max(1, Math.round(d * 24)) + ' hours ago';
  if (d < 30) return Math.round(d) + (Math.round(d) === 1 ? ' day ago' : ' days ago');
  if (d < 365) { const m = Math.max(1, Math.round(d / 30.4)); return m + (m === 1 ? ' month ago' : ' months ago'); }
  const y = Math.round(d / 365); return y + (y === 1 ? ' year ago' : ' years ago');
};
const clock = (s) => {
  if (!s) return '';
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`;
};
const LABEL = { monetized: 'Monetized', likely: 'Probably monetized', unknown: 'Can’t tell', unlikely: 'Probably not monetized', not_monetized: 'Not monetized' };
const WEIGHT = { proof: 'proves it', strong: 'strong sign', supporting: 'supporting sign', against: 'rules it out' };
const mmss = (t) => `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
function adText(a) {
  if (!a) return 'couldn’t check this time';
  if (!a.ads) return 'no ads scheduled';
  const parts = [a.preroll && 'before the video', a.midrolls && `${a.midrolls} mid-roll break${a.midrolls === 1 ? '' : 's'}${a.midrollTimes?.length ? ' (at ' + a.midrollTimes.slice(0, 6).map(mmss).join(', ') + (a.midrollTimes.length > 6 ? '…' : '') + ')' : ''}`, a.postroll && 'at the end'].filter(Boolean);
  return 'yes' + (parts.length ? ': ' + parts.join(', ') : '') + (a.midrolls ? '' : ' (YouTube doesn’t show whether there are breaks in the middle)');
}
const ICON = {
  likely: '<svg viewBox="0 0 56 56"><circle cx="28" cy="28" r="26" fill="none" stroke="currentColor" stroke-width="4" stroke-dasharray="6 5"/><path d="M16 29l8 8 16-17" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  unlikely: '<svg viewBox="0 0 56 56"><circle cx="28" cy="28" r="26" fill="none" stroke="currentColor" stroke-width="4" stroke-dasharray="6 5"/><path d="M18 18l20 20M38 18L18 38" stroke="currentColor" stroke-width="5" stroke-linecap="round"/></svg>',
  monetized: '<svg viewBox="0 0 56 56"><circle cx="28" cy="28" r="26" fill="none" stroke="currentColor" stroke-width="4"/><path d="M16 29l8 8 16-17" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  not_monetized: '<svg viewBox="0 0 56 56"><circle cx="28" cy="28" r="26" fill="none" stroke="currentColor" stroke-width="4"/><path d="M18 18l20 20M38 18L18 38" stroke="currentColor" stroke-width="5" stroke-linecap="round"/></svg>',
  unknown: '<svg viewBox="0 0 56 56"><circle cx="28" cy="28" r="26" fill="none" stroke="currentColor" stroke-width="4"/><path d="M21 22a7 7 0 1 1 10 6c-2 1-3 2-3 5" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round"/><circle cx="28" cy="41" r="3" fill="currentColor"/></svg>',
};

async function api(path, params) {
  const r = await fetch(path + '?' + new URLSearchParams(params));
  let d;
  try { d = await r.json(); } catch { throw new Error('The server sent an unreadable answer. Try again.'); }
  if (!d.ok) { const err = new Error(d.error || 'Something went wrong.'); err.code = d.code; throw err; }
  return d;
}

// Copies text and briefly says so on the button. Falls back to selecting text where the clipboard is blocked.
function copyText(text, btn) {
  const label = btn.textContent;
  const done = (msg) => { btn.textContent = msg; setTimeout(() => { btn.textContent = label; }, 1800); };
  const fallback = () => {
    const t = document.createElement('textarea'); t.value = text; t.setAttribute('readonly', ''); t.style.position = 'fixed'; t.style.opacity = '0';
    document.body.append(t); t.select();
    let ok = false; try { ok = document.execCommand('copy'); } catch {}
    t.remove(); done(ok ? 'Copied' : 'Couldn’t copy');
  };
  if (navigator.clipboard?.writeText) navigator.clipboard.writeText(text).then(() => done('Copied'), fallback); else fallback();
}

// ----- Daily allowance reset countdown -----
// YouTube resets the site's daily allowance at midnight US Pacific time.
let laClock;
function msUntilReset() {
  laClock ||= new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hour: 'numeric', minute: 'numeric', second: 'numeric', hourCycle: 'h23' });
  const p = Object.fromEntries(laClock.formatToParts(new Date()).map((x) => [x.type, Number(x.value)]));
  const left = 86400 - ((p.hour % 24) * 3600 + p.minute * 60 + p.second);
  return Math.max(0, left * 1000 - new Date().getMilliseconds());
}
function resetText() {
  const ms = msUntilReset();
  const h = Math.floor(ms / 3600000), m = Math.floor((ms % 3600000) / 60000), sec = Math.floor((ms % 60000) / 1000);
  const at = new Date(Date.now() + ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  return { left: h ? `${h} h ${m} min` : m ? `${m} min ${sec} s` : `${sec} s`, at };
}
function quotaHtml() {
  const t = resetText();
  return `<div class="err quota"><b>This site has used up today’s YouTube lookups.</b><br>It resets in <span class="reset-left">${t.left}</span>, at <span class="reset-at">${t.at}</span> your time. Everything else on the page still works.</div>`;
}
let resetTimer = null;
function startResetTimers() {
  if (resetTimer || !document.querySelector('.reset-left')) return;
  resetTimer = setInterval(() => {
    const els = document.querySelectorAll('.reset-left');
    if (!els.length) { clearInterval(resetTimer); resetTimer = null; return; }
    const t = resetText();
    els.forEach((el) => { el.textContent = msUntilReset() < 1500 ? 'a moment, so try again now' : t.left; });
  }, 1000);
}

// Runs a form action with a busy button, a waiting line and a clear error.
async function busy(form, out, msg, work) {
  const btn = form.querySelector('button[type=submit]');
  const label = btn.textContent;
  btn.disabled = true; btn.innerHTML = '<span class="spin"></span>';
  out.innerHTML = `<p class="wait">${esc(msg)}</p>`;
  try { await work(); }
  catch (e) { out.innerHTML = e.code === 'quota' ? quotaHtml() : `<div class="err">${esc(e.message || 'Something went wrong.')}</div>`; startResetTimers(); }
  finally { btn.disabled = false; btn.textContent = label; }
}

// Example links under a form: clicking one fills the field and runs it.
function examples(after, items, fill) {
  const p = document.createElement('div');
  p.className = 'ex';
  p.innerHTML = 'Try:' + items.map((x, i) => ` <button type="button" data-i="${i}">${esc(x[0])}</button>`).join('');
  p.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) fill(items[b.dataset.i][1]); });
  after.after(p);
}

// ---------- plain search: type a name instead of pasting a link ----------
// Links, @handles and IDs go straight through; anything else opens a picker of matching channels/videos.
const looksLikeLink = (s) => /^(https?:\/\/)?((www|m|music)\.)?(youtube\.com|youtu\.be)\//i.test(s) || /^@\S+$/.test(s) || /^UC[\w-]{22}$/.test(s) || (/^[\w-]{11}$/.test(s) && /[\d_-]/.test(s) && /[A-Za-z]/.test(s));
const picker = (() => {
  const el = document.createElement('div');
  el.className = 'picker'; el.hidden = true;
  el.innerHTML = '<div class="pk-back" data-pk-close></div><div class="pk-sheet card" role="dialog" aria-modal="true" aria-labelledby="pk-title"><div class="an-head"><h2 id="pk-title">Search results</h2><button type="button" class="pk-x" data-pk-close aria-label="Close">✕</button></div><div class="pk-list" aria-live="polite"></div></div>';
  document.body.append(el);
  return el;
})();
let pickDone = null, pickReturn = null;
function closePicker(val) { picker.hidden = true; document.documentElement.classList.remove('pk-open'); const f = pickDone; pickDone = null; f?.(val); pickReturn?.focus(); }
picker.addEventListener('click', (e) => { if (e.target.closest('[data-pk-close]')) closePicker(null); const b = e.target.closest('[data-pk-url]'); if (b) closePicker(b.dataset.pkUrl); });
addEventListener('keydown', (e) => { if (e.key === 'Escape' && !picker.hidden) closePicker(null); });
async function resolveQuery(input, kind = 'any') {
  const value = input.value.trim();
  if (!value) { input.focus(); return null; }
  if (looksLikeLink(value)) return value;
  pickReturn = input;
  const list = picker.querySelector('.pk-list');
  const what = kind === 'channel' ? 'channels' : kind === 'video' ? 'videos' : 'channels and videos';
  picker.querySelector('#pk-title').textContent = `Pick one: ${what} matching “${value}”`;
  list.innerHTML = '<p class="wait">Searching YouTube…</p>';
  picker.hidden = false; document.documentElement.classList.add('pk-open');
  const chosen = new Promise((res) => { pickDone = res; });
  try {
    const d = await api('/api/search', { q: value, type: kind === 'any' ? '' : kind, region: visitorRegion() });
    if (picker.hidden) return chosen;
    list.innerHTML = d.results.length ? d.results.map((r) => `<button type="button" class="pk-item ${r.kind}" data-pk-url="${esc(r.url)}">
        ${r.kind === 'channel' ? (safeUrl(r.thumb) ? `<img class="pk-av" src="${esc(r.thumb)}" alt="" referrerpolicy="no-referrer">` : '<span class="pk-av"></span>') : thumbBox(r)}
        <span class="pk-txt"><b>${esc(r.name)}</b><small>${r.kind === 'channel' ? `Channel${r.handle ? ' · ' + esc(r.handle) : ''}${r.subscribers ? ' · ' + compact(r.subscribers) + ' subscribers' : ''}` : `Video · ${esc(r.channel)} · ${compact(r.views)} views${r.published ? ' · ' + ago(r.published) : ''}`}</small></span></button>`).join('')
      : `<p class="note">Nothing found for “${esc(value)}”. Try different words, or paste a link.</p>`;
    list.querySelector('button')?.focus();
  } catch (e) {
    list.innerHTML = e.code === 'quota' ? quotaHtml() : `<div class="err">${esc(e.message)}</div>`; startResetTimers();
  }
  const url = await chosen;
  if (url) input.value = url;
  return url;
}

// ---------- tabs ----------
const VIEWS = ['check', 'compare', 'video', 'outliers', 'keywords', 'thumbnails', 'frames', 'kit', 'counter', 'calculator'];
function route() {
  const v = VIEWS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'check';
  if (v === 'thumbnails') setTimeout(() => autoRivals(), 0);
  for (const x of VIEWS) $('view-' + x).hidden = x !== v;
  document.querySelectorAll('.tabs a, .tabbar a').forEach((a) => (a.getAttribute('href') === '#' + v ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  // On narrow screens, scroll the tab row so the current section's tab is visible.
  for (const row of document.querySelectorAll('.tabs, .tabbar')) {
    const cur = row.querySelector('a[aria-current]');
    if (cur && (cur.offsetLeft < row.scrollLeft || cur.offsetLeft + cur.offsetWidth > row.scrollLeft + row.clientWidth)) row.scrollLeft = cur.offsetLeft - 16;
  }
  if (a11yFocus) $('view-' + v).querySelector('h1').focus?.();
}
let a11yFocus = false;
addEventListener('hashchange', () => { a11yFocus = true; route(); scrollTo(0, 0); });
const go = (view) => { location.hash = view; };

// ---------- channel audit: SEO and upload habits of recent uploads ----------
function channelAudit(d) {
  const vids = d.videos.filter((v) => v.seo); if (vids.length < 3) return '';
  const pct = (f) => Math.round((vids.filter(f).length / vids.length) * 100);
  const longs = vids.filter((v) => !v.isShort && v.duration >= 480);
  const ups = d.summary.uploadsPerWeek || 0;
  const lr = median(vids.map((v) => (v.likes != null && v.views ? (v.likes / v.views) * 100 : null)));
  const parts = [
    { name: 'Descriptions', s: pct((v) => v.seo.descLen >= 250), tip: 'Write at least 250 characters on every upload; many recent ones are thin.' },
    { name: 'Tags', s: pct((v) => v.seo.tags >= 5), tip: 'Add 5 or more relevant tags, starting with the main keyword.' },
    { name: 'Hashtags', s: pct((v) => v.seo.hashtags >= 1 && v.seo.hashtags <= 5), tip: 'Use 1 to 5 hashtags in each description.' },
    longs.length ? { name: 'Chapters', s: Math.round((longs.filter((v) => v.seo.chapters).length / longs.length) * 100), tip: 'Add chapters to videos over 8 minutes; they show in search.' } : null,
    { name: 'Titles', s: Math.round(vids.reduce((a, v) => a + titleScore(v.title).total, 0) / vids.length), tip: 'Titles can be sharper: 30–60 characters, a number or strong word, keyword up front.' },
    { name: 'Upload rhythm', s: ups >= 1 ? 100 : ups >= 0.5 ? 75 : ups >= 0.25 ? 50 : 25, tip: 'Upload more regularly; at least one video a week keeps a channel growing.' },
    lr != null ? { name: 'Engagement', s: Math.round(Math.min(100, (lr / 4) * 100)), tip: 'Like rate is low: ask a question, reply to comments, give a reason to like.' } : null,
  ].filter(Boolean);
  const total = Math.round(parts.reduce((a, p) => a + p.s, 0) / parts.length);
  const grade = total >= 80 ? 'Excellent' : total >= 65 ? 'Good' : total >= 50 ? 'Average' : 'Needs work';
  const tips = parts.filter((p) => p.s < 70).sort((a, b) => a.s - b.s).slice(0, 3);
  return `<div class="card analytics"><div class="an-head"><h2>Channel audit</h2><span class="muted">SEO and habits across the last ${vids.length} uploads</span></div>
    <div class="vscore"><div class="score-ring" style="--p:${total}"><b>${total}</b><span>${grade}</span></div><div>${hbars(parts.map((p) => ({ name: p.name, value: p.s })), (n) => String(n))}</div></div>
    ${tips.length ? `<h3>What would help most</h3>${tips.map((p) => `<p class="note"><b>${esc(p.name)}:</b> ${esc(p.tip)}</p>`).join('')}` : '<p class="note">Strong setup across recent uploads.</p>'}</div>`;
}

// ---------- analytics (compact: one chart, a switch on top) ----------
const median = (a) => { const s = a.filter((x) => x != null).sort((x, y) => x - y); const h = s.length >> 1; return s.length ? (s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2) : null; };
const METRICS = {
  views: { label: 'Views', get: (v) => v.views, fmt: compact },
  vph: { label: 'Views an hour', get: (v) => v.vph, fmt: vphFmt },
  likes: { label: 'Likes', get: (v) => v.likes, fmt: compact },
  likeRate: { label: 'Like rate', get: (v) => (v.likes != null && v.views ? (v.likes / v.views) * 100 : null), fmt: (n) => (n == null ? '—' : n.toFixed(1) + '%') },
  comments: { label: 'Comments', get: (v) => v.comments, fmt: compact },
};
// Bars, oldest upload on the left. The dashed line is the channel's usual value; standout uploads are highlighted.
function barChart(vids, key) {
  const m = METRICS[key];
  const vals = vids.map(m.get);
  const max = Math.max(...vals.filter((x) => x != null), 1);
  const mid = median(vals);
  return `<div class="chart" role="img" aria-label="${esc(m.label)} for each recent upload">
    ${mid != null ? `<div class="mline" style="bottom:${(mid / max) * 100}%"><span>usual ${esc(m.fmt(mid))}</span></div>` : ''}
    ${vids.map((v, i) => { const x = vals[i]; return `<a class="bar ${x != null && mid && x >= mid * 2 ? 'hot' : ''} ${v.isShort ? 'short' : ''}" href="https://www.youtube.com/watch?v=${esc(v.id)}" target="_blank" rel="noopener" style="height:${x == null ? 2 : Math.max(2, (x / max) * 100)}%" title="${esc(v.title || '')} · ${esc(m.fmt(x))}"></a>`; }).join('')}
  </div><div class="axis"><span>${vids.length ? esc(ago(vids[0].published)) : ''}</span><span>newest</span></div>`;
}
function hbars(rows, fmt = compact) {
  const max = Math.max(1, ...rows.map((r) => r.value || 0));
  const top = Math.max(...rows.map((r) => r.value || 0));
  return rows.map((r) => `<div class="brow"><span>${esc(r.name)}</span><div class="track"><i class="${r.value === top && top > 0 ? 'hot' : ''}" style="width:${((r.value || 0) / max) * 100}%"></i></div><b>${r.value == null ? '—' : esc(fmt(r.value))}${r.sub ? `<small class="muted"> ${esc(r.sub)}</small>` : ''}</b></div>`).join('');
}
function channelAnalytics(d) {
  const all = [...d.videos].reverse(); // oldest → newest
  if (all.length < 3) return `<div class="card analytics" data-an="channel"><div class="an-head"><h2>Analytics</h2><span class="muted">${esc(d.periodLabel || '')}</span></div><p class="muted">${all.length ? 'Only ' + all.length + ' upload' + (all.length === 1 ? '' : 's') : 'No uploads'} in this period: pick a longer one to see the analytics.</p></div>`;
  const vids = all.length > 120 ? all.slice(-120) : all; // the bar chart shows at most the newest 120
  const panes = {
    perf: () => `<div class="seg mini" data-metric-for="perf">${Object.entries(METRICS).map(([k, m], i) => `<button type="button" data-metric="${k}" class="${i ? '' : 'on'}">${esc(m.label)}</button>`).join('')}</div><div class="chart-wrap">${barChart(vids, 'views')}</div>
      <p class="muted">${all.length > vids.length ? `Showing the newest ${vids.length} of ${all.length} uploads. ` : ''}Each bar is one upload (tap to open it). Highlighted bars got at least twice the channel’s usual result; paler bars are Shorts.</p>`,
    rhythm: () => {
      const weeks = Array.from({ length: 12 }, (_, i) => ({ name: i === 0 ? 'This week' : i === 1 ? 'Last week' : `${i} weeks ago`, value: 0 }));
      d.videos.forEach((v) => { const w = Math.floor(v.ageDays / 7); if (w < 12) weeks[w].value++; });
      const dates = d.videos.map((v) => Date.parse(v.published)).sort((a, b) => b - a);
      const gaps = dates.slice(1).map((t, i) => (dates[i] - t) / 86400000);
      return `<div class="minis"><div><b>${d.summary.uploadsPerWeek ?? '—'}</b><span>videos a week</span></div><div><b>${gaps.length ? Math.round(median(gaps) * 10) / 10 : '—'}</b><span>days between uploads, usually</span></div><div><b>${gaps.length ? Math.round(Math.max(...gaps)) : '—'}</b><span>longest break, days</span></div></div>
        ${hbars(weeks.slice().reverse(), (n) => String(n))}`;
    },
    formats: () => {
      const L = d.videos.filter((v) => !v.isShort), S = d.videos.filter((v) => v.isShort);
      const sum = (a) => a.reduce((t, v) => t + v.views, 0);
      const tv = sum(d.videos) || 1;
      return `<div class="split"><div><h3>Share of uploads</h3><div class="stack"><i style="width:${(L.length / d.videos.length) * 100}%"></i></div><p class="muted">${L.length} long videos · ${S.length} Shorts</p></div>
        <div><h3>Share of views</h3><div class="stack"><i style="width:${(sum(L) / tv) * 100}%"></i></div><p class="muted">${Math.round((sum(L) / tv) * 100)}% from long videos · ${Math.round((sum(S) / tv) * 100)}% from Shorts</p></div></div>
        ${hbars([{ name: 'Long, usual views', value: median(L.map((v) => v.views)) }, { name: 'Shorts, usual views', value: median(S.map((v) => v.views)) }, { name: 'Long, like rate %', value: median(L.map(METRICS.likeRate.get)) }, { name: 'Shorts, like rate %', value: median(S.map(METRICS.likeRate.get)) }], (n) => (n < 100 && n % 1 ? n.toFixed(1) : compact(n)))}`;
    },
    lengths: () => {
      const B = [['Under 1 min', 0, 60], ['1–4 min', 60, 240], ['4–8 min', 240, 480], ['8–15 min', 480, 900], ['15–30 min', 900, 1800], ['30 min+', 1800, 1e9]];
      const rows = B.map(([name, a, b]) => { const g = d.videos.filter((v) => v.duration >= a && v.duration < b && v.ageDays >= 3); return { name, value: g.length ? median(g.map((v) => v.views)) : null, sub: g.length ? `${g.length} video${g.length === 1 ? '' : 's'}` : '' }; }).filter((r) => r.sub);
      return `${hbars(rows)}<p class="muted">Usual views for each video length, from uploads at least 3 days old.</p>`;
    },
    top: () => {
      const row = (v, val) => `<a class="vid" href="https://www.youtube.com/watch?v=${esc(v.id)}" target="_blank" rel="noopener">${thumbBox(v)}<div><div class="t">${esc(v.title)}</div><div class="muted">${val}</div></div></a>`;
      const byViews = [...d.videos].sort((a, b) => b.views - a.views).slice(0, 4);
      const byVph = [...d.videos].sort((a, b) => b.vph - a.vph).slice(0, 4);
      return `<div class="split"><div><h3>Most viewed</h3><div class="vids">${byViews.map((v) => row(v, compact(v.views) + ' views · ' + ago(v.published))).join('')}</div></div>
        <div><h3>Fastest growing</h3><div class="vids">${byVph.map((v) => row(v, vphFmt(v.vph) + ' views an hour')).join('')}</div></div></div>`;
    },
  };
  const od = d.orig || d;
  panes.growth = () => { setTimeout(() => loadGrowth(od.channel.url), 0); return '<p class="wait">Loading growth history…</p>'; };
  panes.future = () => { setTimeout(() => loadProjection(od), 0); return '<p class="wait">Working out projections…</p>'; };
  analyticsData.set('channel', { vids, panes });
  return `<div class="card analytics" data-an="channel"><div class="an-head"><h2>Analytics</h2><span class="muted">${esc(d.periodLabel || `Last ${d.videos.length} uploads`)}</span></div>
    <div class="seg an-tabs">${[['perf', 'Performance'], ['growth', 'Growth'], ['future', 'Projections'], ['rhythm', 'Upload rhythm'], ['formats', 'Long vs Shorts'], ['lengths', 'Video length'], ['top', 'Top videos']].map(([k, n], i) => `<button type="button" data-pane="${k}" class="${i ? '' : 'on'}">${n}</button>`).join('')}</div>
    <div class="an-body">${panes.perf()}</div></div>`;
}
// Where one video stands among the channel's other recent uploads of the same format.
function videoAnalytics(d) {
  const same = (d.peers || []).filter((p) => p.isShort === d.video.isShort && p.ageDays >= 1);
  if (same.length < 3) return '';
  const me = { views: d.stats.views, vph: d.stats.vph, likes: d.stats.likes, comments: d.stats.comments };
  const rows = ['views', 'vph', 'likeRate', 'comments'].map((k) => {
    const m = METRICS[k]; const mine = m.get(me); const vals = same.map(m.get).filter((x) => x != null);
    if (mine == null || !vals.length) return '';
    // Counts like views are lopsided (one hit dwarfs the rest), so spread them on a log scale; rates stay linear.
    const tf = k === 'likeRate' ? (x) => x : (x) => Math.log10(Math.max(x, 0) + 1);
    const all = [...vals, mine].map(tf); const lo = Math.min(...all), hi = Math.max(...all); const pos = (x) => (hi === lo ? 50 : 3 + ((tf(x) - lo) / (hi - lo)) * 94);
    const rank = vals.filter((x) => x > mine).length + 1; const mid = median(vals);
    return `<div class="strip-row"><span>${esc(m.label)}</span><div class="strip">${vals.map((x) => `<i style="left:${pos(x)}%"></i>`).join('')}<b style="left:${pos(mine)}%" title="This video: ${esc(m.fmt(mine))}"></b></div>
      <em>${esc(m.fmt(mine))}<small class="muted"> #${rank} of ${vals.length + 1}${mid ? ` · ${(mine / mid).toFixed(1)}× usual` : ''}</small></em></div>`;
  }).join('');
  return `<div class="card analytics"><div class="an-head"><h2>How it stacks up</h2><span class="muted">Against the channel’s last ${same.length} ${d.video.isShort ? 'Shorts' : 'long videos'}</span></div>${rows}
    <p class="muted">Each dot is one of the channel’s recent videos; the large dot is this one. Further right is better.</p></div>`;
}
const analyticsData = new Map();
// Growth history: line chart of daily snapshots, plus gains over a day, week and month.
let growth = null;
function lineChart(points, key, fmt) {
  const pts = points.filter((p) => p[key] != null); if (pts.length < 2) return '<p class="muted">Not enough data for this yet.</p>';
  const vals = pts.map((p) => p[key]), lo = Math.min(...vals), hi = Math.max(...vals), span = hi - lo || 1;
  const W = 600, H = 160, x = (i) => (i / (pts.length - 1)) * W, y = (v) => H - 8 - ((v - lo) / span) * (H - 16);
  const line = pts.map((p, i) => `${x(i).toFixed(1)},${y(p[key]).toFixed(1)}`).join(' ');
  return `<svg class="line" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Growth over time"><polygon points="0,${H} ${line} ${W},${H}" class="area"/><polyline points="${line}" class="stroke" vector-effect="non-scaling-stroke"/></svg>
    <div class="axis"><span>${esc(new Date(pts[0].d).toLocaleDateString())} · ${esc(fmt(vals[0]))}</span><span>${esc(fmt(vals[vals.length - 1]))} · today</span></div>`;
}
function growthHtml(h, key) {
  if (!h.points.length) return `<p class="note">${h.full ? 'Tracking is full right now. Spots free up as channels stop being checked, so try again in a few days.' : 'Tracking starts now: this channel’s numbers will be saved every day from today.'}</p>`;
  if (h.points.length < 2) return `<p class="note">Tracking since ${esc(new Date(h.since).toLocaleDateString())}. YouTube doesn’t share past numbers, so the charts fill in day by day. Check back tomorrow.</p>`;
  const g = h.gains, sign = (n) => (n == null ? '—' : (n >= 0 ? '+' : '−') + compact(Math.abs(n)));
  const cell = (label, x) => `<div><b>${x ? sign(key === 'v' ? x.views : key === 'n' ? x.videos : x.subs) : '—'}</b><span>${label}</span></div>`;
  return `<div class="seg mini" data-gkey>${[['s', 'Subscribers'], ['v', 'Total views'], ['n', 'Videos']].map(([k, n]) => `<button type="button" data-gk="${k}" class="${k === key ? 'on' : ''}">${n}</button>`).join('')}</div>
    <div class="minis">${cell('last day', g.day)}${cell('last 7 days', g.week)}${cell('last 30 days', g.month)}</div>
    ${lineChart(h.points, key, key === 'v' || key === 's' ? compact : full)}
    <p class="muted">Saved once a day since ${esc(new Date(h.since).toLocaleDateString())}.${key === 's' ? ' YouTube rounds subscriber counts over 1,000, so that line moves in steps.' : ''}</p>`;
}
// ---------- projections: where the channel is heading if its current pace holds ----------
// Pace comes from saved daily history when there's enough of it (measured), otherwise from the channel's
// public numbers (estimated): daily views from lifetime and recent uploads, subscribers per view from lifetime.
const DAY_MS = 864e5;
function channelPace(d, h) {
  const st = d.stats, ageDays = Math.max(30, (Date.now() - Date.parse(d.channel.created)) / DAY_MS);
  const pts = (h?.points || []).filter((p) => p.v != null);
  const lastP = pts[pts.length - 1];
  // measured: compare today with the oldest point up to 90 days back
  if (lastP && pts.length >= 2) {
    const cutoff = new Date(Date.now() - 90 * DAY_MS).toISOString().slice(0, 10);
    const first = pts.find((p) => p.d >= cutoff) || pts[0];
    const span = (Date.parse(lastP.d) - Date.parse(first.d)) / DAY_MS;
    if (span >= 14) {
      const subsOk = first.s != null && lastP.s != null && lastP.s !== first.s;
      return {
        kind: 'measured', span: Math.round(span),
        views: Math.max(0, (lastP.v - first.v) / span),
        subs: subsOk ? (lastP.s - first.s) / span : (st.subscribers && st.views ? ((lastP.v - first.v) / span) * (st.subscribers / st.views) : 0),
        subsRough: !subsOk,
      };
    }
  }
  if (st.views == null) return null;
  const lifetime = st.views / ageDays;
  const recent = ((d.summary.last30?.longViews || 0) + (d.summary.last30?.shortViews || 0)) / 30;
  const views = Math.max(lifetime, recent);
  const subs = st.subscribers && st.views ? views * (st.subscribers / st.views) : null;
  return { kind: 'estimated', views, subs, subsRough: false };
}
const MILESTONES = [100, 500, 1e3, 5e3, 1e4, 25e3, 5e4, 1e5, 25e4, 5e5, 1e6, 2e6, 5e6, 1e7, 2e7, 5e7, 1e8, 2e8, 5e8];
const HORIZONS = [['30 days', 30], ['3 months', 91], ['6 months', 182], ['1 year', 365], ['2 years', 730], ['5 years', 1826]];
let projState = null;
// Projections need more precision than elsewhere, so 6.03B and 6.08B don't both read as "6B".
const PCF = new Intl.NumberFormat('en', { notation: 'compact', maximumSignificantDigits: 3 });
const pcompact = (n) => (n == null ? '—' : PCF.format(n));
function projectionHtml(d, h, key = 's') {
  const pace = channelPace(d, h);
  if (!pace) return '<p class="note">This channel hides its numbers, so there’s nothing to project.</p>';
  const st = d.stats, u = pace.kind === 'measured' ? 0.2 : 0.45; // how far either way the real pace may be
  const perWeek = d.summary.uploadsPerWeek || 0;
  const base = { s: st.subscribers, v: st.views, n: st.videos };
  const rate = { s: pace.subs, v: pace.views, n: perWeek / 7 };
  const at = (k, days, f = 1) => (base[k] == null || rate[k] == null ? null : Math.max(0, Math.round(base[k] + rate[k] * f * days)));
  const dateIn = (days) => new Date(Date.now() + days * DAY_MS).toLocaleDateString([], { month: 'short', year: 'numeric' });
  const fmt = (k, n) => (n == null ? '—' : k === 'n' ? full(n) : pcompact(n));
  const range = (k, days) => { if (k === 'n' || base[k] == null) return ''; const lo = at(k, days, rate[k] >= 0 ? 1 - u : 1 + u), hi = at(k, days, rate[k] >= 0 ? 1 + u : 1 - u); return lo === hi ? '' : `<small class="muted">${pcompact(lo)}–${pcompact(hi)}</small>`; };
  // milestones for subscribers
  let miles = '';
  if (st.subscribers != null && pace.subs != null) {
    if (pace.subs > 0.01) {
      const next = MILESTONES.filter((m) => m > st.subscribers).slice(0, 3).map((m) => ({ m, days: (m - st.subscribers) / pace.subs })).filter((x) => x.days < 20 * 365);
      miles = next.length ? `<div class="miles">${next.map((x) => `<div><b>${pcompact(x.m)}</b><span>subscribers ${x.days < 45 ? `in about ${Math.max(1, Math.round(x.days))} day${Math.round(x.days) === 1 ? '' : 's'}` : x.days < 548 ? `in about ${Math.round(x.days / 30.4)} months` : `in about ${(x.days / 365).toFixed(1)} years`}</span><small>${dateIn(x.days)}</small></div>`).join('')}</div>` : '';
      if (st.subscribers < 1000) miles += `<p class="note">At this pace they reach the 1,000 subscribers YouTube asks for to join the Partner Program around <b>${dateIn((1000 - st.subscribers) / pace.subs)}</b>.</p>`;
    } else miles = `<p class="note">${pace.subs < -0.01 ? `Losing about ${pcompact(Math.round(-pace.subs * 30))} subscribers a month at the moment.` : 'Subscriber count is flat at the moment.'}</p>`;
  }
  // chart: past (saved history) then the projected year, with a band for the likely range
  const chart = (() => {
    if (base[key] == null || rate[key] == null) return '';
    const past = (h?.points || []).filter((p) => p[key] != null).map((p) => ({ t: Date.parse(p.d), y: p[key] }));
    const now = Date.now(), end = now + 365 * DAY_MS, start = past.length >= 2 ? past[0].t : now;
    const fut = [0, 91, 182, 273, 365].map((dd) => ({ t: now + dd * DAY_MS, y: at(key, dd), lo: at(key, dd, rate[key] >= 0 ? 1 - u : 1 + u), hi: at(key, dd, rate[key] >= 0 ? 1 + u : 1 - u) }));
    const ys = [...past.map((p) => p.y), ...fut.flatMap((p) => [p.lo, p.hi, p.y])].filter((x) => x != null);
    const lo = Math.min(...ys), hi = Math.max(...ys), spanY = hi - lo || 1, W = 600, H = 170;
    const X = (t) => ((t - start) / (end - start || 1)) * W, Y = (v) => H - 10 - ((v - lo) / spanY) * (H - 20);
    const band = fut.map((p) => `${X(p.t).toFixed(1)},${Y(p.hi).toFixed(1)}`).join(' ') + ' ' + [...fut].reverse().map((p) => `${X(p.t).toFixed(1)},${Y(p.lo).toFixed(1)}`).join(' ');
    const pastLine = past.length >= 2 ? `<polyline points="${past.map((p) => `${X(p.t).toFixed(1)},${Y(p.y).toFixed(1)}`).join(' ')}" class="stroke" vector-effect="non-scaling-stroke"/>` : '';
    const futLine = fut.map((p) => `${X(p.t).toFixed(1)},${Y(p.y).toFixed(1)}`).join(' ');
    return `<svg class="line proj" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Projected growth over the next year"><polygon points="${band}" class="band"/>${pastLine}<polyline points="${futLine}" class="stroke dash" vector-effect="non-scaling-stroke"/><line x1="${X(now).toFixed(1)}" x2="${X(now).toFixed(1)}" y1="0" y2="${H}" class="today" vector-effect="non-scaling-stroke"/></svg>
      <div class="axis"><span>${past.length >= 2 ? esc(new Date(start).toLocaleDateString()) : 'Today'} · ${fmt(key, past.length >= 2 ? past[0].y : base[key])}</span><span>${fmt(key, at(key, 365))} · ${dateIn(365)}</span></div>`;
  })();
  const how = pace.kind === 'measured'
    ? `Based on the pace measured over the last ${pace.span} days of saved history${pace.subsRough ? ' (subscribers estimated from views, since YouTube’s rounded count hasn’t moved)' : ''}.`
    : 'Estimated from the channel’s public numbers: daily views from its lifetime and recent uploads, and how many viewers usually subscribe. The panel saves this channel’s numbers daily, so after two weeks this becomes a measured pace.';
  const perDay = (k, label) => (rate[k] == null ? '' : `<div><b>${rate[k] >= 0 ? '+' : '−'}${k === 'n' ? (Math.abs(rate[k]) * 30).toFixed(1) : pcompact(Math.abs(Math.round(rate[k] * (k === 's' && Math.abs(rate[k]) < 1 ? 30 : 1))))}</b><span>${label}</span></div>`);
  const subsLabel = pace.subs != null && Math.abs(pace.subs) < 1 ? 'subscribers a month' : 'subscribers a day';
  return `<div class="seg mini" data-pkey>${[['s', 'Subscribers'], ['v', 'Total views'], ['n', 'Videos']].map(([k, n]) => `<button type="button" data-pk="${k}" class="${k === key ? 'on' : ''}">${n}</button>`).join('')}</div>
    <div class="minis">${perDay('s', subsLabel)}${perDay('v', 'views a day')}${perDay('n', 'videos a month')}</div>
    ${chart}
    <div class="scroll"><table class="proj-table"><thead><tr><th>In</th><th>Subscribers</th><th>Total views</th><th>Videos</th></tr></thead><tbody>
      <tr class="now"><td>Today</td><td>${fmt('s', base.s)}</td><td>${fmt('v', base.v)}</td><td>${fmt('n', base.n)}</td></tr>
      ${HORIZONS.map(([label, days]) => `<tr><td>${label}<small class="muted">${dateIn(days)}</small></td><td>${fmt('s', at('s', days))}${range('s', days)}</td><td>${fmt('v', at('v', days))}${range('v', days)}</td><td>${fmt('n', at('n', days))}</td></tr>`).join('')}
    </tbody></table></div>
    ${miles}
    <p class="muted"><span class="pill ${pace.kind === 'measured' ? 'monetized' : 'unknown'}">${pace.kind === 'measured' ? 'Measured pace' : 'Estimated pace'}</span> ${how} Projections assume the current pace continues; one big video (or a quiet spell) changes them a lot, so the further out, the rougher.</p>`;
}
// A short preview of the projections near the top of a channel result, linking to the full tab.
function projPeekHtml(d, h) {
  const pace = channelPace(d, h), st = d.stats;
  if (!pace || st.subscribers == null || pace.subs == null) return '';
  const u = pace.kind === 'measured' ? 0.2 : 0.45, yr = 365;
  const subs = Math.max(0, Math.round(st.subscribers + pace.subs * yr));
  const lo = Math.max(0, Math.round(st.subscribers + pace.subs * yr * (pace.subs >= 0 ? 1 - u : 1 + u))), hi = Math.max(0, Math.round(st.subscribers + pace.subs * yr * (pace.subs >= 0 ? 1 + u : 1 - u)));
  const views = st.views != null ? Math.round(st.views + pace.views * yr) : null;
  const next = pace.subs > 0.01 ? MILESTONES.find((m) => m > st.subscribers) : null;
  const days = next ? (next - st.subscribers) / pace.subs : null;
  const when = days == null ? '' : days < 45 ? `in about ${Math.max(1, Math.round(days))} days` : days < 548 ? `in about ${Math.round(days / 30.4)} months` : days < 20 * 365 ? `in about ${(days / 365).toFixed(1)} years` : '';
  const dateIn = (n) => new Date(Date.now() + n * DAY_MS).toLocaleDateString([], { month: 'short', year: 'numeric' });
  return `<div class="an-head"><h2>Where it’s heading</h2><span class="pill ${pace.kind === 'measured' ? 'monetized' : 'unknown'}">${pace.kind === 'measured' ? 'Measured pace' : 'Estimated pace'}</span></div>
    <div class="peek-row">
      <div><b>${pcompact(subs)}</b><span>subscribers in a year</span><small>${pcompact(lo)}–${pcompact(hi)} · ${dateIn(yr)}</small></div>
      ${views != null ? `<div><b>${pcompact(views)}</b><span>total views in a year</span><small>+${pcompact(Math.round(pace.views * yr))} from today</small></div>` : ''}
      <div>${next && when ? `<b>${pcompact(next)}</b><span>subscribers ${when}</span><small>${dateIn(days)}</small>` : `<b>${pace.subs < -0.01 ? 'Shrinking' : 'Flat'}</b><span>subscriber count lately</span><small>${pace.subs < -0.01 ? `about −${pcompact(Math.round(-pace.subs * 30))} a month` : 'no milestone in sight'}</small>`}</div>
    </div>
    <button type="button" class="copy peek-more" data-act="projections">See full projections</button>`;
}
function fillProjPeek(d) {
  const box = $('proj-peek'); if (!box) return;
  box.innerHTML = projPeekHtml(d, null);
  // Upgrade to the measured pace once the saved history arrives.
  api('/api/history', { url: d.channel.url }).then((h) => { growth = h; const b = $('proj-peek'); if (b) b.innerHTML = projPeekHtml(d, h); if (chan?.d === d && (h.points || []).length >= 2) renderPeriod(false); }).catch(() => {});
}
async function loadProjection(d) {
  const body = document.querySelector('.analytics[data-an="channel"] .an-body'); if (!body) return;
  let h = growth && growth.id === d.channel.id ? growth : null;
  if (!h) { try { h = await api('/api/history', { url: d.channel.url }); growth = h; } catch { h = null; } }
  projState = { d, h };
  const cur = document.querySelector('.analytics[data-an="channel"] [data-pane="future"].on');
  if (cur) body.innerHTML = projectionHtml(d, h);
}
// Sideways tab rows: drop the fade once scrolled to the end.
document.addEventListener('scroll', (e) => { const t = e.target; if (t.classList?.contains('an-tabs')) t.classList.toggle('end', t.scrollLeft + t.clientWidth >= t.scrollWidth - 2); }, true);
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-pk]'); if (!b || !projState) return;
  const body = b.closest('.an-body'); if (body) body.innerHTML = projectionHtml(projState.d, projState.h, b.dataset.pk);
});
async function loadGrowth(url) {
  const body = document.querySelector('.analytics[data-an="channel"] .an-body'); if (!body) return;
  try { growth = await api('/api/history', { url }); body.innerHTML = growthHtml(growth, 's'); }
  catch (e) { body.innerHTML = e.code === 'quota' ? quotaHtml() : `<div class="err">${esc(e.message)}</div>`; startResetTimers(); }
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-gk]'); if (!b || !growth) return;
  const body = b.closest('.an-body'); if (body) body.innerHTML = growthHtml(growth, b.dataset.gk);
});
document.addEventListener('click', (e) => {
  const card = e.target.closest('.analytics[data-an]'); if (!card) return;
  const a = analyticsData.get(card.dataset.an); if (!a) return;
  const pane = e.target.closest('[data-pane]'), metric = e.target.closest('[data-metric]');
  if (pane) { pane.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' }); card.querySelectorAll('[data-pane]').forEach((b) => b.classList.toggle('on', b === pane)); card.querySelector('.an-body').innerHTML = a.panes[pane.dataset.pane](); }
  if (metric) { card.querySelectorAll('[data-metric]').forEach((b) => b.classList.toggle('on', b === metric)); card.querySelector('.chart-wrap').innerHTML = barChart(a.vids, metric.dataset.metric); }
});

// ---------- overall score for a published video ----------
function videoScoreShell(id = 'vscore') { return `<div class="card analytics" id="${id}"><div class="an-head"><h2>Video score</h2><span class="muted">Working it out…</span></div></div>`; }
async function fillVideoScore(d, box = $('vscore')) {
  if (!box) return;
  const v = d.video, s = d.stats, p = d.performance;
  // Guess the main keyword: the first tag, else the longest shared phrase isn't knowable, so leave it out.
  const kwd = (v.tags[0] || '').toLowerCase();
  const seo = seoChecks(kwd, v.title, v.description.text || '', v.tags);
  const title = titleScore(v.title, kwd);
  const peers = (d.peers || []).filter((x) => x.isShort === v.isShort);
  const rivalStats = await Promise.all(peers.filter((x) => x.thumb).slice(0, 12).map((x) => imgStats('/api/img?u=' + encodeURIComponent(x.thumb)).then((st) => ({ ...st, views: x.views })).catch(() => null)));
  const thumb = v.thumb ? await thumbScore('/api/img?u=' + encodeURIComponent(v.thumb), rivalStats).catch(() => null) : null;
  // Performance: views versus the channel's usual (2× usual ≈ 85, 4× and up = 100).
  const mult = p.multiple;
  const perf = mult == null ? null : Math.round(mult >= 4 ? 100 : mult >= 1 ? 60 + 25 * Math.log2(mult) : Math.max(10, 60 * mult));
  const rate = (k) => { const vals = peers.map((x) => (x.views ? (x[k] || 0) / x.views : null)).filter((x) => x != null); return vals.length ? median(vals) : null; };
  const lr = rate('likes'), cr = rate('comments');
  const myLr = s.likes != null && s.views ? s.likes / s.views : null, myCr = s.comments != null && s.views ? s.comments / s.views : null;
  const rel = (mine, usual) => (mine == null || !usual ? null : Math.max(10, Math.min(100, Math.round(60 * (mine / usual)))));
  const engParts = [rel(myLr, lr), rel(myCr, cr)].filter((x) => x != null);
  const eng = engParts.length ? Math.round(engParts.reduce((a, b) => a + b, 0) / engParts.length) : null;
  const parts = [
    { name: 'Performance', s: perf, w: 35, tip: mult != null && mult < 1 ? `Getting ${mult}× the channel’s usual views. Packaging (title and thumbnail) is the usual fix.` : null },
    { name: 'Thumbnail', s: thumb?.total ?? null, w: 20, tip: thumb && thumb.parts.filter((x) => x.s < 70).sort((a, b) => a.s - b.s)[0]?.tip },
    { name: 'Title', s: title.total, w: 15, tip: title.parts.filter((x) => x.s < 80).sort((a, b) => a.s - b.s)[0]?.tip },
    { name: 'SEO', s: seo.score, w: 15, tip: seo.c.find((x) => !x.ok)?.tip },
    { name: 'Engagement', s: eng, w: 15, tip: eng != null && eng < 55 ? 'Fewer likes and comments than usual for this channel: ask a question in the video, pin a comment.' : null },
  ].filter((x) => x.s != null);
  const total = Math.round(parts.reduce((a, x) => a + x.s * x.w, 0) / parts.reduce((a, x) => a + x.w, 0));
  const grade = total >= 80 ? 'Excellent' : total >= 65 ? 'Good' : total >= 50 ? 'Average' : 'Needs work';
  const tips = parts.filter((x) => x.tip && x.s < 75).sort((a, b) => a.s - b.s).slice(0, 3);
  box.innerHTML = `<div class="an-head"><h2>Video score</h2><span class="muted">${kwd ? `Main keyword taken from its first tag: “${esc(kwd)}”` : 'This video has no tags, so its keyword is unknown'}</span></div>
    <div class="vscore"><div class="score-ring" style="--p:${total}"><b>${total}</b><span>${grade}</span></div>
      <div>${hbars(parts.map((x) => ({ name: x.name, value: x.s })), (n) => String(n))}</div></div>
    ${tips.length ? `<h3>What would help most</h3>${tips.map((x) => `<p class="note"><b>${esc(x.name)}:</b> ${esc(x.tip)}</p>`).join('')}` : '<p class="note">No big weak spots. Nice work.</p>'}
    <p class="muted">Performance and engagement are compared with the channel’s own recent ${v.isShort ? 'Shorts' : 'videos'}; the thumbnail is compared with the channel’s other thumbnails. An estimate, not YouTube’s own data.</p>`;
}

// ---------- best time to upload ----------
// Groups a channel's settled long uploads by weekday and time of day (viewer's local time),
// and compares each group's median views with the channel's typical video.
function timing(d) {
  const vids = d.videos.filter((v) => !v.isShort && v.ageDays >= 3);
  const base = d.summary.medianViewsLong;
  if (vids.length < 8 || !base) return '<p class="muted">This channel hasn’t posted enough long videos recently to tell (we need at least 8).</p>';
  const med = (a) => { const s = [...a].sort((x, y) => x - y); const h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; };
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const blocks = ['Night 0–4', 'Early 4–8', 'Morning 8–12', 'Midday 12–16', 'Evening 16–20', 'Late 20–24'];
  const group = (keyOf, names) => names.map((name, i) => {
    const g = vids.filter((v) => keyOf(new Date(v.published)) === i).map((v) => v.views);
    return { name, n: g.length, x: g.length ? med(g) / base : null };
  });
  const rows = (list) => {
    // Groups with fewer than 2 uploads are shown but not charted: one lucky video says little.
    const solid = list.filter((r) => r.n >= 2 && r.x != null);
    const max = Math.max(1, ...solid.map((r) => r.x));
    const top = Math.max(0, ...solid.map((r) => r.x));
    return list.map((r) => `<div class="brow"><span>${esc(r.name)}</span><div class="track">${r.n >= 2 ? `<i class="${r.x === top ? 'hot' : ''}" style="width:${(r.x / max) * 100}%"></i>` : ''}</div>
      <b>${r.n >= 2 ? r.x.toFixed(1) + '×' : r.n ? 'too few' : '—'}<small class="muted"> ${r.n}</small></b></div>`).join('');
  };
  return `<div class="bars" style="margin-top:6px">
    <div><h3>By weekday</h3>${rows(group((t) => t.getDay(), days))}</div>
    <div><h3>By time of day (your time)</h3>${rows(group((t) => Math.floor(t.getHours() / 4), blocks))}</div></div>
    <p class="muted">“2×” means videos posted then got twice the channel’s usual views. The small number is how many videos were posted at that time. This uses the last ${vids.length} uploads, so treat it as a hint, not a rule.</p>`;
}

// ---------- monetization check ----------
// ---------- analytics period: 7 / 10 / 20 / 30 / 90 days, a year, or all time ----------
// Everything below the channel name follows the chosen period: the tiles, earnings and the Analytics card.
// Views and subscribers gained come from the panel's saved daily history when it covers the period
// (measured), otherwise from the channel's usual pace (estimated). Uploads older than the first 50 are
// fetched only when a period needs them (up to the newest 500).
const PERIOD_UI = [['7', '7 days'], ['10', '10 days'], ['20', '20 days'], ['30', '30 days'], ['90', '90 days'], ['365', '1 year'], ['all', 'All time']];
let chan = null; // { d, deep, period, loading }
const periodName = (P) => (P === 'all' ? 'all time' : P === '365' ? 'the last year' : `the last ${P} days`);
function periodSource(d) { return chan && chan.d === d && chan.deep ? chan.deep.videos : d.videos; }
// Do the uploads we have reach back far enough for this period?
function periodCovered(d, P) {
  const src = periodSource(d);
  if ((chan?.deep && chan.deep.complete) || (d.stats.videos != null && src.length >= d.stats.videos) || src.length < 50) return true;
  if (P === 'all') return !!chan?.deep; // 500 newest is as far as we go
  return Math.max(...src.map((v) => v.ageDays)) >= Number(P);
}
function periodVideos(d, P) { const src = periodSource(d); return P === 'all' ? src : src.filter((v) => v.ageDays <= Number(P)); }
function periodSummary(vids, days) {
  const settled = vids.filter((v) => v.ageDays >= 3), pick = (sh, k) => median(settled.filter((v) => v.isShort === sh).map((v) => v[k]));
  return { sample: vids.length, uploadsPerWeek: days ? Math.round((vids.length / (days / 7)) * 10) / 10 : null, medianViewsLong: pick(false, 'views'), medianViewsShort: pick(true, 'views'), medianVphLong: pick(false, 'vph'), medianVphShort: pick(true, 'vph'), longCount: vids.filter((v) => !v.isShort).length, shortCount: vids.filter((v) => v.isShort).length };
}
function periodData(d, P) {
  const vids = periodVideos(d, P), days = P === 'all' ? null : Number(P);
  const src = periodSource(d), capped = P === 'all' && d.stats.videos > src.length;
  return { ...d, videos: vids, summary: { ...d.summary, ...periodSummary(vids, days) }, orig: d, periodLabel: P === 'all' ? (capped ? `All time · newest ${src.length} of ${full(d.stats.videos)} uploads` : `All time · ${vids.length} uploads`) : `${PERIOD_UI.find((x) => x[0] === P)[1]} · ${vids.length} upload${vids.length === 1 ? '' : 's'}` };
}
// Views and subscribers the whole channel gained in the period.
function periodGains(d, P) {
  const st = d.stats;
  if (P === 'all') return { views: st.views, subs: st.hidden ? null : st.subscribers, kind: 'total' };
  const days = Number(P), h = growth && growth.id === d.channel.id ? growth : null, pts = (h?.points || []).filter((p) => p.v != null);
  if (pts.length >= 2) {
    const target = new Date(Date.now() - days * DAY_MS).toISOString().slice(0, 10), last = pts[pts.length - 1];
    let start = null; for (let i = pts.length - 1; i >= 0; i--) if (pts[i].d <= target) { start = pts[i]; break; }
    if (start && start !== last) return { views: last.v - start.v, subs: last.s != null && start.s != null ? last.s - start.s : null, kind: 'measured' };
  }
  const pace = channelPace(d, null);
  return pace ? { views: Math.round(pace.views * days), subs: pace.subs != null ? Math.round(pace.subs * days) : null, kind: 'estimated' } : { views: null, subs: null, kind: 'estimated' };
}
// Long/Short split of views for pay rates: from the period's uploads, else all loaded uploads.
function shortShare(vids) { const sum = (a) => a.reduce((t, v) => t + v.views, 0), all = sum(vids); return all ? sum(vids.filter((v) => v.isShort)) / all : 0; }
function payFor(views, share, rpm) { const r = {}; for (const k of ['low', 'mid', 'high']) r[k] = Math.round((views * (1 - share) / 1000) * rpm.long[k] + (views * share / 1000) * rpm.short[k]); return r; }
function periodTiles(d, P) {
  const vids = periodVideos(d, P), g = periodGains(d, P), sm = periodSummary(vids, P === 'all' ? null : Number(P));
  const tag = g.kind === 'measured' ? 'measured' : g.kind === 'estimated' ? 'estimated' : '';
  const upViews = vids.reduce((t, v) => t + v.views, 0), best = [...vids].sort((a, b) => b.views - a.views)[0];
  const t = (b, s, small = '') => `<div class="tile"><b>${b}</b><span>${s}</span>${small ? `<small>${small}</small>` : ''}</div>`;
  const cov = periodCovered(d, P) ? '' : '<p class="note">Fetching older uploads for this period…</p>';
  return `${cov}<div class="tiles">
    ${P === 'all' ? t(compact(g.views), 'Total views, all time') : t((g.views != null ? '+' : '') + compact(g.views), 'Views gained', tag)}
    ${P === 'all' ? t(d.stats.hidden ? 'Hidden' : compact(g.subs), 'Subscribers, all time') : t(g.subs == null ? '—' : (g.subs >= 0 ? '+' : '−') + compact(Math.abs(g.subs)), `Subscribers gained`, tag)}
    ${t(full(vids.length), `Uploads${P === 'all' ? ' counted' : ''}`, `${sm.longCount} long · ${sm.shortCount} Shorts`)}
    ${t(compact(upViews), 'Views on those uploads')}
    ${t(compact(sm.medianViewsLong), 'Usual views, long video')}
    ${t(compact(sm.medianViewsShort), 'Usual views, Short')}
    ${t(vphFmt(sm.medianVphLong), 'Usual views an hour, long')}
    ${t(P === 'all' ? (d.summary.uploadsPerWeek ?? '—') : (sm.uploadsPerWeek ?? '—'), P === 'all' ? 'Videos a week, lately' : 'Videos a week')}
    ${best ? `<a class="tile best-up" href="https://www.youtube.com/watch?v=${esc(best.id)}" target="_blank" rel="noopener"><b>${compact(best.views)}</b><span>Top upload</span><small>${esc(best.title)}</small></a>` : t('—', 'Top upload')}
  </div>`;
}
function periodEarn(d, P) {
  const e = d.earnings;
  if (!e.applies) return `<h2>Estimated earnings, ${periodName(P)}</h2><div class="money">$0 <small>from ads</small></div><p class="muted">The channel isn’t monetized, so it earns nothing from YouTube ads. It may still earn from sponsors.</p>`;
  const vids = periodVideos(d, P), g = periodGains(d, P), rpm = e.rpm;
  const caveat = d.verdict !== 'monetized' ? '<p class="note">This only applies if the channel is monetized, which we couldn’t confirm.</p>' : '';
  if (P === 'all') {
    const L = e.lifetime;
    return `<h2>Estimated earnings, all time</h2>${L ? `<div class="money">${money(L.mid)} <small>likely · could be ${money(L.low)} to ${money(L.high)}</small></div>
      <p class="muted">From all ${compact(d.stats.views)} views, at typical YouTube pay for this mix of long videos and Shorts. Ads only started once the channel was monetized, so the real total is likely lower.</p>` : '<p class="muted">Not enough public numbers to estimate.</p>'}${caveat}`;
  }
  const share = shortShare(vids.length ? vids : periodSource(d));
  const all = g.views != null ? payFor(g.views, share, rpm) : null;
  const newUp = payFor(vids.reduce((t, v) => t + v.views, 0), shortShare(vids), rpm);
  return `<h2>Estimated earnings, ${periodName(P)}</h2>
    ${all ? `<div class="money">${money(all.mid)} <small>likely · could be ${money(all.low)} to ${money(all.high)}</small></div>
    <p class="muted">From about ${compact(g.views)} views the whole channel got in ${periodName(P)} (${g.kind === 'measured' ? 'measured from saved daily numbers' : 'estimated from its usual pace'}), at typical YouTube pay.</p>` : ''}
    <p class="muted">The ${vids.length} video${vids.length === 1 ? '' : 's'} uploaded in this period: about <b>${money(newUp.mid)}</b> (${money(newUp.low)} to ${money(newUp.high)}) from their ${compact(vids.reduce((t, v) => t + v.views, 0))} views.</p>${caveat}`;
}
function renderPeriod(withAnalytics = true) {
  if (!chan || !$('ch-tiles')) return;
  const { d, period: P } = chan;
  document.querySelectorAll('#ch-period [data-period]').forEach((b) => b.classList.toggle('on', b.dataset.period === P));
  $('ch-tiles').innerHTML = periodTiles(d, P);
  $('ch-earn').innerHTML = periodEarn(d, P);
  if (withAnalytics) $('ch-analytics').innerHTML = channelAnalytics(periodData(d, P));
}
async function setPeriod(P) {
  if (!chan) return;
  chan.period = P; renderPeriod();
  if (periodCovered(chan.d, P) || chan.loading) return;
  const d = chan.d; chan.loading = true;
  try { const deep = await api('/api/uploads', { url: d.channel.url }); if (chan?.d === d) { chan.deep = deep; renderPeriod(); csRender(); } }
  catch (err) { if (chan?.d === d && $('ch-tiles')) $('ch-tiles').insertAdjacentHTML('afterbegin', `<div class="err">${esc(err.message)}</div>`); }
  finally { if (chan?.d === d) chan.loading = false; }
}
document.addEventListener('click', (e) => { const b = e.target.closest('#ch-period [data-period]'); if (b) setPeriod(b.dataset.period); });

// ---------- search inside one channel ----------
// Matches titles, tags and the start of descriptions across the channel's newest 500 uploads (the same list
// the longer analytics periods use). Older videos can be searched with YouTube's own search, on request.
const fold = (x) => String(x || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
const reEsc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function markWords(text, words) {
  let h = esc(text); if (!words.length) return h;
  const re = new RegExp('(' + words.map((w) => reEsc(esc(w))).join('|') + ')', 'gi');
  return h.replace(re, '<mark>$1</mark>');
}
let csTimer = null, csOlder = null;
function csMatches(vids, q) {
  const phrase = fold(q).trim(), words = phrase.split(/\s+/).filter((w) => w.length > 1 || /\d/.test(w));
  if (!words.length) return [];
  return vids.map((v) => {
    const t = fold(v.title), tg = fold((v.tags || []).join(' | ')), ds = fold(v.desc);
    const all = t + ' ' + tg + ' ' + ds;
    if (!words.every((w) => all.includes(w))) return null;
    const where = [t.includes(phrase) || words.every((w) => t.includes(w)) ? 'title' : null, words.some((w) => tg.includes(w)) ? 'tags' : null, words.some((w) => ds.includes(w)) ? 'description' : null].filter(Boolean);
    return { v, where, rel: (t.includes(phrase) ? 4 : 0) + (where.includes('title') ? 3 : 0) + (where.includes('tags') ? 2 : 0) + (where.includes('description') ? 1 : 0) };
  }).filter(Boolean);
}
function csRender() {
  const out = $('cs-out'); if (!out || !chan) return;
  const q = $('cs-q').value.trim(), d = chan.d;
  if (!q) { out.innerHTML = '<p class="muted">Find every video this channel made about a topic, and how that topic does for them.</p>'; return; }
  if (!chan.deep?.videos?.[0] || !('tags' in chan.deep.videos[0])) { out.innerHTML = '<p class="wait">Reading this channel’s uploads…</p>'; return; }
  const src = chan.deep.videos, ids = new Set(src.map((v) => v.id));
  const older = csOlder && csOlder.q === fold(q) ? csOlder.videos.filter((v) => !ids.has(v.id)).map((v) => ({ ...v, older: true })) : [];
  const words = fold(q).split(/\s+/).filter(Boolean);
  let m = csMatches(src.concat(older), q);
  const usual = (v) => (v.isShort ? d.summary.medianViewsShort : d.summary.medianViewsLong) || null;
  m.forEach((x) => { const u = usual(x.v); x.mult = u ? x.v.views / u : null; });
  const sort = $('cs-sort').value;
  m.sort(sort === 'new' ? (a, b) => a.v.ageDays - b.v.ageDays : sort === 'x' ? (a, b) => (b.mult ?? -1) - (a.mult ?? -1) : (a, b) => b.v.views - a.v.views);
  const more = d.stats.videos > src.length && !(csOlder && csOlder.q === fold(q));
  const olderBtn = more ? `<p class="muted cs-older">Searched the newest ${src.length} of ${full(d.stats.videos)} uploads. <button type="button" class="copy" data-cs-older>Also search older videos</button> <small>(YouTube search, uses about 1% of today’s lookups)</small></p>` : '';
  if (!m.length) { out.innerHTML = `<p class="note">No videos about “${esc(q)}” in the ${full(src.length + older.length)} uploads searched.</p>${olderBtn}`; return; }
  const settled = m.filter((x) => x.v.ageDays >= 3 && x.mult != null), mid = median(settled.map((x) => x.mult));
  const L = m.filter((x) => !x.v.isShort).length, S = m.length - L, tv = m.reduce((t, x) => t + x.v.views, 0);
  const verdict = mid == null ? '' : mid >= 1.3 ? `<b class="good">This topic does well for them:</b> about ${mid.toFixed(1)}× their usual views.` : mid <= 0.75 ? `<b class="bad">This topic does worse than usual:</b> about ${mid.toFixed(1)}× their usual views.` : `This topic does about as well as their other videos (${mid.toFixed(1)}× usual).`;
  const shown = m.slice(0, chan.csShow || 40);
  out.innerHTML = `<div class="minis"><div><b>${m.length}</b><span>video${m.length === 1 ? '' : 's'} (${L} long · ${S} Shorts)</span></div><div><b>${compact(tv)}</b><span>views in total</span></div><div><b>${compact(median(m.map((x) => x.v.views)))}</b><span>usual views on these</span></div></div>
    ${verdict ? `<p class="note">${verdict}</p>` : ''}
    <div class="vids cs-list">${shown.map(({ v, where, mult }) => `<a class="vid" href="https://www.youtube.com/watch?v=${esc(v.id)}" target="_blank" rel="noopener">${thumbBox(v)}
      <div><div class="t">${markWords(v.title, words)}</div>
      <div class="muted">${compact(v.views)} views · ${ago(v.published)} <span class="cs-date">(${new Date(v.published).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' })})</span>${v.isShort ? '<span class="tag">Short</span>' : ''}${mult != null ? ` · <b>${mult.toFixed(1)}×</b> usual` : ''}${v.older ? ' · older video' : ''}</div>
      <div class="muted cs-where">Found in ${where.join(', ')}</div></div></a>`).join('')}</div>
    ${m.length > shown.length ? `<button type="button" class="ghost cs-more" data-cs-more>Show ${Math.min(40, m.length - shown.length)} more</button>` : ''}
    ${olderBtn}`;
}
async function csSearch() {
  if (!chan) return;
  chan.csShow = 40; csRender();
  if ($('cs-q').value.trim() && !(chan.deep?.videos?.[0] && 'tags' in chan.deep.videos[0]) && !chan.loading) {
    const d = chan.d; chan.loading = true;
    try { const deep = await api('/api/uploads', { url: d.channel.url }); if (chan?.d === d) { chan.deep = deep; csRender(); if (chan.period !== '30') renderPeriod(); } }
    catch (err) { if (chan?.d === d) $('cs-out').innerHTML = `<div class="err">${esc(err.message)}</div>`; }
    finally { if (chan?.d === d) chan.loading = false; }
  }
}
document.addEventListener('input', (e) => { if (e.target.id === 'cs-q') { clearTimeout(csTimer); csTimer = setTimeout(csSearch, 250); } });
document.addEventListener('change', (e) => { if (e.target.id === 'cs-sort') csRender(); });
document.addEventListener('click', async (e) => {
  if (e.target.closest('[data-cs-more]')) { chan.csShow = (chan.csShow || 40) + 40; csRender(); return; }
  const b = e.target.closest('[data-cs-older]'); if (!b || !chan) return;
  const q = $('cs-q').value.trim(); b.disabled = true; b.textContent = 'Searching…';
  try { const r = await api('/api/chansearch', { url: chan.d.channel.url, q }); csOlder = { q: fold(q), videos: r.videos }; csRender(); }
  catch (err) { b.disabled = false; b.textContent = 'Also search older videos'; b.insertAdjacentHTML('afterend', `<span class="err">${esc(err.message)}</span>`); }
});

function channelHtml(d) {
  const c = d.channel, s = d.stats, m = d.summary, e = d.earnings, mon = d.monetization;
  const subNote = s.hidden ? 'hidden by the channel' : s.subscribers >= 1000 ? 'rounded by YouTube' : 'exact count';
  const max = Math.max(1, ...d.videos.map((v) => v.views));
  const vids = d.videos.slice(0, 12).map((v) => {
    const base = v.isShort ? m.medianViewsShort : m.medianViewsLong;
    const x = base ? v.views / base : null;
    return `<a class="vid" href="https://www.youtube.com/watch?v=${esc(v.id)}" target="_blank" rel="noopener">
      ${thumbBox(v)}
      <div><div class="t">${esc(v.title)}</div>
      <div class="muted">${compact(v.views)} views · ${ago(v.published)}${v.isShort ? '<span class="tag">Short</span>' : ''}${x != null ? ` · <b>${x.toFixed(1)}×</b> usual` : ''}</div>
      <div class="muted">${vphFmt(v.vph)} views an hour since it went up · ${v.likes != null ? compact(v.likes) + ' likes' : 'likes hidden'}</div>
      <div class="meter"><i class="${x >= 2 ? 'hot' : ''}" style="width:${(v.views / max) * 100}%"></i></div></div></a>`;
  }).join('');
  return `
  <div class="verdict ${d.verdict}">${ICON[d.verdict]}<div><b>${LABEL[d.verdict]}</b><span>${esc(mon.detail)}</span>${mon.confidence ? `<small class="conf">How sure: ${esc(mon.confidence)}</small>` : ''}</div></div>
  <div class="panel">
    <div class="who">${safeUrl(c.avatar) ? `<img src="${esc(c.avatar)}" alt="" referrerpolicy="no-referrer">` : ''}
      <div><a href="${esc(c.url)}" target="_blank" rel="noopener">${esc(c.name)}</a>
      <small>${[c.handle, c.country, 'joined ' + new Date(c.created).getFullYear()].filter(Boolean).map(esc).join(' · ')}</small></div></div>
    <p class="totals">${s.hidden ? 'Subscribers hidden' : `<b>${compact(s.subscribers)}</b> subscribers (${subNote})`} · <b>${compact(s.views)}</b> total views · <b>${full(s.videos)}</b> public videos</p>
    <div class="period-bar"><span>Show</span><div class="seg mini" id="ch-period" role="group" aria-label="Period">${PERIOD_UI.map(([k, n]) => `<button type="button" data-period="${k}" class="${k === '30' ? 'on' : ''}">${n}</button>`).join('')}</div>
      <button type="button" class="copy ch-out-btn" data-ch-outliers="${esc(c.url)}">${AN_ICON}See this channel’s outliers</button></div>
    <div id="ch-tiles">${periodTiles(d, '30')}    </div>
    <div class="card ch-search" id="ch-search">
      <div class="an-head"><h2>Search this channel’s videos</h2><span class="muted">Titles, tags and descriptions</span></div>
      <div class="cs-bar"><input id="cs-q" type="search" autocomplete="off" placeholder="A word or topic, e.g. camera" aria-label="Search this channel’s videos">
        <select id="cs-sort" aria-label="Sort"><option value="views">Most viewed</option><option value="new">Newest</option><option value="x">Best vs usual</option></select></div>
      <div id="cs-out" aria-live="polite"><p class="muted">Find every video this channel made about a topic, and how that topic does for them.</p></div>
    </div>
    <div class="card proj-peek" id="proj-peek"></div>
    <div class="cols">
      <div id="ch-earn">${periodEarn(d, '30')}</div>
      <div><h2>Why we think so</h2><ul class="ev">${mon.evidence.map((x) => `<li class="w-${esc(x.weight)}"><span>${esc(x.label)}${WEIGHT[x.weight] ? `<span class="wt">${WEIGHT[x.weight]}</span>` : ''}</span><em>${esc(x.value)}</em></li>`).join('')}</ul>
        ${d.adChecks?.length ? `<h3 style="margin-top:14px">Ads on the recent videos we checked</h3>${d.adChecks.map((a) => { const v = d.videos.find((x) => x.id === a.id); return `<div class="quote">${esc(v ? v.title : a.id)}<small>${esc(a.error ? 'couldn’t check this time' : adText(a))}</small></div>`; }).join('')}` : ''}
        ${mon.notes.map((n) => `<p class="note">${esc(n)}</p>`).join('')}</div>
    </div>
    ${channelAudit(d)}
    <div id="ch-analytics">${channelAnalytics(periodData(d, '30'))}</div>

    <details><summary>Best days and times to upload, from this channel’s results</summary>${timing(d)}</details>
    <details><summary>Latest ${Math.min(12, d.videos.length)} uploads and how each did</summary><div class="vids">${vids || '<p class="muted">No public uploads.</p>'}</div>
      <p class="muted">“Usual” is the middle result of the last ${m.sample} uploads that are at least 3 days old, so one viral hit doesn’t throw it off. Views an hour are counted from when each video went up.</p></details>
    <div class="acts">
      <button type="button" data-ch-outliers="${esc(c.url)}">See this channel’s outliers</button>
      <button type="button" data-act="compare">Compare with other channels</button>
      <button type="button" data-act="lab">Use its videos in the Thumbnail lab</button>
      <button type="button" data-act="calc">Open in the calculator</button>
    </div>
    <p class="muted">Numbers as of ${new Date(d.checkedAt).toLocaleString()}.</p>
  </div>`;
}

let lastChannelLink = '';
// A pasted video or Short gets a verdict for that video; a channel link gets the whole channel.
const isVideoLink = (s) => /youtu\.be\/|[?&]v=[\w-]{11}|\/(shorts|live|embed)\/[\w-]{11}/i.test(s) || /^[\w-]{11}$/.test(s.trim());

// A button that saves the video's biggest thumbnail (named after the video).
function thumbDownload(v) {
  const t = v.thumbBig || (v.thumb ? { url: v.thumb } : null);
  if (!t) return '';
  const size = t.width && t.height ? `${t.width}×${t.height}` : '';
  const small = t.width && t.width < 1280;
  return `<a class="copy dl" href="/api/img?u=${encodeURIComponent(t.url)}&dl=${encodeURIComponent(v.title || 'thumbnail')}" download="${esc(fileName(v.title))}.jpg">${DL_ICON}Download thumbnail${size ? ` <small>${size}</small>` : ''}</a>${small ? '<small class="muted dl-note">This is the biggest size YouTube has for this video.</small>' : ''}`;
}
const fileName = (t) => ((t || '').normalize('NFKD').replace(/[^\w .()-]+/g, '-').replace(/-{2,}/g, '-').trim().slice(0, 80) || 'thumbnail');
// Save the thumbnail straight to the device. Phones get the share sheet (with "Save Image");
// computers save the file. If anything fails, the plain link still downloads it.
document.addEventListener('click', async (e) => {
  const a = e.target.closest('a.dl'); if (!a) return;
  e.preventDefault();
  const label = a.innerHTML; a.setAttribute('aria-busy', 'true');
  try {
    const r = await fetch(a.href); if (!r.ok) throw new Error();
    const blob = await r.blob(), name = a.getAttribute('download') || 'thumbnail.jpg';
    const file = new File([blob], name, { type: blob.type || 'image/jpeg' });
    const phone = matchMedia('(pointer: coarse)').matches;
    if (phone && navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file] }); } catch (err) { if (err.name !== 'AbortError') throw err; }
    } else {
      const u = URL.createObjectURL(blob), t = document.createElement('a');
      t.href = u; t.download = name; document.body.append(t); t.click(); t.remove();
      setTimeout(() => URL.revokeObjectURL(u), 10000);
      a.innerHTML = DL_ICON + 'Saved'; setTimeout(() => { a.innerHTML = label; }, 1800);
    }
  } catch { location.href = a.href; }
  finally { a.removeAttribute('aria-busy'); }
});
const DL_ICON = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg>';

// Short labels for one video's verdict (the same verdict the Monetization tab shows for a video link).
const VIDEO_LABEL = { monetized: 'Monetized', likely: 'Probably monetized', unknown: 'Can’t tell', unlikely: 'Probably not monetized', not_monetized: 'Not monetized' };
function videoMonHtml(d) {
  const v = d.video, m = d.monetization, c = d.channel, s = d.stats, e = d.earnings;
  const LV = { monetized: 'This video is monetized', likely: 'Probably monetized', unknown: 'Can’t tell', unlikely: 'Probably not monetized', not_monetized: 'Not monetized' };
  return `
  <div class="verdict ${m.verdict}">${ICON[m.verdict]}<div><b>${LV[m.verdict]}</b><span>${esc(m.detail)}</span>${m.confidence ? `<small class="conf">How sure: ${esc(m.confidence)}</small>` : ''}</div></div>
  <div class="panel">
    <div class="vrow">
      <div class="thumbcol"><a href="${esc(v.url)}" target="_blank" rel="noopener">${thumbBox(v, 'Thumbnail')}</a>${thumbDownload(v)}</div>
      <div><h2>${esc(v.title)}</h2>
        <p class="muted">${ago(v.published)}${v.duration ? ' · ' + clock(v.duration) : ''}${v.isShort ? ' · Short' : ''}</p>
        <p class="adline">Ads: <b>${esc(v.isShort ? 'Shorts earn from a shared ad pool' : adText(d.ads))}</b></p></div>
    </div>
    <div class="tiles">
      <div class="tile"><b>${compact(s.views)}</b><span>Views</span></div>
      <div class="tile"><b>${s.likesHidden ? '~' + compact(s.likesEstimate?.likes) : compact(s.likes)}</b><span>${s.likesHidden ? 'Likes, estimated (hidden by the creator)' : 'Likes'}</span></div>
      <div class="tile"><b>${vphFmt(s.vph)}</b><span>Views an hour since it went up</span></div>
      <div class="tile"><b>${e.applies ? money(e.mid) : '$0'}</b><span>${e.applies ? `Likely earned so far (${money(e.low)} to ${money(e.high)})` : 'Earned from YouTube ads'}</span></div>
    </div>
    ${videoAnalytics(d)}
    <div class="cols">
      <div><h2>Why we think so</h2><ul class="ev">${m.evidence.map((x) => `<li class="w-${esc(x.weight)}"><span>${esc(x.label)}${WEIGHT[x.weight] ? `<span class="wt">${WEIGHT[x.weight]}</span>` : ''}</span><em>${esc(x.value)}</em></li>`).join('')}</ul>
        ${m.notes.map((n) => `<p class="note">${esc(n)}</p>`).join('')}</div>
      <div><h2>Its channel</h2>
        <div class="who">${safeUrl(c.avatar) ? `<img src="${esc(c.avatar)}" alt="" referrerpolicy="no-referrer">` : ''}<div><a href="${esc(c.url)}" target="_blank" rel="noopener">${esc(c.name)}</a><small>${c.stats.hidden ? 'subscribers hidden' : compact(c.stats.subscribers) + ' subscribers'}</small></div></div>
        <p><span class="pill ${c.verdict}">Channel: ${LABEL[c.verdict]}</span> <span class="muted">${esc(c.detail)}</span></p>
        <div class="acts"><button type="button" data-act="whole">Check the whole channel</button><button type="button" data-ch-outliers="${esc(c.url)}">See this channel’s outliers</button><button type="button" data-act="deep">See full video details</button></div>
      </div>
    </div>
    <p class="muted">Numbers as of ${new Date(d.checkedAt).toLocaleString()}.</p>
  </div>`;
}
$('check-form').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const link = await resolveQuery($('check-url'), 'any');
  if (!link) return;
  busy($('check-form'), $('check-out'), 'Asking YouTube…', async () => {
    if (isVideoLink(link)) {
      const d = await api('/api/video', { url: link });
      lastChannelLink = d.channel.url;
      lastVideo = { link, d };
      $('check-out').innerHTML = videoMonHtml(d);
    } else {
      const d = await api('/api/channel', { url: link });
      lastChannelLink = link;
      chan = { d, deep: null, period: '30', loading: false }; csOlder = null;
      $('check-out').innerHTML = channelHtml(d);
      fillProjPeek(d);
    }
  });
});
$('check-out').addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  if (b.dataset.act === 'compare') { $('cmp-1').value = lastChannelLink; go('compare'); $('cmp-2').focus(); }
  if (b.dataset.act === 'projections') { const t = document.querySelector('.analytics[data-an="channel"] [data-pane="future"]'); if (t) { t.click(); t.closest('.analytics').scrollIntoView({ behavior: 'smooth', block: 'start' }); } }
  if (b.dataset.act === 'lab') { $('fill-url').value = lastChannelLink; go('thumbnails'); $('fill-form').requestSubmit(); }
  if (b.dataset.act === 'whole') { $('check-url').value = lastChannelLink; $('check-form').requestSubmit(); return; }
  if (b.dataset.act === 'deep') { $('video-url').value = lastVideo?.link || ''; go('video'); $('video-form').requestSubmit(); return; }
  if (b.dataset.act === 'calc') { $('calc-url').value = lastChannelLink; go('calculator'); $('calc-load').requestSubmit(); }
});
examples($('check-form'), [['@MrBeast', '@MrBeast'], ['@mkbhd', '@mkbhd'], ['A video link', 'https://youtu.be/dQw4w9WgXcQ']], (v) => { $('check-url').value = v; $('check-form').requestSubmit(); });

// ---------- compare ----------
const ROWS = [
  ['Monetized', (d) => `<span class="pill ${d.verdict}">${LABEL[d.verdict]}</span>`, null],
  ['Subscribers', (d) => (d.stats.hidden ? 'Hidden' : compact(d.stats.subscribers)), (d) => (d.stats.hidden ? null : d.stats.subscribers)],
  ['Total views', (d) => compact(d.stats.views), (d) => d.stats.views],
  ['Videos', (d) => full(d.stats.videos), (d) => d.stats.videos],
  ['Channel age', (d) => ((Date.now() - Date.parse(d.channel.created)) / 3.156e10).toFixed(1) + ' yrs', null],
  ['Uploads a week', (d) => d.summary.uploadsPerWeek ?? '—', (d) => d.summary.uploadsPerWeek],
  ['Usual views, long videos', (d) => compact(d.summary.medianViewsLong), (d) => d.summary.medianViewsLong],
  ['Usual views, Shorts', (d) => compact(d.summary.medianViewsShort), (d) => d.summary.medianViewsShort],
  ['Usual views an hour, long', (d) => vphFmt(d.summary.medianVphLong), (d) => d.summary.medianVphLong],
  ['Usual views an hour, Shorts', (d) => vphFmt(d.summary.medianVphShort), (d) => d.summary.medianVphShort],
  ['Views an hour, last 30 days’ uploads', (d) => vphFmt(d.summary.recentVph), (d) => d.summary.recentVph],
  ['Views per subscriber', (d) => (d.summary.medianViewsLong && d.stats.subscribers ? (d.summary.medianViewsLong / d.stats.subscribers * 100).toFixed(1) + '%' : '—'), (d) => (d.summary.medianViewsLong && d.stats.subscribers ? d.summary.medianViewsLong / d.stats.subscribers : null)],
  ['Like rate', (d) => pct(d.summary.likeRate), (d) => d.summary.likeRate],
  ['Uploads, last 30 days', (d) => d.summary.last30.uploads, (d) => d.summary.last30.uploads],
  ['Estimated earnings, 30 days', (d) => (d.earnings.applies ? money(d.earnings.recent30.mid) : '$0'), (d) => (d.earnings.applies ? d.earnings.recent30.mid : 0)],
  ['Estimated earnings, all time', (d) => (d.earnings.applies && d.earnings.lifetime ? `${money(d.earnings.lifetime.low)}–${money(d.earnings.lifetime.high)}` : d.earnings.applies ? '—' : '$0'), (d) => (d.earnings.applies && d.earnings.lifetime ? d.earnings.lifetime.mid : 0)],
];

function bars(title, list, val, fmt) {
  const max = Math.max(1, ...list.map((d) => val(d) || 0));
  const top = Math.max(...list.map((d) => val(d) || 0));
  return `<div><h2>${esc(title)}</h2>${list.map((d) => `<div class="brow"><span>${esc(d.channel.name)}</span>
    <div class="track"><i class="${val(d) === top && top > 0 ? 'hot' : ''}" style="width:${((val(d) || 0) / max) * 100}%"></i></div><b>${fmt(val(d))}</b></div>`).join('')}</div>`;
}

$('compare-form').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  for (const i of [1, 2, 3, 4]) if ($('cmp-' + i).value.trim() && !(await resolveQuery($('cmp-' + i), 'channel'))) return;
  const links = [1, 2, 3, 4].map((i) => $('cmp-' + i).value.trim()).filter(Boolean);
  if (links.length < 2) { $('compare-out').innerHTML = '<div class="err">Add at least two channels to compare.</div>'; return; }
  busy($('compare-form'), $('compare-out'), `Checking ${links.length} channels…`, async () => {
    const res = await Promise.allSettled(links.map((l) => api('/api/channel', { url: l })));
    const ok = res.filter((r) => r.status === 'fulfilled').map((r) => r.value);
    const bad = res.map((r, i) => (r.status === 'rejected' ? `${links[i]}: ${r.reason.message}` : null)).filter(Boolean);
    if (!ok.length) throw new Error(bad.join(' '));
    const head = `<tr><th></th>${ok.map((d) => `<th>${safeUrl(d.channel.avatar) ? `<img src="${esc(d.channel.avatar)}" alt="" referrerpolicy="no-referrer">` : ''}<a href="${esc(d.channel.url)}" target="_blank" rel="noopener">${esc(d.channel.name)}</a></th>`).join('')}</tr>`;
    const body = ROWS.map(([name, show, val]) => {
      const vals = val ? ok.map(val) : [];
      const known = vals.filter((v) => v != null);
      const best = val && ok.length > 1 && new Set(known).size > 1 ? Math.max(...known) : null;
      return `<tr><td>${esc(name)}</td>${ok.map((d, i) => `<td class="${best != null && vals[i] === best && best > 0 ? 'best' : ''}">${show(d)}</td>`).join('')}</tr>`;
    }).join('');
    $('compare-out').innerHTML = `
      ${bad.length ? `<div class="err">Couldn’t load: ${esc(bad.join(' · '))}</div>` : ''}
      <div class="scroll"><table class="cmp"><thead>${head}</thead><tbody>${body}</tbody></table></div>
      <p class="muted">The highlighted box in each row is the leader. “Usual” means a channel’s middle result across its recent uploads. Earnings are estimates.</p>
      <div class="bars">
        ${bars('Usual views on a long video', ok, (d) => d.summary.medianViewsLong, compact)}
        ${bars('Estimated earnings, last 30 days', ok, (d) => (d.earnings.applies ? d.earnings.recent30.mid : 0), money)}
        ${bars('Subscribers', ok, (d) => (d.stats.hidden ? 0 : d.stats.subscribers), compact)}
        ${bars('Usual views an hour on a long video', ok, (d) => d.summary.medianVphLong, vphFmt)}
        ${bars('Uploads a week', ok, (d) => d.summary.uploadsPerWeek, (v) => v ?? '—')}
      </div>`;
  });
});
examples($('compare-form'), [['MrBeast vs MKBHD vs Veritasium', ['@MrBeast', '@mkbhd', '@veritasium']]], (v) => { v.forEach((x, i) => { $('cmp-' + (i + 1)).value = x; }); $('compare-form').requestSubmit(); });

// ---------- video ----------
let lastVideo = null;
$('video-form').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const link = await resolveQuery($('video-url'), 'video');
  if (!link) return;
  busy($('video-form'), $('video-out'), 'Asking YouTube…', async () => {
    const d = await api('/api/video', { url: link });
    lastVideo = { link, d };
    const v = d.video, s = d.stats, p = d.performance, c = d.channel, e = d.earnings;
    const kind = v.isShort ? 'Short' : 'long video';
    $('video-out').innerHTML = `
    <div class="vhead">
      <div class="thumbcol"><a href="${esc(v.url)}" target="_blank" rel="noopener">${thumbBox(v, 'Thumbnail')}</a>${thumbDownload(v)}</div>
      <div>
        <h2>${esc(v.title)}</h2>
        <p class="muted">${esc(c.name)} · ${d.monetization ? `<span class="pill ${d.monetization.verdict}">This video: ${VIDEO_LABEL[d.monetization.verdict]}</span> · <span class="ch-status">Channel: ${LABEL[c.verdict]}</span>` : `<span class="pill ${c.verdict}">Channel: ${LABEL[c.verdict]}</span>`} · ${ago(v.published)}${v.duration ? ' · ' + clock(v.duration) : ''}${v.isShort ? ' · Short' : ''}</p>
        ${p.multiple != null ? `<div class="big-x">${p.multiple}×</div><p>the views this channel usually gets on a ${kind} (${compact(p.channelMedian)}).${p.rank ? ` It’s their <b>#${p.rank} of ${p.of}</b> most-viewed recent ${kind}s.` : ''}</p>` : '<p class="muted">This channel hasn’t uploaded enough recently to compare.</p>'}
        ${p.note ? `<p class="note">${esc(p.note)}</p>` : ''}
      </div>
    </div>
    <div class="tiles">
      <div class="tile"><b>${compact(s.views)}</b><span>Views (${full(s.views)})</span></div>
      <div class="tile"><b>${vphFmt(s.vph)}</b><span>Views an hour since it went up${p.vphMultiple != null ? ` · <b>${p.vphMultiple}×</b> their usual ${vphFmt(p.channelVph)}` : ''}</span><span style="display:block;margin-top:4px">${p.vphMultiple != null ? `Compared with ${esc(p.vphBasis)}.` : 'Not compared: views slow down as videos get older, and they don’t have enough recent videos of the same age.'}</span></div>
      <div class="tile"><b>${s.liveVph != null ? vphFmt(s.liveVph) : '—'}</b><span>${s.liveVph != null ? `Views an hour right now (last ${s.liveMinutes} min)` : 'Views an hour right now: check this video again in 10 minutes or more to see it'}</span></div>
      <div class="tile"><b>${compact(s.viewsPerDay)}</b><span>Views a day, on average</span></div>
      ${s.likesHidden
        ? `<div class="tile"><b>~${compact(s.likesEstimate?.likes)}</b><span>Likes, estimated: the creator hides them. Based on ${esc(s.likesEstimate?.basis || 'a typical like rate')}.</span></div>`
        : `<div class="tile"><b>${compact(s.likes)}</b><span>Likes (${full(s.likes)}) · ${pct(s.likeRate)} of viewers</span></div>`}
      <div class="tile"><b>${compact(s.comments)}</b><span>Comments · ${pct(s.commentRate)}</span></div>
      <div class="tile"><b>${e.applies ? money(e.mid) : '$0'}</b><span>${e.applies ? `Likely earned so far (${money(e.low)} to ${money(e.high)})` : 'Earned from YouTube ads'}</span></div>
    </div>
    ${videoScoreShell()}
    ${videoAnalytics(d)}
    <div class="cols">
      <div><h2>Title, tags and description</h2>
        <ul class="ev">
          <li><span>Title length</span><em class="${v.titleLength > 70 ? 'warn' : ''}">${v.titleLength} characters${v.titleLength > 70 ? ' · cut off in search' : v.titleLength > 55 ? ' · may be cut off on phones' : ' · fits everywhere'}</em></li>
          <li><span>Tags</span><em>${v.tags.length}</em></li>
          <li><span>Hashtags in description</span><em>${v.description.hashtags.length}</em></li>
          <li><span>Chapters</span><em>${v.description.chapters ? 'yes' : 'no'}</em></li>
          <li><span>Links in description</span><em>${v.description.links}</em></li>
          <li><span>Description length</span><em>${full(v.description.length)} characters</em></li>
        </ul>
      </div>
      <div><h2>Copy from this video</h2>
        <div class="copyrow"><h3>Title</h3><button type="button" class="copy" data-copy="title">Copy title</button></div>
        <p class="copybox one">${esc(v.title)}</p>
        <div class="copyrow"><h3>Tags (${v.tags.length})</h3>${v.tags.length ? '<button type="button" class="copy" data-copy="tags">Copy tags</button>' : ''}</div>
        ${v.tags.length ? `<div class="chips">${v.tags.map((t) => `<span class="chip">${esc(t)}</span>`).join('')}</div>` : '<p class="muted">This video has no tags.</p>'}
        <div class="copyrow"><h3>Hashtags (${v.description.hashtags.length})</h3>${v.description.hashtags.length ? '<button type="button" class="copy" data-copy="hashtags">Copy hashtags</button>' : ''}</div>
        ${v.description.hashtags.length ? `<div class="chips">${v.description.hashtags.map((t) => `<span class="chip">${esc(t)}</span>`).join('')}</div>` : '<p class="muted">No hashtags in the description.</p>'}
        <div class="copyrow"><h3>Description</h3>${v.description.text ? '<button type="button" class="copy" data-copy="description">Copy description</button>' : ''}</div>
        ${v.description.text ? `<pre class="copybox">${esc(v.description.text)}</pre>` : '<p class="muted">This video has no description.</p>'}
        <div class="acts"><button type="button" data-copy="all">Copy all of it</button></div>
      </div>
    </div>
    <div class="card"><h2>Ads on this video</h2>
      <p class="adline"><b>${esc(adText(d.ads))}</b></p>
      ${d.ads?.licensed ? '<p class="muted">This video is managed by a YouTube content partner, which is a strong sign it earns money.</p>' : ''}
      <p class="muted">${d.ads?.ads ? 'Ads can still differ from viewer to viewer and by country.' : d.ads ? 'YouTube didn’t schedule ads for us. Some viewers or countries may still see some.' : 'YouTube was busy, so try again in a few minutes.'} Ads alone don’t prove the channel is paid: YouTube can show ads on channels it doesn’t pay.</p></div>
    <p class="note">Thumbnail and title tests, and how many people click, are only visible to the channel’s owner, so no outside tool can show them. To see how a thumbnail looks next to yours, use the Thumbnail lab.</p>
    <div class="acts">
      <button type="button" data-act="outliers">Find outliers like this video</button>
      <button type="button" data-act="lab">Put this video next to my thumbnails</button>
      <button type="button" data-act="channel">Check this channel</button>
      <button type="button" data-ch-outliers="${esc(c.url)}">See this channel’s outliers</button>
    </div>`;
    fillVideoScore(d);
  });
});
$('video-out').addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]');
  if (!b || !lastVideo) return;
  if (b.dataset.act === 'outliers') { setMode('video'); $('o-video').value = lastVideo.link; go('outliers'); $('o-form').requestSubmit(); }
  if (b.dataset.act === 'lab') { lab.rivals = [{ title: lastVideo.d.video.title, thumb: lastVideo.d.video.thumb, channel: lastVideo.d.channel.name, views: lastVideo.d.stats.views, published: lastVideo.d.video.published, duration: lastVideo.d.video.duration }, ...lab.rivals]; go('thumbnails'); drawPreviews(); }
  if (b.dataset.act === 'channel') { $('check-url').value = lastVideo.link; go('check'); $('check-form').requestSubmit(); }
});
// Copy buttons on the Video tab: title, tags (comma separated, as YouTube Studio takes them), hashtags, description or all.
$('video-out').addEventListener('click', (e) => {
  const b = e.target.closest('[data-copy]');
  if (!b || !lastVideo) return;
  const v = lastVideo.d.video;
  const parts = {
    title: v.title,
    tags: v.tags.join(', '),
    hashtags: v.description.hashtags.join(' '),
    description: v.description.text,
  };
  parts.all = [`Title:\n${parts.title}`, parts.tags && `Tags:\n${parts.tags}`, parts.hashtags && `Hashtags:\n${parts.hashtags}`, parts.description && `Description:\n${parts.description}`].filter(Boolean).join('\n\n');
  copyText(parts[b.dataset.copy] || '', b);
});
examples($('video-form'), [['Rick Astley', 'https://youtu.be/dQw4w9WgXcQ']], (v) => { $('video-url').value = v; $('video-form').requestSubmit(); });

// ---------- outliers ----------
// Outlier size tiers: the badge colour grows with the hit.
const TIERS = [['low', 0, 'Normal: under 2×'], ['t2', 2, 'Good: 2× to 5×'], ['t5', 5, 'Big: 5× to 10×'], ['t10', 10, 'Huge: 10× to 50×'], ['t50', 50, 'Massive: 50× to 100×'], ['t100', 100, 'Viral: 100× or more']];
const tierOf = (x) => [...TIERS].reverse().find((t) => x >= t[1])[0];
const tierKey = () => `<div class="tier-key" aria-label="What the colours mean">${TIERS.slice(1).map(([c, , n]) => `<span><i class="score ${c}"></i>${esc(n)}</span>`).join('')}</div>`;
let oMode = 'trending';
let oResults = new Map();
function setMode(m) {
  oMode = m;
  document.querySelectorAll('#o-modes button').forEach((b) => b.classList.toggle('on', b.dataset.mode === m));
  $('o-ask').hidden = m === 'trending';
  $('o-q').hidden = false;
  $('o-video').hidden = m !== 'video';
  $('o-region-wrap').hidden = false;
  $('o-q').placeholder = m === 'video' ? 'Search words (optional: filled from the video’s title)' : 'A topic, or a channel link or @handle';
  $('o-period').disabled = m === 'trending';
  $('o-cat-wrap').hidden = m !== 'trending';
  if (m === 'trending') $('o-q').value = '';
}
$('o-modes').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setMode(b.dataset.mode); });
$('o-form').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  // The topic box also takes a channel (link or @handle: that channel's outliers) or a video link (Like a video).
  if (oMode === 'topic') {
    const q = $('o-q').value.trim();
    const isLink = /^(https?:\/\/)?((www|m|music)\.)?(youtube\.com|youtu\.be)\//i.test(q) || /^@[\w.\-·]{2,}$/u.test(q) || /^UC[\w-]{22}$/.test(q);
    if (isLink && isVideoLink(q)) { setMode('video'); $('o-video').value = q; $('o-q').value = ''; }
    else if (isLink) return channelOutliers(q);
  }
  if (oMode === 'video' && $('o-video').value.trim() && !(await resolveQuery($('o-video'), 'video'))) return;
  const params = { mode: oMode, period: $('o-period').value, format: $('o-format').value, region: $('o-region').value, min: $('o-min').value };
  if (oMode !== 'trending') params.q = $('o-q').value.trim();
  if (oMode === 'trending' && $('o-cat').value) params.category = $('o-cat').value;
  if (oMode === 'video') {
    params.video = $('o-video').value.trim();
    if (!params.video) return $('o-video').focus();
  }
  if (oMode === 'topic' && !params.q) return $('o-q').focus();
  busy($('o-form'), $('o-out'), 'Looking for videos that beat their channel’s usual views…', async () => {
    const d = await api('/api/outliers', params);
    if (oMode === 'video' && !$('o-q').value) $('o-q').value = d.query;
    const head = d.mode === 'trending' ? (d.region === 'WW' ? 'Trending worldwide' : `Trending in ${esc(countryName(d.region))}`) : `Results for “${esc(d.query)}”${d.seed ? ` (from “${esc(d.seed.title)}”)` : ''}`;
    renderOutliers(d, head);
  });
});

function renderOutliers(d, head, intro = '') {
    oResults = new Map(d.results.map((r) => [r.id, r]));
    const card = (r) => `
      <div class="oc">
        <a class="pic" href="https://www.youtube.com/watch?v=${esc(r.id)}" target="_blank" rel="noopener">
          ${img(r.thumb)}
          ${r.score != null ? `<span class="score ${tierOf(r.score)}" title="${esc(TIERS.find((t) => t[0] === tierOf(r.score))[2])}">${r.score}×</span>` : ''}
          ${r.duration ? `<span class="tbadge">${clock(r.duration)}</span>` : ''}
        </a>
        <a class="t" href="https://www.youtube.com/watch?v=${esc(r.id)}" target="_blank" rel="noopener">${esc(r.title)}</a>
        <div class="muted">${esc(r.channel.name)} · ${r.channel.subscribers != null ? compact(r.channel.subscribers) + ' subs' : 'subs hidden'}</div>
        <div class="muted">${compact(r.views)} views · ${r.likes != null ? compact(r.likes) + ' likes' : 'likes hidden'} · ${ago(r.published)}</div>
        ${r.countries > 1 ? `<div class="muted">${r.countries >= 12 ? 'Trending in all 12 big countries checked' : `Trending in ${r.countries} of 12 big countries checked`}</div>` : ''}
        <div class="muted">${vphFmt(r.vph)} views an hour · ${r.usualLabel ? esc(r.usualLabel) : `channel average ${compact(r.channel.avgViews)} a video`}</div>
        <button type="button" class="copy oa-btn" data-analyze="${esc(r.id)}">${AN_ICON}Analyze this outlier</button>
      </div>`;
    // Long videos and Shorts are kept apart: they're judged differently, so mixing them misleads.
    const groups = [['long', 'Long videos', d.results.filter((r) => !r.isShort)], ['short', 'Shorts', d.results.filter((r) => r.isShort)]].filter((g) => g[2].length);
    const section = ([key, name, list]) => {
      const words = titleWords(list.filter((r) => (r.score || 0) >= 2), d.query);
      return `<div class="o-group" data-group="${key}">
        ${words.length ? `<div class="card"><h3>Words that keep showing up in these ${name.toLowerCase()}’ titles</h3><div class="chips">${words.map(([w, n]) => `<button type="button" class="chip" data-word="${esc(w)}">${esc(w)}<small>${n}</small></button>`).join('')}</div><p class="muted">Click a word to search outliers for it.</p></div>` : ''}
        <p class="muted">${list.length} ${list.length === 1 ? name.toLowerCase().replace(/s$/, '') : name.toLowerCase()}, biggest hits first. The number on each thumbnail is how many times more views it got than ${d.channel ? 'the channel’s nearby uploads usually get' : 'that channel’s average video'}.</p>
        ${tierKey()}
        <div class="ogrid">${list.map(card).join('')}</div></div>`;
    };
    const first = groups[0]?.[0];
    $('o-out').innerHTML = `<h2 style="margin-top:28px">${head}</h2>${intro}
      ${groups.length > 1 ? `<div class="seg kit-tabs" role="group" aria-label="Long videos or Shorts" id="o-split">${groups.map(([key, name, list]) => `<button type="button" data-split="${key}" class="${key === first ? 'on' : ''}">${name} <small>${list.length}</small></button>`).join('')}</div>` : ''}
      ${groups.length ? groups.map((g) => section(g).replace('class="o-group"', `class="o-group"${g[0] === first ? '' : ' hidden'}`)).join('') : '<p class="note">Nothing matched. Try a longer period, a lower minimum score, or broader words.</p>'}`;
}

// ---------- one channel's outliers ----------
// Each upload is compared with the same channel's nearby uploads of the same kind (up to 15 before and after),
// so an old hit isn't judged against today's bigger audience, and Shorts are only compared with Shorts.
async function channelOutliers(link) {
  if (!link) return;
  busy($('o-form'), $('o-out'), 'Reading this channel’s uploads…', async () => {
    const d = await api('/api/uploads', { url: link });
    const days = { '7d': 7, '10d': 10, '20d': 20, '30d': 30, '90d': 90, '1y': 365 }[$('o-period').value] || null;
    const fmt = $('o-format').value, min = Number($('o-min').value) || 0;
    const vids = [...d.videos].sort((a, b) => Date.parse(a.published) - Date.parse(b.published)); // oldest → newest
    const scored = vids.map((v, i) => {
      const near = [];
      for (let k = i - 1; k >= 0 && near.length < 15; k--) if (vids[k].isShort === v.isShort && vids[k].ageDays >= 3) near.push(vids[k].views);
      let after = 0; for (let k = i + 1; k < vids.length && after < 15; k++) if (vids[k].isShort === v.isShort && vids[k].ageDays >= 3) { near.push(vids[k].views); after++; }
      const base = near.length >= 3 ? median(near) : null;
      return { ...v, base, score: base ? Math.round((v.views / base) * 10) / 10 : null };
    });
    const pick = (days) => scored.filter((v) => (!days || v.ageDays <= days) && (fmt === 'any' || (fmt === 'short' ? v.isShort : !v.isShort)) && (min ? v.score != null && v.score >= min : true))
      .sort((a, b) => (b.score ?? -1) - (a.score ?? -1))
      .map((v) => ({ ...v, channel: { id: d.channel.id, name: d.channel.name, subscribers: d.channel.subscribers, avgViews: v.base }, usualLabel: v.base ? `their usual around then: ${compact(v.base)}` : 'too few nearby uploads to compare' }));
    // a quiet channel may have nothing in the chosen period: widen it rather than show an empty page
    const LABEL = { 7: 'the last 7 days', 10: 'the last 10 days', 20: 'the last 20 days', 30: 'the last 30 days', 90: 'the last 90 days', 365: 'the last year' };
    let used = days, results = pick(days);
    for (const wider of [90, 365, null]) { if (results.length || !used) break; if (wider === null || wider > used) { used = wider; results = pick(wider); } }
    const label = (used ? LABEL[used] : 'all time') + (used !== days ? ` (nothing in ${LABEL[days]}, so the period was widened)` : '');
    const intro = `<p class="muted">${esc(d.channel.name)}’s uploads from ${label}, each compared with their nearby uploads of the same kind${d.complete ? '' : ` · searched the newest ${d.videos.length} of ${full(d.total)} uploads`}. <button type="button" class="copy o-chk" data-o-check="${esc(d.channel.url)}">Check this channel</button></p>`;
    renderOutliers({ ...d, query: '', results }, `Outliers on ${esc(d.channel.name)}`, intro);
  });
}
// "See this channel's outliers" from anywhere a channel is shown.
function openChannelOutliers(url) { if (!url) return; setMode('topic'); $('o-q').value = url; go('outliers'); $('o-form').requestSubmit(); scrollTo(0, 0); }
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-ch-outliers]'); if (b) { openChannelOutliers(b.dataset.chOutliers); return; }
  const c = e.target.closest('[data-o-check]'); if (c) { $('check-url').value = c.dataset.oCheck; go('check'); $('check-form').requestSubmit(); }
});

// ---------- analyze one outlier: why did it beat its channel's usual? ----------
const AN_ICON = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/></svg>';
const oaSheet = (() => {
  const el = document.createElement('div');
  el.className = 'picker oa'; el.hidden = true;
  el.innerHTML = '<div class="pk-back" data-oa-close></div><div class="pk-sheet card oa-sheet" role="dialog" aria-modal="true" aria-labelledby="oa-title"><div class="an-head"><h2 id="oa-title">Why this video took off</h2><button type="button" class="pk-x" data-oa-close aria-label="Close">✕</button></div><div class="oa-body" aria-live="polite"></div></div>';
  document.body.append(el);
  return el;
})();
let oaReturn = null;
function closeOa() { oaSheet.hidden = true; document.documentElement.classList.remove('pk-open'); oaReturn?.focus(); }
oaSheet.addEventListener('click', (e) => {
  if (e.target.closest('[data-oa-close]')) return closeOa();
  const b = e.target.closest('[data-oa-act]'); if (!b) return;
  const link = b.dataset.link;
  if (b.dataset.oaAct === 'full') { closeOa(); $('video-url').value = link; go('video'); $('video-form').requestSubmit(); }
  if (b.dataset.oaAct === 'like') { closeOa(); setMode('video'); $('o-video').value = link; $('o-q').value = ''; $('o-form').requestSubmit(); scrollTo({ top: 0, behavior: 'smooth' }); }
  if (b.dataset.oaAct === 'tags') copyText(b.dataset.tags, b);
});
addEventListener('keydown', (e) => { if (e.key === 'Escape' && !oaSheet.hidden) closeOa(); });

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const share = (x) => Math.round(x * 100) + '%';
const titleTraits = (t) => ({
  number: /\d/.test(t),
  question: /\?/.test(t),
  caps: t.split(/\s+/).some((w) => w.length > 2 && w === w.toUpperCase() && /[A-Z]/.test(w)),
  brackets: /[([【]/.test(t),
  emoji: /\p{Extended_Pictographic}/u.test(t),
});
const TRAIT_NAME = { number: 'a number', question: 'a question', caps: 'a word in CAPITALS', brackets: 'brackets, like (this) or [this]', emoji: 'an emoji' };

async function analyzeOutlier(id, btn) {
  const r = oResults.get(id); if (!r) return;
  oaReturn = btn;
  const body = oaSheet.querySelector('.oa-body');
  const link = 'https://www.youtube.com/watch?v=' + id;
  body.innerHTML = `<div class="oa-top">${thumbBox(r)}<div><b>${esc(r.title)}</b><small class="muted">${esc(r.channel.name)} · ${compact(r.views)} views · ${ago(r.published)}</small></div></div><p class="muted"><span class="spin"></span> Comparing it with the channel’s other recent uploads…</p>`;
  oaSheet.hidden = false; document.documentElement.classList.add('pk-open'); oaSheet.querySelector('.pk-x').focus();
  let d;
  try { d = await api('/api/video', { url: link }); } catch (err) { body.insertAdjacentHTML('beforeend', `<p class="err">${esc(err.message)}</p>`); body.querySelector('.spin')?.parentElement.remove(); return; }
  if (oaSheet.hidden) return;
  const v = d.video, s = d.stats, p = d.performance;
  const kind = v.isShort ? 'Shorts' : 'long videos';
  const peers = (d.peers || []).filter((x) => x.isShort === v.isShort && x.ageDays >= 3);
  const med = (f) => median(peers.map(f).filter((x) => x != null));
  // --- how big a hit
  const likeRate = s.likes != null && s.views ? s.likes / s.views : null;
  const usualLike = med((x) => (x.views && x.likes != null ? x.likes / x.views : null));
  const tiles = [
    p.multiple != null ? [`${p.multiple}×`, `the views of their usual recent ${kind.replace(/s$/, '')} (${compact(p.channelMedian)})`] : null,
    r.score != null ? [`${r.score}×`, 'their all-time average views a video'] : null,
    p.rank ? [`#${p.rank} of ${p.of}`, `among their recent ${kind}`] : null,
    p.vphMultiple != null ? [`${p.vphMultiple}×`, 'their usual views an hour, at the same age'] : [vphFmt(s.vph), 'views an hour since it went up'],
    likeRate != null ? [share(likeRate), usualLike ? `likes per view (they usually get ${share(usualLike)})` : 'likes per view'] : null,
  ].filter(Boolean);
  // --- what it did differently (compared with the same channel's other uploads of the same kind)
  const rows = [];
  const diff = (mine, usual, lo = 0.75, hi = 1.33) => (mine == null || !usual ? '' : mine / usual >= hi ? 'more' : mine / usual <= lo ? 'less' : '');
  const tl = [...v.title].length, tlU = med((x) => (x.title ? [...x.title].length : null));
  rows.push({ name: 'Title length', mine: `${tl} characters`, usual: tlU ? `${Math.round(tlU)} characters` : '—', flag: diff(tl, tlU), say: (f) => `Its title is ${f === 'more' ? 'longer' : 'shorter'} than they usually write (${tl} vs about ${Math.round(tlU)} characters).` });
  const mineT = titleTraits(v.title);
  for (const k of Object.keys(TRAIT_NAME)) {
    const sh = peers.length ? peers.filter((x) => x.title && titleTraits(x.title)[k]).length / peers.length : null;
    if (sh == null) continue;
    const unusual = mineT[k] ? sh < 0.35 : sh > 0.65;
    if (!mineT[k] && !unusual && sh < 0.2) continue; // nothing to say
    rows.push({ name: `Title has ${TRAIT_NAME[k].replace(/, like.*/, '')}`, mine: mineT[k] ? 'Yes' : 'No', usual: `${share(sh)} of their titles`, flag: unusual ? (mineT[k] ? 'yes' : 'no') : '', say: () => mineT[k] ? `The title uses ${TRAIT_NAME[k]}, which they rarely do (${share(sh)} of their titles).` : `Unlike most of their titles (${share(sh)}), this one doesn’t use ${TRAIT_NAME[k]}.` });
  }
  if (!v.isShort && v.duration) {
    const dU = med((x) => x.duration);
    rows.push({ name: 'Video length', mine: clock(v.duration), usual: dU ? clock(Math.round(dU)) : '—', flag: diff(v.duration, dU), say: (f) => `It’s ${f === 'more' ? 'longer' : 'shorter'} than their usual video (${clock(v.duration)} vs about ${clock(Math.round(dU))}).` });
  }
  const tagU = med((x) => x.tags);
  rows.push({ name: 'Tags', mine: String(v.tags.length), usual: tagU != null ? String(Math.round(tagU)) : '—', flag: tagU != null && Math.abs(v.tags.length - tagU) >= 5 ? (v.tags.length > tagU ? 'more' : 'less') : '', say: (f) => `It has ${f === 'more' ? 'more' : 'fewer'} tags than usual (${v.tags.length} vs about ${Math.round(tagU)}). Tags matter little, so this is rarely the reason.` });
  const pub = new Date(v.published), counts = new Array(7).fill(0);
  peers.forEach((x) => x.published && counts[new Date(x.published).getDay()]++);
  const topDay = counts.indexOf(Math.max(...counts));
  const dayShare = peers.length ? counts[pub.getDay()] / peers.length : null;
  rows.push({ name: 'Upload day (your time)', mine: `${DAYS[pub.getDay()]}, ${pub.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`, usual: peers.length ? `Most often ${DAYS[topDay]}` : '—', flag: dayShare != null && dayShare < 0.15 && peers.length >= 6 ? 'yes' : '', say: () => `It went up on a ${DAYS[pub.getDay()]}, a day they rarely post on. Worth testing, but timing is usually a small factor.` });
  // --- render (thumbnail rows are filled in once the images are measured)
  const flagTxt = { more: 'Higher', less: 'Lower', yes: 'Different', no: 'Different' };
  const words = titleWords([...oResults.values()].filter((x) => x.id !== id && (x.score || 0) >= 2 && x.isShort === v.isShort), '').map(([w]) => w);
  const shared = [...new Set(v.title.toLowerCase().match(/[\p{L}\p{N}$']+/gu) || [])].filter((w) => words.includes(w));
  // The comparison part is redrawn once the thumbnails are measured; the rest stays put.
  const diffHtml = (thumbRows = null) => {
    const all = thumbRows ? rows.concat(thumbRows) : rows;
    const flagged = all.filter((x) => x.flag);
    const sharedTxt = shared.length ? `Its title shares words with other outliers in your search: ${shared.map((w) => `<b>${esc(w)}</b>`).join(', ')}. That topic is working right now.` : '';
    return `${flagged.length ? `<ul class="oa-take">${flagged.map((x) => `<li>${esc(x.say(x.flag))}</li>`).join('')}${sharedTxt ? `<li>${sharedTxt}</li>` : ''}</ul>`
        : `<p class="note">On paper it looks like their other ${kind}, so the topic itself (or YouTube picking it up) is the most likely reason it took off.${sharedTxt ? ' ' + sharedTxt : ''}</p>`}
      <div class="scroll"><table class="oa-table"><thead><tr><th>What</th><th>This video</th><th>Their usual</th><th><span class="sr-only">Difference</span></th></tr></thead><tbody>
        ${all.map((x) => `<tr class="${x.flag ? 'hit' : ''}"><td>${esc(x.name)}</td><td>${esc(x.mine)}</td><td>${esc(x.usual)}</td><td>${x.flag ? `<span class="oa-flag">${flagTxt[x.flag]}</span>` : '<span class="muted">Similar</span>'}</td></tr>`).join('')}
        ${thumbRows ? '' : '<tr><td>Thumbnail</td><td colspan="3" class="muted"><span class="spin"></span> Measuring…</td></tr>'}
      </tbody></table></div>`;
  };
  body.innerHTML = `
    <div class="oa-top">${thumbBox(v)}<div><b>${esc(v.title)}</b><small class="muted">${esc(d.channel.name)} · ${compact(s.views)} views · ${ago(v.published)}${v.duration ? ' · ' + clock(v.duration) : ''}${v.isShort ? ' · Short' : ''}</small></div></div>
    ${p.note ? `<p class="note">${esc(p.note)}</p>` : ''}
    <h3>How big a hit it is</h3>
    <div class="tiles">${tiles.map(([b, t]) => `<div class="tile"><b>${esc(b)}</b><span>${esc(t)}</span></div>`).join('')}</div>
    <h3>What it did differently</h3>
    <p class="muted">Compared with the channel’s own ${peers.length} other recent ${kind}${peers.length < 5 ? ' (only a few, so treat this lightly)' : ''}.</p>
    <div class="oa-diff">${diffHtml()}</div>
    ${videoScoreShell('oa-score')}
    ${v.tags.length ? `<div class="copyrow"><h3>Its tags (${v.tags.length})</h3><button type="button" class="copy" data-oa-act="tags" data-tags="${esc(v.tags.join(', '))}">Copy tags</button></div><div class="chips">${v.tags.slice(0, 30).map((t) => `<span class="chip">${esc(t)}</span>`).join('')}</div>` : '<p class="muted">This video has no tags.</p>'}
    <div class="acts oa-acts">
      <button type="button" data-oa-act="full" data-link="${esc(link)}">Full breakdown</button>
      <button type="button" class="ghost" data-oa-act="like" data-link="${esc(link)}">Find outliers like this</button>
      <a class="copy" href="${esc(link)}" target="_blank" rel="noopener">Watch on YouTube</a>
    </div>
    <p class="muted">An estimate from public numbers. It shows what was different about this video, not proof of why it worked.</p>`;
  fillVideoScore(d, $('oa-score')).catch(() => {});
  // thumbnail: brightness, contrast, colour and detail versus their other thumbnails (each 0–100)
  let thumbRows = [];
  try {
    const src = (u) => '/api/img?u=' + encodeURIComponent(u);
    if (!v.thumb) throw new Error();
    const [mine, ...theirs] = await Promise.all([imgStats(src(v.thumb)), ...peers.filter((x) => x.thumb).slice(0, 15).map((x) => imgStats(src(x.thumb)).catch(() => null))]);
    const ok = theirs.filter(Boolean);
    if (ok.length) {
      const m = (k) => median(ok.map((x) => x[k]));
      thumbRows = [
        ['Thumbnail brightness', 'bright', 'brighter', 'darker'],
        ['Thumbnail contrast', 'contrast', 'punchier (more contrast)', 'flatter (less contrast)'],
        ['Thumbnail colour', 'colorful', 'more colourful', 'less colourful'],
        ['Thumbnail detail', 'clutter', 'busier', 'simpler'],
      ].map(([name, k, up, down]) => {
        const a = mine[k], u = m(k), f = diff(a, u, 0.8, 1.25);
        const sc = (x) => String(Math.round(k === 'colorful' ? Math.min(100, x / 1.5) : Math.min(100, x * (k === 'contrast' ? 300 : k === 'clutter' ? 400 : 100))));
        return { name, mine: sc(a), usual: sc(u), flag: f, say: (fl) => `Its thumbnail is ${fl === 'more' ? up : down} than their usual ones.` };
      });
    }
  } catch {}
  const box = body.querySelector('.oa-diff');
  if (box && !oaSheet.hidden) box.innerHTML = diffHtml(thumbRows);
}

const STOP = new Set('a an the and or of to in on for with my your i you we it is are was this that how why what when who at by from vs be can do does not no so if just me our his her its they them their has have had will get got all one new more most best top video videos shorts part ep official full'.split(' '));
function titleWords(list, query) {
  const skip = new Set(String(query || '').toLowerCase().split(/\s+/));
  const count = new Map();
  for (const r of list) {
    // keep $200 and 2026 together, and don’t split don’t into “don”
    const seen = new Set(r.title.toLowerCase().replace(/#\S+/g, ' ').replace(/(\d),(\d)/g, '$1$2').replace(/’/g, "'").match(/[\p{L}\p{N}$']+/gu) || []);
    for (const w of seen) if (w.length > 2 && !STOP.has(w) && !skip.has(w) && !/^\d{1,3}$/.test(w) && !/'/.test(w)) count.set(w, (count.get(w) || 0) + 1);
  }
  return [...count].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).slice(0, 16);
}
$('o-out').addEventListener('click', (e) => {
  const sp = e.target.closest('[data-split]');
  if (sp) {
    document.querySelectorAll('#o-split [data-split]').forEach((x) => x.classList.toggle('on', x === sp));
    document.querySelectorAll('#o-out .o-group').forEach((g) => { g.hidden = g.dataset.group !== sp.dataset.split; });
    return;
  }
  const an = e.target.closest('[data-analyze]');
  if (an) return analyzeOutlier(an.dataset.analyze, an);
  const b = e.target.closest('[data-word]');
  if (!b) return;
  setMode('topic'); $('o-q').value = b.dataset.word; $('o-form').requestSubmit();
});

// ---------- title score (shared by Compare titles and the Thumbnail lab) ----------
const POWER = ['best','worst','secret','secrets','never','always','why','how','mistake','mistakes','stop','finally','surprising','shocking','easy','fast','ultimate','honest','truth','actually','vs','tried','tested','free','cheap','new','only','every','nobody','everyone','biggest','smallest','perfect','real','proven','simple','instantly','hack','hacks','fix','wrong','right','before','after'];
function titleScore(title, kwd = '') {
  const t = title.trim(), tl = t.toLowerCase(), k = kwd.trim().toLowerCase(), len = [...t].length;
  const words = t.split(/\s+/).filter(Boolean);
  const caps = words.filter((w) => w.length > 2 && w === w.toUpperCase() && /[A-Z]/.test(w)).length;
  const parts = [
    { name: 'Length', w: 20, s: len >= 30 && len <= 60 ? 100 : (len >= 20 && len < 30) || (len > 60 && len <= 70) ? 60 : 20, tip: len > 70 ? 'Shorten it: over 70 characters gets cut off.' : len < 30 ? 'A bit short: 30 to 60 characters works best.' : 'Trim to 60 characters or fewer.' },
    k ? { name: 'Keyword near the start', w: 20, s: tl.indexOf(k) > -1 && tl.indexOf(k) < 40 ? 100 : tl.includes(k) ? 60 : 0, tip: tl.includes(k) ? 'Move the keyword nearer the start.' : 'Use your keyword, ideally in the first few words.' } : null,
    { name: 'Fits on a phone', w: 10, s: len <= 55 ? 100 : 55, tip: 'Phones show about 55 characters; put the hook first.' },
    { name: 'Has a number', w: 10, s: /\d/.test(t) ? 100 : 40, tip: 'Numbers (“9 cameras”, “$200”) tend to draw clicks.' },
    { name: 'Strong words', w: 15, s: words.some((w) => POWER.includes(w.toLowerCase().replace(/[^a-z]/g, ''))) ? 100 : 40, tip: 'Add a strong word: best, tested, mistake, why, finally…' },
    { name: 'Sparks curiosity', w: 10, s: /\?|\(|\[|\bvs\b/i.test(t) ? 100 : 50, tip: 'A question, a (bracket) or a “vs” makes people curious.' },
    { name: 'Not shouting', w: 10, s: caps <= 1 && !/[!?]{2,}/.test(t) ? 100 : 30, tip: 'Keep capitals to one word and drop “!!!”.' },
    { name: 'Word count', w: 5, s: words.length >= 4 && words.length <= 12 ? 100 : 50, tip: '4 to 12 words reads best.' },
  ].filter(Boolean);
  const total = Math.round(parts.reduce((a, p) => a + p.s * p.w, 0) / parts.reduce((a, p) => a + p.w, 0));
  return { total: t ? total : 0, parts };
}

// ---------- suggested title edits ----------
// Concrete rewrites that only rearrange or trim what's already there (no made-up claims), each re-scored;
// only the ones that actually score higher are offered.
const titleCase = (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
function titleEdits(title, kwd = '', combine = false) {
  const t = title.trim(); if (!t) return [];
  const k = kwd.trim(), kl = k.toLowerCase(), base = titleScore(t, k).total, out = new Map();
  const add = (why, x) => { x = x.replace(/\s{2,}/g, ' ').replace(/\s+([,:!?)])/g, '$1').trim(); if (x && x !== t && !out.has(x)) out.set(x, why); };
  // 1. keyword to the front
  if (kl) {
    const at = t.toLowerCase().indexOf(kl);
    const K = at > -1 ? t.slice(at, at + k.length) : k.replace(/\S+/g, titleCase);
    const rest = at > -1 ? (t.slice(0, at) + t.slice(at + k.length)).replace(/^[\s,:|–-]+|[\s,:|–-]+$/g, '') : t;
    if (at === -1 || at >= 20) add(at === -1 ? 'Adds your keyword at the start' : 'Moves your keyword to the start', `${K.charAt(0).toUpperCase() + K.slice(1)}: ${rest.charAt(0).toUpperCase() + rest.slice(1)}`);
  }
  // 2. too long: drop a trailing part after a separator, else cut at a word near 60 characters
  if ([...t].length > 60) {
    const parts = t.split(/\s[|–-]\s|\s\/\/\s/);
    if (parts.length > 1 && parts[0].length >= 20) add('Drops the last part so it fits on a phone', parts[0]);
    const noBr = t.replace(/\s*[([][^)\]]*[)\]]\s*$/, '');
    if (noBr !== t && noBr.length >= 20) add('Drops the bracket at the end so it fits', noBr);
    // cut at a word before 58 characters, never ending on a small word ("my", "and", "to"…)
    let cut = t.slice(0, 58); cut = cut.slice(0, cut.lastIndexOf(' '));
    while (/\s(a|an|the|and|or|of|to|in|on|for|with|my|your|i|is|at|by|from|so|you|it|this|that)$/i.test(cut) || /[\s,:;|–-]$/.test(cut)) cut = cut.replace(/(\s\S+|[\s,:;|–-])$/, '');
    if (cut.length >= 20) add('Shortens it to fit on a phone', cut);
  }
  // 3. shouting: one capital word at most, and no !!! / ???
  const words = t.split(/\s+/), caps = words.filter((w) => w.length > 2 && w === w.toUpperCase() && /[A-Z]/.test(w));
  if (caps.length > 1 || /[!?]{2,}/.test(t)) {
    const allCaps = (w) => w.length > 1 && w === w.toUpperCase() && /[A-Z]/.test(w);
    add('Calms the capitals and punctuation', words.map((w) => (allCaps(w) ? titleCase(w) : w)).join(' ').replace(/([!?])[!?]+/g, '$1'));
  }
  let list = [...out].map(([x, why]) => ({ title: x, why, score: titleScore(x, k).total })).filter((e) => e.score > base);
  // Also offer every helpful fix applied together, when more than one helps.
  if (!combine && list.length) {
    let cur = t, steps = 0;
    for (let i = 0; i < 3; i++) { const nx = titleEdits(cur, k, true).sort((a, b) => b.score - a.score)[0]; if (!nx) break; cur = nx.title; steps++; }
    if (steps > 1 && !list.some((e) => e.title === cur)) list.push({ title: cur, why: 'All the fixes together', score: titleScore(cur, k).total });
  }
  return list.sort((a, b) => b.score - a.score).slice(0, 3).map((e) => ({ ...e, gain: e.score - base }));
}
// The edit list shown under a title; data-use-title + data-target say which field "Use this" fills.
function editsHtml(title, kwd, target) {
  const ed = titleEdits(title, kwd);
  const ideas = titleScore(title, kwd).parts.filter((p) => p.s < 80 && ['Has a number', 'Strong words', 'Sparks curiosity'].includes(p.name)).map((p) => p.tip);
  if (!ed.length && !ideas.length) return '';
  return `<div class="edits">${ed.length ? `<b>Suggested edits</b>${ed.map((e) => `<div class="edit"><div><span>${esc(e.title)}</span><small>${esc(e.why)} · <b>+${e.gain}</b></small></div><button type="button" class="copy" data-use-title="${esc(e.title)}" data-target="${esc(target)}">Use this</button></div>`).join('')}` : ''}
    ${ideas.length ? `<b>Ideas to try</b><ul>${ideas.slice(0, 2).map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}</div>`;
}
// "Use this": put the edit into the field it came from and re-score.
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-use-title]'); if (!b) return;
  const f = document.querySelector(b.dataset.target); if (!f) return;
  f.value = b.dataset.useTitle; f.dispatchEvent(new Event('input', { bubbles: true }));
});

// ---------- thumbnail score (read from the image itself) ----------
// Image traits that matter at YouTube sizes: brightness, contrast, colour, clutter, standing out
// from the videos around it, and resemblance to the best-performing thumbnails nearby.
function loadImg(src) { return new Promise((res, rej) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => res(i); i.onerror = rej; i.src = src; }); }
const imgStatsCache = new Map();
async function imgStats(src) {
  if (imgStatsCache.has(src)) return imgStatsCache.get(src);
  const p = (async () => {
    const im = await loadImg(src);
    const W = 160, H = 90, c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d', { willReadFrequently: true });
    // cover-crop to 16:9 like YouTube
    const r = Math.max(W / im.naturalWidth, H / im.naturalHeight), w = im.naturalWidth * r, h = im.naturalHeight * r;
    g.drawImage(im, (W - w) / 2, (H - h) / 2, w, h);
    const d = g.getImageData(0, 0, W, H).data, n = W * H, L = new Float32Array(n);
    let sl = 0, sr = 0, sg = 0, sb = 0, srg = 0, syb = 0, srg2 = 0, syb2 = 0;
    for (let i = 0; i < n; i++) {
      const R = d[i * 4], G = d[i * 4 + 1], B = d[i * 4 + 2];
      const l = (0.2126 * R + 0.7152 * G + 0.0722 * B) / 255; L[i] = l; sl += l; sr += R; sg += G; sb += B;
      const rg = R - G, yb = 0.5 * (R + G) - B; srg += rg; syb += yb; srg2 += rg * rg; syb2 += yb * yb;
    }
    const mean = sl / n; let v = 0; for (let i = 0; i < n; i++) v += (L[i] - mean) ** 2;
    const mrg = srg / n, myb = syb / n;
    const colorful = Math.sqrt(srg2 / n - mrg * mrg + (syb2 / n - myb * myb)) + 0.3 * Math.sqrt(mrg * mrg + myb * myb);
    let edges = 0;
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      const i = y * W + x;
      const gx = L[i - W + 1] + 2 * L[i + 1] + L[i + W + 1] - L[i - W - 1] - 2 * L[i - 1] - L[i + W - 1];
      const gy = L[i + W - 1] + 2 * L[i + W] + L[i + W + 1] - L[i - W - 1] - 2 * L[i - W] - L[i - W + 1];
      if (Math.sqrt(gx * gx + gy * gy) > 0.5) edges++; // same as Math.hypot, several times faster
    }
    return { bright: mean, contrast: Math.sqrt(v / n), colorful, clutter: edges / ((W - 2) * (H - 2)), rgb: [sr / n, sg / n, sb / n] };
  })();
  imgStatsCache.set(src, p);
  return p;
}
const lin = (x, a, b) => Math.max(0, Math.min(1, (x - a) / (b - a)));
async function thumbScore(src, rivals) {
  const s = await imgStats(src);
  const parts = [
    { name: 'Brightness', w: 15, s: Math.round(s.bright < 0.4 ? 30 + 70 * lin(s.bright, 0.2, 0.4) : s.bright > 0.72 ? 100 - 70 * lin(s.bright, 0.72, 0.92) : 100), tip: s.bright < 0.4 ? 'Too dark: brighten it so it pops on small screens.' : 'Very bright: add some darker areas for depth.' },
    { name: 'Contrast', w: 20, s: Math.round(30 + 70 * lin(s.contrast, 0.1, 0.25)), tip: 'Push contrast: make the subject stand clearly apart from the background.' },
    { name: 'Colour', w: 15, s: Math.round(30 + 70 * lin(s.colorful, 15, 60)), tip: 'Looks dull next to other videos: add a bold colour.' },
    { name: 'Clean at small size', w: 20, s: Math.round(s.clutter < 0.02 ? 70 : 100 - 70 * lin(s.clutter, 0.12, 0.35)), tip: s.clutter < 0.02 ? 'Very plain: one clear subject or a few big words would help.' : 'Too busy to read when tiny: fewer elements, bigger subject, fewer words.' },
  ];
  const ok = rivals.filter(Boolean);
  if (ok.length >= 3) {
    const avg = [0, 1, 2].map((i) => ok.reduce((a, r) => a + r.rgb[i], 0) / ok.length);
    const dist = Math.hypot(...s.rgb.map((v, i) => v - avg[i])) + 120 * Math.abs(s.bright - ok.reduce((a, r) => a + r.bright, 0) / ok.length);
    parts.push({ name: 'Stands out', w: 15, s: Math.round(30 + 70 * lin(dist, 15, 90)), tip: 'Blends into the videos around it: try a colour none of them use.' });
    const top = [...ok].sort((a, b) => (b.views || 0) - (a.views || 0)).slice(0, Math.max(3, Math.ceil(ok.length / 2)));
    const f = (x) => [x.bright, x.contrast * 2, Math.min(x.colorful / 100, 1), x.clutter * 2];
    const tf = top.map(f), mean = [0, 1, 2, 3].map((i) => tf.reduce((a, v) => a + v[i], 0) / tf.length);
    const diff = f(s).reduce((a, v, i) => a + Math.abs(v - mean[i]), 0) / 4;
    parts.push({ name: 'Like top videos', w: 15, s: Math.round(100 * (1 - lin(diff, 0.03, 0.3))), tip: 'Different from what’s working nearby: compare brightness, colour and busyness with the top videos.' });
  }
  const total = Math.round(parts.reduce((a, p) => a + p.s * p.w, 0) / parts.reduce((a, p) => a + p.w, 0));
  return { total, parts, stats: s };
}

// ---------- keywords ----------
const kw = { list: [], picked: new Set() };
const visitorLang = () => (navigator.language || 'en').split('-')[0];
function kwRender() {
  const groups = [['high', 'Searched a lot'], ['medium', 'Searched sometimes'], ['low', 'Niche searches']];
  const max = Math.max(...kw.list.map((k) => k.popularity), 1);
  const chars = [...kw.picked].join(', ').length;
  $('kw-out').innerHTML = `
    <div class="kw-bar card"><b>${kw.picked.size} picked</b><span class="muted">${chars} / 500 characters as tags</span>
      <div class="acts" style="margin:0"><button type="button" class="copy" data-kwcopy="tags" ${kw.picked.size ? '' : 'disabled'}>Copy as tags</button><button type="button" class="copy" data-kwcopy="hashtags" ${kw.picked.size ? '' : 'disabled'}>Copy as hashtags</button><button type="button" class="copy" data-kwcopy="clear" ${kw.picked.size ? '' : 'disabled'}>Clear</button></div></div>
    ${chars > 500 ? '<p class="note warn">YouTube allows 500 characters of tags. Untick a few.</p>' : ''}
    ${groups.map(([lvl, name]) => { const g = kw.list.filter((k) => k.level === lvl); return g.length ? `<div class="card kw-group"><h3>${name}</h3>${g.map((k) => `
      <div class="kw-row" data-k="${esc(k.keyword)}">
        <label class="kw-pick"><input type="checkbox" ${kw.picked.has(k.keyword) ? 'checked' : ''} data-kwpick="${esc(k.keyword)}"><span>${esc(k.keyword)}</span></label>
        <div class="kw-pop" title="How often people search it, compared with the others"><i style="width:${(k.popularity / max) * 100}%"></i></div>
        <button type="button" class="chip" data-kwcomp="${esc(k.keyword)}">How crowded?</button>
      </div><div class="kw-comp" hidden></div>`).join('')}</div>` : ''; }).join('')}
    <p class="muted">From YouTube’s own search suggestions for your country and language. Popularity compares these phrases with each other; YouTube doesn’t publish exact search counts.</p>`;
}
$('kw-form').addEventListener('submit', (ev) => {
  ev.preventDefault();
  const q = $('kw-q').value.trim();
  if (!q) return $('kw-q').focus();
  busy($('kw-form'), $('kw-out'), 'Asking YouTube what people search…', async () => {
    const d = await api('/api/suggest', { q, hl: visitorLang(), gl: kwRegion() });
    kw.list = d.keywords; kw.picked = new Set();
    kwRender();
  });
});
$('kw-out').addEventListener('change', (e) => { const k = e.target.dataset.kwpick; if (k == null) return; e.target.checked ? kw.picked.add(k) : kw.picked.delete(k); kwRender(); });
$('kw-out').addEventListener('click', async (e) => {
  const c = e.target.closest('[data-kwcopy]');
  if (c) {
    if (c.dataset.kwcopy === 'clear') { kw.picked.clear(); kwRender(); return; }
    const list = [...kw.picked];
    copyText(c.dataset.kwcopy === 'tags' ? list.join(', ') : list.slice(0, 5).map((k) => '#' + k.replace(/[^\p{L}\p{N}]+/gu, '')).join(' '), c);
    return;
  }
  const b = e.target.closest('[data-kwcomp]'); if (!b) return;
  const box = b.closest('.kw-row').nextElementSibling;
  if (!box.hidden && box.dataset.loaded) { box.hidden = true; return; }
  box.hidden = false; box.innerHTML = '<p class="wait">Looking at who ranks for this…</p>';
  try {
    const d = await api('/api/competition', { q: b.dataset.kwcomp, region: kwRegion() });
    box.dataset.loaded = '1';
    const LV = { low: 'Easy to rank', medium: 'Some competition', high: 'Crowded' };
    box.innerHTML = `<div class="comp"><span class="pill comp-${d.level}">${LV[d.level]}</span> <span>${esc(d.note)}</span>
      <div class="minis"><div><b>${compact(d.medianSubscribers)}</b><span>usual subscribers of top channels</span></div><div><b>${d.smallChannels ?? 0} of ${d.top.length}</b><span>top videos from channels under 10K</span></div><div><b>${compact(d.medianViews)}</b><span>usual views of top videos</span></div><div><b>${d.recentVideos ?? 0}</b><span>top videos from the last 6 months</span></div></div>
      <div class="comp-thumbs">${d.top.slice(0, 5).map((t) => `<a href="https://www.youtube.com/watch?v=${esc(t.id)}" target="_blank" rel="noopener" title="${esc(t.title)} · ${esc(t.channel)}">${thumbBox(t)}</a>`).join('')}</div>
      ${seoBenchHtml(d)}</div>`;
  } catch (err) { box.innerHTML = err.code === 'quota' ? quotaHtml() : `<div class="err">${esc(err.message)}</div>`; startResetTimers(); }
});
examples($('kw-form'), [['budget camera', 'budget camera'], ['meal prep', 'meal prep'], ['minecraft build', 'minecraft build']], (v) => { $('kw-q').value = v; $('kw-form').requestSubmit(); });

$('kw-tabs').addEventListener('click', (e) => {
  const b = e.target.closest('[data-kwmode]'); if (!b) return;
  document.querySelectorAll('#kw-tabs [data-kwmode]').forEach((x) => x.classList.toggle('on', x === b));
  for (const m of ['explore', 'compare', 'titles', 'rank']) $('kw-' + m).hidden = m !== b.dataset.kwmode;
  $('kw-country').hidden = b.dataset.kwmode === 'titles'; // scoring titles doesn't depend on a country
});
// Compare keywords: popularity (how early YouTube suggests it) × how open the competition is = opportunity.
$('kwc-form').addEventListener('submit', (ev) => {
  ev.preventDefault();
  const qs = [1, 2, 3, 4].map((i) => $('kwc-' + i).value.trim()).filter(Boolean);
  if (qs.length < 2) { $('kwc-out').innerHTML = '<div class="err">Add at least two keywords to compare.</div>'; return; }
  busy($('kwc-form'), $('kwc-out'), `Checking ${qs.length} keywords…`, async () => {
    const rows = await Promise.all(qs.map(async (q) => {
      const [pop, comp] = await Promise.all([api('/api/kwpop', { q, hl: visitorLang(), gl: kwRegion() }), api('/api/competition', { q, region: kwRegion() }).catch((e) => ({ error: e }))]);
      const open = comp.error ? null : { low: 1, medium: 0.65, high: 0.35 }[comp.level];
      return { q, pop, comp, score: open == null ? null : Math.round(pop.popularity * open) };
    }));
    const quota = rows.find((r) => r.comp.error?.code === 'quota');
    const best = Math.max(...rows.map((r) => r.score ?? -1));
    const LV = { low: 'Easy to rank', medium: 'Some competition', high: 'Crowded' };
    const PL = { high: 'Searched a lot', medium: 'Searched sometimes', low: 'Niche', rare: 'Rarely searched' };
    $('kwc-out').innerHTML = `${quota ? quotaHtml() : ''}<div class="cmp-cards">${rows.map((r) => `
      <div class="card kwc ${r.score === best && best > 0 ? 'winner' : ''}">
        ${r.score === best && best > 0 ? '<span class="win">Best opportunity</span>' : ''}
        <h3>${esc(r.q)}</h3>
        <div class="score-ring sm" style="--p:${r.score ?? 0}"><b>${r.score ?? '—'}</b><span>opportunity</span></div>
        <div class="goal-row"><div class="goal-top"><span>Popularity</span><b>${r.pop.popularity}</b></div><div class="gbar"><i style="width:${r.pop.popularity}%"></i></div><small class="muted">${PL[r.pop.level]}${r.pop.typed ? ` · suggested after ${r.pop.typed} letters` : ''}</small></div>
        ${r.comp.error ? `<p class="muted">Competition: ${esc(r.comp.error.message)}</p>` : `<p><span class="pill comp-${r.comp.level}">${LV[r.comp.level]}</span></p>
          <div class="minis"><div><b>${compact(r.comp.medianSubscribers)}</b><span>usual subs on page one</span></div><div><b>${r.comp.smallChannels} of ${r.comp.top.length}</b><span>from channels under 10K</span></div></div>`}
      </div>`).join('')}</div>
      <p class="muted">Opportunity = how much people search it × how open page one is. Popularity comes from how few letters someone types before YouTube suggests the phrase.</p>`;
    startResetTimers();
  });
});
// Compare titles: live scoring as you type.
function titlesCompare() {
  const k = $('tc-kw').value;
  const ts = [1, 2, 3, 4].map((i) => ({ L: 'ABCD'[i - 1], t: $('tc-' + i).value.trim() })).filter((x) => x.t);
  if (!ts.length) { $('tc-out').innerHTML = '<p class="muted">Type two or more title ideas to compare them.</p>'; return; }
  const sc = ts.map((x) => ({ ...x, r: titleScore(x.t, k) }));
  const best = Math.max(...sc.map((x) => x.r.total));
  $('tc-out').innerHTML = `<div class="cmp-cards">${sc.map((x) => `
    <div class="card kwc ${x.r.total === best && sc.length > 1 ? 'winner' : ''}">${x.r.total === best && sc.length > 1 ? '<span class="win">Strongest title</span>' : ''}
      <h3>Title ${x.L}</h3><p class="serp">${esc(x.t)}</p>
      <div class="score-ring sm" style="--p:${x.r.total}"><b>${x.r.total}</b><span>title score</span></div>
      <ul class="checks">${x.r.parts.map((p) => `<li class="${p.s >= 80 ? 'ok' : 'no'}"><span>${p.s >= 80 ? '✓' : '!'}</span><div><b>${esc(p.name)}</b>${p.s >= 80 ? '' : `<small>${esc(p.tip)}</small>`}</div></li>`).join('')}</ul>
      ${editsHtml(x.t, k, '#tc-' + ('ABCD'.indexOf(x.L) + 1))}
    </div>`).join('')}</div>
    <p class="muted">Scored on what’s known to help titles get clicked. It can’t predict real results; YouTube Studio’s Test &amp; Compare can.</p>`;
}
for (const id of ['tc-kw', 'tc-1', 'tc-2', 'tc-3', 'tc-4']) $(id).addEventListener('input', titlesCompare);

// What the top-ranking videos for a keyword do: shared tags (copyable) and their typical setup.
function seoBenchHtml(d) {
  const b = d.benchmark; if (!b) return '';
  const tags = d.topTags || [];
  return `<div class="bench"><h3>How the top videos are set up</h3>
    <div class="minis"><div><b>${b.keywordInTitle} of ${b.of}</b><span>use the keyword in the title</span></div><div><b>${b.titleLength ?? '—'}</b><span>characters in a typical title</span></div><div><b>${b.tagCount ?? '—'}</b><span>tags, typically</span></div><div><b>${b.descLength != null ? full(Math.round(b.descLength)) : '—'}</b><span>characters of description</span></div></div>
    ${tags.length ? `<div class="copyrow"><h3>Tags they share</h3><button type="button" class="copy" data-copytags="${esc(tags.map((t) => t.tag).join(', '))}">Copy these tags</button></div>
      <div class="chips">${tags.map((t) => `<span class="chip">${esc(t.tag)}<small>${t.n}</small></span>`).join('')}</div>` : '<p class="muted">The top videos don’t share tags for this keyword.</p>'}</div>`;
}
document.addEventListener('click', (e) => { const b = e.target.closest('[data-copytags]'); if (b) copyText(b.dataset.copytags, b); });

// Rank tracker: where a video or channel shows up in YouTube search, and the SEO gap to the top 10.
$('rk-form').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  if (!$('rk-q').value.trim()) return $('rk-q').focus();
  if (!(await resolveQuery($('rk-target'), 'any'))) return;
  const q = $('rk-q').value.trim(), target = $('rk-target').value.trim();
  busy($('rk-form'), $('rk-out'), 'Searching YouTube for that keyword…', async () => {
    const d = await api('/api/rank', { q, target, region: kwRegion() });
    const g = d.gap, b = g?.benchmark;
    const pos = d.position;
    const checks = g && g.title ? [
      check(g.keywordInTitle, 'Keyword is in your title', `${b ? `${b.keywordInTitle} of ${b.of} top videos have it.` : ''} Put the exact phrase in your title.`),
      check(g.keywordInDescription, 'Keyword is in the first lines of your description', 'Mention it in the first two lines.'),
      check(g.keywordAsTag, 'Keyword is one of your tags', 'Add the exact keyword as your first tag.'),
      check(!b?.tagCount || g.tagCount >= Math.min(b.tagCount, 8), `You use ${g.tagCount} tags`, `Top videos typically use ${b?.tagCount ?? 'about 10'}.`),
      check(!b?.descLength || g.descLength >= b.descLength * 0.6, `Your description is ${full(g.descLength)} characters`, `Top videos typically write about ${full(Math.round(b?.descLength || 0))}.`),
    ] : [];
    $('rk-out').innerHTML = `
      <div class="cmp-cards">
        <div class="card kwc"><h3>${esc(d.query)}</h3>
          <div class="rank-big">${pos ? `#${pos}` : '—'}</div>
          <p class="muted" style="text-align:center">${pos ? `in YouTube search${d.positions.length > 1 ? ` (and ${d.positions.slice(1).map((x) => '#' + x).join(', ')})` : ''}` : `${d.kind === 'video' ? 'This video isn’t' : 'No video from this channel is'} in the top 50 for this keyword yet.`}</p>
          <p class="muted" style="text-align:center">Search results differ by country and viewer; this is a fresh, signed-out search ${d.region === 'WW' ? 'with no country set (worldwide)' : 'in ' + esc(countryName(d.region))}.</p></div>
        <div class="card kwc"><h3>Top 10 for this keyword</h3><ol class="ranklist">${d.top.map((t) => `<li class="${d.positions.includes(t.pos) ? 'me' : ''}"><a href="https://www.youtube.com/watch?v=${esc(t.id)}" target="_blank" rel="noopener">${esc(t.title)}</a><small>${esc(t.channel)}</small></li>`).join('')}</ol></div>
      </div>
      ${g ? `<div class="card" style="margin-top:14px"><h2>SEO gap${g.title ? '' : ' (we couldn’t find your video, so here’s what the top 10 do)'}</h2>
        ${checks.length ? `<ul class="checks">${checks.map((x) => `<li class="${x.ok ? 'ok' : 'no'}"><span>${x.ok ? '✓' : '!'}</span><div><b>${esc(x.text)}</b>${x.ok ? '' : `<small>${esc(x.tip)}</small>`}</div></li>`).join('')}</ul>` : ''}
        ${g.missingTags?.length ? `<div class="copyrow"><h3>Tags the top videos share that you don’t use</h3><button type="button" class="copy" data-copytags="${esc(g.missingTags.map((t) => t.tag).join(', '))}">Copy these tags</button></div><div class="chips">${g.missingTags.map((t) => `<span class="chip">${esc(t.tag)}<small>${t.n}</small></span>`).join('')}</div>` : '<p class="muted">You already use the tags the top videos share.</p>'}
      </div>` : ''}`;
  });
});

// Compare tab: side by side, or the biggest channels in a niche.
$('cmp-tabs').addEventListener('click', (e) => {
  const b = e.target.closest('[data-cmpmode]'); if (!b) return;
  document.querySelectorAll('#cmp-tabs [data-cmpmode]').forEach((x) => x.classList.toggle('on', x === b));
  $('cmp-side').hidden = b.dataset.cmpmode !== 'side'; $('cmp-top').hidden = b.dataset.cmpmode !== 'top';
});
$('top-form').addEventListener('submit', (ev) => {
  ev.preventDefault(); const q = $('top-q').value.trim(); if (!q) return $('top-q').focus();
  busy($('top-form'), $('top-out'), 'Finding channels…', async () => {
    const d = await api('/api/topchannels', { q, region: $('top-region').value || visitorRegion() });
    if (!d.channels.length) { $('top-out').innerHTML = '<p class="note">No channels found. Try broader words.</p>'; return; }
    $('top-out').innerHTML = `<div class="card" style="margin-top:16px"><ol class="toplist">${d.channels.map((c, i) => `
      <li><span class="n">${i + 1}</span>${safeUrl(c.avatar) ? `<img src="${esc(c.avatar)}" alt="" referrerpolicy="no-referrer">` : '<span class="av-blank"></span>'}
        <div class="tl-name"><a href="https://www.youtube.com/channel/${esc(c.id)}" target="_blank" rel="noopener">${esc(c.name)}</a><small>${esc(c.handle || '')}${c.years ? ` · ${c.years} yrs` : ''}</small></div>
        <div class="tl-stats"><span><b>${c.subscribers != null ? compact(c.subscribers) : 'hidden'}</b> subs</span><span><b>${compact(c.avgViews)}</b> views a video</span><span><b>${full(c.videos)}</b> videos</span></div>
        <button type="button" class="chip" data-addcmp="${esc(c.id)}">Compare</button></li>`).join('')}</ol>
      <p class="muted">YouTube’s channel search for “${esc(d.query)}”, sorted by subscribers. Tap Compare to add a channel to Side by side.</p></div>`;
  });
});
$('top-out').addEventListener('click', (e) => {
  const b = e.target.closest('[data-addcmp]'); if (!b) return;
  const free = [1, 2, 3, 4].map((i) => $('cmp-' + i)).find((x) => !x.value.trim());
  if (free) free.value = 'https://www.youtube.com/channel/' + b.dataset.addcmp;
  b.textContent = free ? 'Added' : 'Side by side is full';
});

// ---------- upload kit ----------
$('kit-tabs').addEventListener('click', (e) => {
  const b = e.target.closest('[data-kit]'); if (!b) return;
  document.querySelectorAll('#kit-tabs [data-kit]').forEach((x) => x.classList.toggle('on', x === b));
  for (const k of ['seo', 'chapters', 'transcript', 'mix', 'ypp']) $('kit-' + k).hidden = k !== b.dataset.kit;
});
const check = (ok, text, tip) => ({ ok, text, tip });
// Title, description and tag checks, based on YouTube's own guidance and common SEO practice.
function seoChecks(kwd, title, desc, tags) {
  const tl = title.toLowerCase(), dl = desc.toLowerCase();
  const hashtags = desc.match(/#[\p{L}\p{N}_]+/gu) || [];
  const stamps = (desc.match(/^\s*\(?\d{1,2}:\d{2}(?::\d{2})?\)?\s/gm) || []).length;
  const kwCount = kwd ? dl.split(kwd).length - 1 : 0;
  const c = [
    check(!!kwd, kwd ? 'You picked a main keyword' : 'Pick a main keyword', 'The phrase people would type to find this video. Find one in the Keywords tab.'),
    check(title.length >= 20 && title.length <= 70, `Title is ${title.length} characters`, title.length > 70 ? 'Over 70 characters gets cut off in search.' : 'Aim for 20 to 70 characters.'),
    check(kwd && tl.includes(kwd), 'Keyword is in the title', 'Use the exact phrase people search for.'),
    check(kwd && tl.indexOf(kwd) > -1 && tl.indexOf(kwd) < 40, 'Keyword is near the start of the title', 'The first words carry the most weight and survive cut-offs.'),
    check(!(title.length > 8 && title === title.toUpperCase()), 'Title isn’t all capitals', 'A word or two in capitals is fine; a whole title reads as shouting.'),
    check(desc.length >= 250, `Description is ${desc.length} characters`, 'Write at least 250 characters so YouTube understands the video.'),
    check(kwd && dl.slice(0, 150).includes(kwd), 'Keyword is in the first two lines of the description', 'Only the first lines show before “more”.'),
    check(kwd && kwCount >= 2 && kwCount <= 5, `Keyword appears ${kwCount} time${kwCount === 1 ? '' : 's'} in the description`, '2 to 5 natural mentions is plenty; more looks like spam.'),
    check(hashtags.length >= 1 && hashtags.length <= 5, `${hashtags.length} hashtag${hashtags.length === 1 ? '' : 's'}`, hashtags.length > 15 ? 'YouTube ignores every hashtag on videos with more than 15.' : 'Use 1 to 5. The first 3 show above your title.'),
    check(stamps >= 3, stamps >= 3 ? 'Has chapters' : 'No chapters', 'Chapters help viewers and show in search. Build them in the Chapters tool.'),
    check(tags.length >= 5 && tags.length <= 20, `${tags.length} tags`, 'Around 5 to 20 tags is a good range; they matter less than title and description.'),
    check(kwd && tags.some((t) => t.toLowerCase() === kwd), 'Keyword is one of your tags', 'Put your main keyword first in your tags.'),
    check(tags.join(', ').length <= 500, `Tags use ${tags.join(', ').length} of 500 characters`, 'YouTube rejects tags over 500 characters in total.'),
  ];
  return { c, score: Math.round((c.filter((x) => x.ok).length / c.length) * 100) };
}
function seo() {
  const kwd = $('seo-kw').value.trim().toLowerCase(), title = $('seo-title').value.trim(), desc = $('seo-desc').value;
  const tags = $('seo-tags').value.split(',').map((t) => t.trim()).filter(Boolean);
  const { c, score } = seoChecks(kwd, title, desc, tags);
  const grade = score >= 85 ? 'Ready to publish' : score >= 60 ? 'Nearly there' : 'Needs work';
  // A/B/C title test: each title gets the full SEO score (with the same description and tags) and a click score.
  const variants = [['A', title], ['B', $('seo-title-b').value.trim()], ['C', $('seo-title-c').value.trim()]].filter(([, t]) => t);
  let test = '';
  if (variants.length > 1) {
    const rows = variants.map(([L, t]) => { const sc = seoChecks(kwd, t, desc, tags).score, ck = titleScore(t, kwd).total; return { L, t, sc, ck, all: Math.round((sc + ck) / 2) }; });
    const best = Math.max(...rows.map((r) => r.all));
    test = `<h3>Title test</h3><div class="abt-rows">${rows.map((r) => `<div class="abt-row ${r.all === best ? 'abt-best' : ''}">
        <b class="abt-l">${r.L}</b><div class="abt-t"><span>${esc(r.t)}</span><small>SEO ${r.sc} · click appeal ${r.ck}</small></div>
        <div class="abt-s"><b>${r.all}</b>${r.all === best ? '<small>best</small>' : ''}</div>${editsHtml(r.t, kwd, r.L === 'A' ? '#seo-title' : r.L === 'B' ? '#seo-title-b' : '#seo-title-c')}</div>`).join('')}</div>
      <p class="muted">Overall = SEO score (with this description and tags) and click appeal, averaged. Only real viewers can settle it: YouTube Studio’s Test &amp; Compare shows each title to different people.</p>`;
  }
  $('seo-out').innerHTML = `<div class="score-ring" style="--p:${score}"><b>${score}</b><span>${grade}</span></div>
    ${variants.length > 1 ? '<p class="muted" style="text-align:center;margin-top:-6px">Score for Title A</p>' : ''}
    <ul class="checks">${c.map((x) => `<li class="${x.ok ? 'ok' : 'no'}"><span>${x.ok ? '✓' : '!'}</span><div><b>${esc(x.text)}</b>${x.ok ? '' : `<small>${esc(x.tip)}</small>`}</div></li>`).join('')}</ul>
    ${test}
    ${title ? `<h3>How the title shows in search</h3><p class="serp">${esc(title.length > 70 ? title.slice(0, 67) + '…' : title)}</p>` : ''}
    ${title && variants.length < 2 ? editsHtml(title, kwd, '#seo-title') : ''}`;
}
for (const id of ['seo-kw', 'seo-title', 'seo-title-b', 'seo-title-c', 'seo-desc', 'seo-tags']) $(id).addEventListener('input', seo);
// Check a video that's already published: fill everything in from its link and score it.
// The main keyword is a guess: the longest tag that also appears in the title, else the first tag.
$('seo-fill').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const link = await resolveQuery($('seo-url'), 'video');
  if (!link) return;
  busy($('seo-fill'), $('seo-from'), 'Getting the video’s title, description and tags…', async () => {
    const d = await api('/api/video', { url: link });
    const v = d.video, tl = v.title.toLowerCase();
    const inTitle = v.tags.filter((t) => tl.includes(t.toLowerCase())).sort((a, b) => b.length - a.length);
    const kw = (inTitle[0] || v.tags[0] || '').toLowerCase();
    $('seo-kw').value = kw; $('seo-title').value = v.title; $('seo-desc').value = v.description.text || ''; $('seo-tags').value = v.tags.join(', ');
    $('seo-title-b').value = ''; $('seo-title-c').value = '';
    seo();
    $('seo-from').innerHTML = `<div class="note seo-src">${thumbBox(v)}<div><b>Filled in from “${esc(v.title)}”</b>
      <small>${esc(d.channel.name)} · ${ago(v.published)} · ${compact(d.stats.views)} views. ${kw ? `Main keyword guessed from its tags: “${esc(kw)}” (change it if that’s not right).` : 'It has no tags, so type the main keyword yourself.'}
      Running a title test in YouTube Studio? YouTube only shares the title most viewers see, so that’s Title A; add your other test titles as B and C.</small></div></div>`;
    $('seo-abt').open = true;
  });
});

// Chapters: YouTube needs the first at 0:00, at least 3, in order, each at least 10 seconds long.
const toSec = (t) => t.split(':').reduce((a, n) => a * 60 + Number(n), 0);
const fmtTime = (s, long) => { const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = String(s % 60).padStart(2, '0'); return long ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`; };
function chapters() {
  const lines = $('ch-in').value.split('\n').map((l) => l.trim()).filter(Boolean);
  const items = []; const bad = [];
  lines.forEach((l, i) => { const m = l.match(/^\(?(\d{1,2}(?::\d{1,2}){1,2})\)?\s*[-–—:|]?\s*(.+)$/); if (m) items.push({ t: toSec(m[1]), name: m[2].trim() }); else bad.push(`Line ${i + 1} has no time at the start: “${l.slice(0, 40)}”`); });
  const len = /^\d{1,2}(:\d{1,2}){1,2}$/.test($('ch-len').value.trim()) ? toSec($('ch-len').value.trim()) : null;
  const problems = [...bad];
  if (items.length && items[0].t !== 0) problems.push('The first chapter must start at 0:00.');
  if (items.length < 3) problems.push('YouTube needs at least 3 chapters.');
  items.forEach((c, i) => { if (i && c.t <= items[i - 1].t) problems.push(`“${c.name}” isn’t after the chapter before it.`); const end = items[i + 1]?.t ?? len; if (end != null && end - c.t < 10) problems.push(`“${c.name}” is shorter than 10 seconds.`); });
  if (len != null && items.length && items[items.length - 1].t >= len) problems.push('The last chapter starts after the video ends.');
  const long = items.some((c) => c.t >= 3600) || (len ?? 0) >= 3600;
  const out = items.map((c) => `${fmtTime(c.t, long)} ${c.name}`).join('\n');
  $('ch-out').innerHTML = !lines.length ? '<p class="muted">Type or paste your chapters on the left, one per line, starting with the time.</p>' : `
    <div class="ch-status ${problems.length ? 'no' : 'ok'}"><b>${problems.length ? 'YouTube won’t show these yet' : 'Ready: YouTube will show these chapters'}</b></div>
    ${problems.length ? `<ul class="checks">${problems.map((p) => `<li class="no"><span>!</span><div><b>${esc(p)}</b></div></li>`).join('')}</ul>` : ''}
    ${items.length ? `<div class="copyrow"><h3>Cleaned up, ready to paste in your description</h3><button type="button" class="copy" id="ch-copy">Copy chapters</button></div><pre class="copybox">${esc(out)}</pre>` : ''}`;
  $('ch-copy')?.addEventListener('click', (e) => copyText(out, e.currentTarget));
}
for (const id of ['ch-in', 'ch-len']) $(id).addEventListener('input', chapters);

// Monetization progress toward YouTube's two Partner Program levels (common thresholds; some countries differ).
function ypp() {
  const n = (id) => Math.max(0, Number($(id).value) || 0);
  const subs = n('ypp-subs'), up = n('ypp-uploads'), hrs = n('ypp-hours'), sv = n('ypp-shorts');
  const bar = (name, have, need, fmt = full) => { const p = Math.min(100, (have / need) * 100); return `<div class="goal-row"><div class="goal-top"><span>${esc(name)}</span><b>${fmt(have)} / ${fmt(need)}</b></div><div class="gbar"><i class="${p >= 100 ? 'done' : ''}" style="width:${p}%"></i></div><small class="muted">${p >= 100 ? 'Done ✓' : `${fmt(need - have)} to go`}</small></div>`; };
  const tier = (title, what, rows, done) => `<div class="tier ${done ? 'done' : ''}"><div class="tier-head"><b>${title}</b><span class="pill ${done ? 'monetized' : 'unknown'}">${done ? 'You qualify' : 'Not yet'}</span></div><p class="muted">${what}</p>${rows}</div>`;
  const t1 = subs >= 500 && up >= 3 && (hrs >= 3000 || sv >= 3e6);
  const t2 = subs >= 1000 && (hrs >= 4000 || sv >= 1e7);
  $('ypp-out').innerHTML =
    tier('Level 1: fan funding', 'Memberships, Super Thanks and Shopping. Needs 500 subscribers, 3 uploads in 90 days, and 3,000 watch hours or 3M Shorts views.',
      bar('Subscribers', subs, 500) + bar('Uploads, last 90 days', up, 3) + bar('Watch hours, 12 months', hrs, 3000) + '<p class="or">or</p>' + bar('Shorts views, 90 days', sv, 3e6, compact), t1) +
    tier('Level 2: ad money', 'Earn from ads on your videos and Shorts. Needs 1,000 subscribers, and 4,000 watch hours or 10M Shorts views.',
      bar('Subscribers', subs, 1000) + bar('Watch hours, 12 months', hrs, 4000) + '<p class="or">or</p>' + bar('Shorts views, 90 days', sv, 1e7, compact), t2);
}
for (const id of ['ypp-subs', 'ypp-uploads', 'ypp-hours', 'ypp-shorts']) $(id).addEventListener('input', ypp);
$('ypp-load').addEventListener('submit', async (ev) => {
  ev.preventDefault(); const link = await resolveQuery($('ypp-url'), 'channel'); if (!link) return;
  busy($('ypp-load'), $('ypp-out'), 'Loading the channel…', async () => {
    const d = await api('/api/counts', { url: link });
    if (d.subscribers != null) $('ypp-subs').value = d.subscribers;
    ypp();
  });
});

// ---------- thumbnail lab ----------
const lab = { variants: [{}, {}, {}], active: 0, theme: 'dark', avatar: '', rivals: [], pos: 0, highlight: true, rivalsFrom: '' };

// Real videos around yours: by default what's trending in the visitor's own country, so previews aren't blank.
const REGIONS = ['US','GB','CA','AU','IN','BD','PK','DE','FR','ES','BR','MX','ID','PH','JP','KR'];
// Country names in the visitor's own language (falls back to the code).
const countryName = (() => { let dn = null; try { dn = new Intl.DisplayNames(navigator.languages || ['en'], { type: 'region' }); } catch {} return (c) => (c === 'WW' ? 'Worldwide' : dn?.of(c) || c); })();
// Fill a country picker: Worldwide first, then the countries (sorted by name), with a default picked.
let countryList;
function fillCountries(sel, def) {
  if (!sel) return;
  const list = countryList ||= REGIONS.map((c) => [c, countryName(c)]).sort((a, b) => a[1].localeCompare(b[1]));
  sel.innerHTML = '<option value="WW">Worldwide</option>' + list.map(([c, n]) => `<option value="${c}">${esc(n)}</option>`).join('');
  sel.value = def;
}
const kwRegion = () => $('kw-region')?.value || visitorRegion();
function visitorRegion() {
  for (const l of navigator.languages || [navigator.language]) { const r = (l.split('-')[1] || '').toUpperCase(); if (REGIONS.includes(r)) return r; }
  return 'US';
}
let autoRivalsTried = false;
async function autoRivals() {
  if (autoRivalsTried || lab.rivals.length) return;
  autoRivalsTried = true;
  const region = visitorRegion();
  $('fill-status').textContent = 'Loading real videos to put around yours…';
  try {
    const d = await api('/api/outliers', { mode: 'trending', region, format: 'long', min: '0' });
    if (lab.rivals.length) return; // the visitor loaded their own pick meanwhile
    lab.rivals = d.results.slice(0, 14).map((r) => ({ title: r.title, thumb: r.thumb, channel: r.channel.name, avatar: r.channel.avatar, views: r.views, published: r.published, duration: r.duration }));
    lab.rivalsFrom = 'trending';
    $('fill-status').textContent = `Showing videos trending in your country around yours. Paste a channel you compete with to use its videos instead.`;
    drawPreviews();
  } catch (e) {
    $('fill-status').textContent = e.code === 'quota' ? `Couldn’t load real videos: ${e.message} It resets at ${resetText().at} your time.` : 'Couldn’t load real videos right now, so grey boxes are shown instead.';
  }
}
const v = (k) => $(k).value;

function drawSlots() {
  $('slots').innerHTML = lab.variants.map((x, i) => `
    <div class="slot ${x.img ? 'has' : ''}" data-i="${i}">
      <b>${'ABC'[i]}</b>
      <label class="pic" style="${x.img ? `background-image:url('${x.img}')` : ''}" aria-label="Choose thumbnail ${'ABC'[i]}">${x.img ? '' : 'Click or drop an image<br>1280 × 720 is best'}
        <input type="file" accept="image/*" hidden data-file="${i}"></label>
      <input type="text" data-title="${i}" placeholder="Different title for ${'ABC'[i]} (optional)" value="${esc(x.title || '')}">
      ${x.img ? `<button type="button" class="x" data-clear="${i}">Remove</button>` : ''}
    </div>`).join('');
  $('variant-btns').innerHTML = lab.variants.map((x, i) => `<button type="button" data-v="${i}" class="${i === lab.active ? 'on' : ''}">Show ${'ABC'[i]}</button>`).join('');
}

function setImage(i, file) {
  if (!file || !file.type.startsWith('image/')) return;
  if (lab.variants[i].img) URL.revokeObjectURL(lab.variants[i].img);
  lab.variants[i].img = URL.createObjectURL(file);
  lab.active = i;
  drawSlots(); drawPreviews();
}

$('slots').addEventListener('change', (e) => { if (e.target.dataset.file) setImage(+e.target.dataset.file, e.target.files[0]); });
$('slots').addEventListener('input', (e) => { if (e.target.dataset.title) { lab.variants[+e.target.dataset.title].title = e.target.value; drawPreviews(); } });
$('slots').addEventListener('click', (e) => {
  const c = e.target.closest('[data-clear]');
  if (c) { const i = +c.dataset.clear; URL.revokeObjectURL(lab.variants[i].img); lab.variants[i] = {}; drawSlots(); drawPreviews(); }
});
$('slots').addEventListener('dragover', (e) => { if (e.target.closest('.slot')) e.preventDefault(); });
$('slots').addEventListener('drop', (e) => { const s = e.target.closest('.slot'); if (!s) return; e.preventDefault(); setImage(+s.dataset.i, e.dataTransfer.files[0]); });
$('variant-btns').addEventListener('click', (e) => { const b = e.target.closest('[data-v]'); if (b) { lab.active = +b.dataset.v; drawSlots(); drawPreviews(); } });
document.querySelectorAll('[data-theme-set]').forEach((b) => b.addEventListener('click', () => {
  lab.theme = b.dataset.themeSet;
  document.querySelectorAll('[data-theme-set]').forEach((x) => x.classList.toggle('on', x === b));
  drawPreviews();
}));
$('squint').addEventListener('click', (e) => {
  const b = e.target.closest('[data-squint]'); if (!b) return;
  document.querySelectorAll('#squint [data-squint]').forEach((x) => x.classList.toggle('on', x === b));
  $('previews').dataset.squint = b.dataset.squint;
});
$('shuffle').addEventListener('click', () => { lab.pos = (lab.pos + 1 + Math.floor(Math.random() * 4)) % 6; drawPreviews(); });
function titleCount() {
  const n = [...v('t-title')].length;
  $('t-count').innerHTML = `${n} / 100 characters · ${n > 70 ? '<span class="warn">cut off in search results</span>' : n > 55 ? 'may be cut off on phones' : 'fits everywhere'}`;
}
for (const id of ['t-title', 't-channel', 't-views', 't-age', 't-dur']) $(id).addEventListener('input', () => { titleCount(); drawPreviews(); });
$('t-kw').addEventListener('input', queueScores);
$('t-avatar').addEventListener('change', (e) => { const f = e.target.files[0]; if (f) { if (lab.avatar) URL.revokeObjectURL(lab.avatar); lab.avatar = URL.createObjectURL(f); drawPreviews(); } });
addEventListener('keydown', (e) => {
  if ($('view-thumbnails').hidden || /input|select|textarea/i.test(e.target.tagName)) return;
  if (['1', '2', '3'].includes(e.key)) { lab.active = +e.key - 1; drawSlots(); drawPreviews(); }
});

$('fill-form').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const link = await resolveQuery($('fill-url'), 'channel');
  if (!link) return;
  $('fill-status').textContent = 'Loading videos…';
  try {
    const d = await api('/api/channel', { url: link });
    lab.rivalsFrom = 'channel';
    lab.rivals = d.videos.filter((x) => !x.isShort).slice(0, 12).map((x) => ({ title: x.title, thumb: x.thumb, channel: d.channel.name, avatar: d.channel.avatar, views: x.views, published: x.published, duration: x.duration }));
    $('fill-status').textContent = `Showing ${lab.rivals.length} real videos from ${d.channel.name} around yours.`;
    drawPreviews();
  } catch (e) { $('fill-status').textContent = e.code === 'quota' ? `${e.message} It resets at ${resetText().at} your time.` : e.message; }
});

// One "video" for the previews: yours (variant) or a rival / placeholder.
function mineItem(i) {
  const x = lab.variants[i];
  return { mine: true, img: x.img || '', title: x.title || v('t-title') || 'Your video title', channel: v('t-channel'), avatar: lab.avatar, meta: [v('t-views'), v('t-age')].filter(Boolean).join(' • '), dur: v('t-dur') };
}
function rivalItem(k) {
  const r = lab.rivals[k];
  if (!r) return { img: '', title: '', channel: '', meta: '', dur: '', blank: true };
  return { img: safeUrl(r.thumb), title: r.title, channel: r.channel, avatar: safeUrl(r.avatar || ''), meta: `${compact(r.views)} views • ${ago(r.published)}`, dur: clock(r.duration) };
}
function feed(n, variant) {
  const out = [];
  let k = 0;
  for (let i = 0; i < n; i++) out.push(i === lab.pos % n ? mineItem(variant) : rivalItem(k++));
  return out;
}
const thumb = (x) => `<div class="th" style="${x.img ? `background-image:url('${esc(x.img)}')` : ''}">${x.dur ? `<span class="d">${esc(x.dur)}</span>` : ''}</div>`;
const av = (x, size) => `<div class="av" style="${size ? `width:${size}px;height:${size}px;` : ''}${x.avatar ? `background-image:url('${esc(x.avatar)}')` : ''}"></div>`;
const text = (x) => (x.blank ? '<div class="yt-t" style="opacity:.25">▆▆▆▆▆▆▆▆ ▆▆▆▆▆</div><div class="yt-m" style="opacity:.25">▆▆▆▆▆▆</div>' : `<div class="yt-t">${esc(x.title)}</div><div class="yt-m">${esc(x.channel)}</div><div class="yt-m">${esc(x.meta)}</div>`);
const cls = (x) => (x.mine && lab.highlight ? 'mine' : '');

function previewSet(theme) {
  const a = lab.active;
  const home = feed(6, a).map((x) => `<div class="${cls(x)}">${thumb(x)}<div class="info">${av(x)}<div>${text(x)}</div></div></div>`).join('');
  const search = feed(4, a).map((x) => `<div class="r ${cls(x)}">${thumb(x)}<div>${x.blank ? text(x) : `<div class="yt-t">${esc(x.title)}</div><div class="yt-m">${esc(x.meta)}</div><div class="ch">${av(x)}<span class="yt-m">${esc(x.channel)}</span></div>`}</div></div>`).join('');
  const phoneHome = feed(4, a).map((x) => `<div class="${cls(x)}">${thumb(x)}<div class="info">${av(x)}<div>${text(x)}</div></div></div>`).join('');
  const phoneSearch = feed(6, a).map((x) => `<div class="ps ${cls(x)}">${thumb(x)}<div>${text(x)}</div></div>`).join('');
  const side = feed(7, a).map((x) => `<div class="r ${cls(x)}">${thumb(x)}<div>${text(x)}</div></div>`).join('');
  const sbs = lab.variants.map((x, i) => {
    const m = mineItem(i);
    return `<div class="cell"><b>${'ABC'[i]}${i === a ? ' · shown above' : ''}</b>${thumb(m)}<div class="info" style="display:flex;gap:12px">${av(m)}<div>${text(m)}</div></div>
      <div class="sizes">${[246, 168, 120].map((w) => `<div style="width:${w}px">${thumb({ ...m, dur: w > 150 ? m.dur : '' })}</div>`).join('')}</div></div>`;
  }).join('');
  return `<div class="previews yt-${theme}">
    <div><h3>A, B and C side by side · large, medium, small and tiny sizes</h3><div class="sbs">${sbs}</div></div>
    <div><h3>Home page on a computer</h3><div class="home">${home}</div></div>
    <div><h3>Search results on a computer</h3><div class="search">${search}</div></div>
    <div><h3>Phone: home feed and search results</h3><div class="phones"><div class="phone">${phoneHome}</div><div class="phone" style="padding-top:8px">${phoneSearch}</div></div></div>
    <div><h3>“Up next” beside a video</h3><div class="side">${side}</div></div>
  </div>`;
}

// Package score for each of A, B and C: thumbnail + title + how well they work together.
let scoreRun = 0;
async function drawScores() {
  const run = ++scoreRun;
  const vs = lab.variants.map((x, i) => ({ i, img: x.img, title: x.title || v('t-title') })).filter((x) => x.img);
  if (!vs.length) { $('scores').innerHTML = '<h2>Scores</h2><p class="muted">Add a thumbnail above to get a score for it, its title, and how well they work together.</p>'; return; }
  $('scores').innerHTML = '<h2>Scores</h2><p class="wait">Reading your thumbnails…</p>';
  const rivalStats = await Promise.all(lab.rivals.slice(0, 12).map((r) => (r.thumb ? imgStats('/api/img?u=' + encodeURIComponent(r.thumb)).then((s) => ({ ...s, views: r.views })).catch(() => null) : null)));
  const res = await Promise.all(vs.map(async (x) => {
    const th = await thumbScore(x.img, rivalStats).catch(() => null);
    const ti = titleScore(x.title, v('t-kw'));
    let pkg = th ? Math.round(th.total * 0.55 + ti.total * 0.45) : ti.total;
    const notes = [];
    if (th && [...x.title].length > 60 && th.stats.clutter > 0.2) { pkg -= 6; notes.push('Long title and a busy thumbnail compete for attention: simplify one of them.'); }
    if (th && th.total >= 75 && ti.total < 55) notes.push('Strong thumbnail held back by its title.');
    if (th && ti.total >= 75 && th.total < 55) notes.push('Strong title held back by its thumbnail.');
    return { ...x, th, ti, pkg: Math.max(0, Math.min(100, pkg)), notes };
  }));
  if (run !== scoreRun) return;
  const best = Math.max(...res.map((r) => r.pkg));
  $('scores').innerHTML = `<div class="an-head"><h2>Scores</h2><span class="muted">${lab.rivals.length ? `Compared with the ${Math.min(12, lab.rivals.length)} real videos around yours` : 'Load real videos to compare against the feed'}</span></div>
    <div class="cmp-cards">${res.map((r) => {
      return `<div class="card kwc ${r.pkg === best && res.length > 1 ? 'winner' : ''}">${r.pkg === best && res.length > 1 ? '<span class="win">Best package</span>' : ''}
        <h3>${'ABC'[r.i]} · thumbnail + title</h3>
        <div class="score-ring sm" style="--p:${r.pkg}"><b>${r.pkg}</b><span>overall</span></div>
        <div class="minis"><div><b>${r.th ? r.th.total : '—'}</b><span>thumbnail</span></div><div><b>${r.ti.total}</b><span>title</span></div></div>
        ${r.th ? hbars(r.th.parts.map((p) => ({ name: p.name, value: p.s })), (n) => String(n)) : '<p class="muted">Couldn’t read this image.</p>'}
        ${r.notes.map((t) => `<p class="note">${esc(t)}</p>`).join('')}
        ${r.th && r.th.parts.some((p) => p.s < 70) ? `<div class="edits"><b>Thumbnail edits</b><ul>${r.th.parts.filter((p) => p.s < 70).sort((a, b) => a.s - b.s).slice(0, 3).map((p) => `<li><b>${esc(p.name)}</b> (${p.s}): ${esc(p.tip)}</li>`).join('')}</ul></div>` : ''}
        ${editsHtml(r.title, v('t-kw'), r.i === 0 && !lab.variants[0].title ? '#t-title' : `[data-title="${r.i}"]`)}
      </div>`; }).join('')}</div>
    <p class="muted">An estimate from the image and the words, not real click data: only YouTube Studio’s Test &amp; Compare measures clicks.</p>`;
}
var scoreTimer;
function queueScores() { clearTimeout(scoreTimer); scoreTimer = setTimeout(drawScores, 350); }

function drawPreviews() {
  queueScores();
  const themes = lab.theme === 'both' ? ['dark', 'light'] : [lab.theme];
  $('previews').className = 'pv-wrap';
  morph($('previews'), themes.map(previewSet).join(''));
}
// Update a big block of markup in place: only the parts that changed are touched, so typing a title doesn't
// rebuild (and re-lay-out, re-decode) hundreds of thumbnails. The result is the same as setting innerHTML.
function morph(el, html) {
  const t = document.createElement('template'); t.innerHTML = html;
  const sync = (a, b) => {
    const nb = [...b.childNodes];
    nb.forEach((y, i) => {
      const x = a.childNodes[i];
      if (!x) a.append(y);
      else if (x.nodeName !== y.nodeName) a.replaceChild(y, x);
      else if (x.nodeType !== 1) { if (x.nodeValue !== y.nodeValue) x.nodeValue = y.nodeValue; }
      else {
        for (const { name } of [...x.attributes]) if (!y.hasAttribute(name)) x.removeAttribute(name);
        for (const { name, value } of y.attributes) if (x.getAttribute(name) !== value) x.setAttribute(name, value);
        sync(x, y);
      }
    });
    while (a.childNodes.length > nb.length) a.lastChild.remove();
  };
  sync(el, t.content);
}

// ---------- live counters ----------
function tween(el, from, to) {
  if (!el) return;
  if (from == null || to == null || from === to) { el.textContent = to == null ? 'Hidden' : full(to); return; }
  const t0 = performance.now(), dur = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1500;
  const step = (t) => { const k = dur ? Math.min(1, (t - t0) / dur) : 1; el.textContent = full(Math.round(from + (to - from) * (1 - (1 - k) ** 3))); if (k < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}

// One counter card: subscribers (channel) or likes (video / live stream).
function setupCounter(card) {
  const kind = card.dataset.kind;
  const isLikes = kind === 'likes';
  const form = card.querySelector('form'), input = form.querySelector('input'), out = card.querySelector('.ctr-out'), ov = card.querySelector('.ctr-ov');
  const st = { link: '', timer: null, clock: 0, last: {}, at: 0, d: null };
  const opt = (k) => ov.querySelector(`[data-o="${k}"]`);
  const goalOf = () => Math.max(0, Math.round(Number(opt('goal').value) || 0));

  function overlayUrl() {
    const p = new URLSearchParams({ [isLikes ? 'v' : 'c']: st.link, show: opt('show').value, theme: opt('theme').value, size: opt('size').value });
    if (!isLikes) p.set('avatar', opt('avatar').value);
    if (goalOf()) p.set('goal', String(goalOf()));
    const url = location.origin + '/overlay.html?' + p;
    card.querySelector('.ov-url').value = url;
    const frame = card.querySelector('iframe');
    if (frame.src !== url + '&preview=1') frame.src = url + '&preview=1';
    // show the whole 900×250 overlay, scaled down to fit the preview box (like it will look in OBS)
    if (!frame.dataset.fit) {
      frame.dataset.fit = '1';
      const fit = () => { const box = frame.parentElement, sc = Math.min(1, box.clientWidth / 900); frame.style.width = '900px'; frame.style.height = '250px'; frame.style.transform = `scale(${sc})`; box.style.setProperty('--ovh', 250 * sc + 'px'); };
      fit(); if (window.ResizeObserver) new ResizeObserver(fit).observe(frame.parentElement);
    }
    drawGoal();
  }

  function drawGoal() {
    const g = goalOf(), el = card.querySelector('.goal-line');
    if (!el) return;
    const main = st.d && (isLikes ? st.d.likes ?? st.d.likesEstimate : st.d.subscribers);
    if (!g || main == null) { el.innerHTML = ''; return; }
    const pct = Math.min(100, (main / g) * 100);
    el.innerHTML = `<div class="muted">${main >= g ? 'Goal reached!' : `${full(g - main)} to go to ${full(g)} · ${pct.toFixed(1)}%`}</div><div class="gbar"><i style="width:${pct}%"></i></div>`;
  }

  async function tick() {
    const d = await api(isLikes ? '/api/likes' : '/api/counts', { url: st.link });
    st.d = d;
    if (!card.querySelector('.main-n')) {
      const head = isLikes
        ? `<div class="who"><div><a href="https://www.youtube.com/watch?v=${esc(d.id)}" target="_blank" rel="noopener">${esc(d.title)}</a><small class="upd"></small></div></div>`
        : `<div class="who">${safeUrl(d.avatar) ? `<img src="${esc(d.avatar)}" alt="" referrerpolicy="no-referrer">` : ''}<div><a href="https://www.youtube.com/channel/${esc(d.id)}" target="_blank" rel="noopener">${esc(d.name)}</a><small class="upd"></small></div></div>`;
      const extra = isLikes
        ? `<div class="vcount watch-n"></div><div class="muted">${d.isLive ? 'watching now' : 'watching now (shows while live)'}</div><div class="vcount views-n"></div><div class="muted">views</div>`
        : `<div class="vcount views-n"></div><div class="muted">total views, exact</div>`;
      out.innerHTML = `<div class="live">${head}<div class="count main-n"></div><div class="muted">${isLikes ? (d.likes == null ? 'likes, estimated (the creator hides them)' : 'likes') : d.exact ? 'subscribers, exact' : 'subscribers, rounded by YouTube'}</div><div class="goal-line"></div>${extra}</div>`;
      card.querySelector('.ctr-link').innerHTML = `<div class="card" style="margin:0"><h3>Stream overlay link</h3><div class="ask"><input class="ov-url" type="text" readonly aria-label="Overlay link"><button type="button" class="ov-copy">Copy link</button></div>
        <p class="muted">OBS or Streamlabs: <b>Sources → + → Browser</b>, paste the link, width <b>900</b>, height <b>250</b>.</p>
        <div class="ov-prev"><iframe title="Overlay preview"></iframe></div></div>`;
      card.querySelector('.ov-copy').addEventListener('click', (e) => {
        const b = e.currentTarget;
        navigator.clipboard.writeText(card.querySelector('.ov-url').value).then(() => { b.textContent = 'Copied'; setTimeout(() => { b.textContent = 'Copy link'; }, 2000); }, () => { card.querySelector('.ov-url').select(); b.textContent = 'Press Ctrl+C'; });
      });
      ov.hidden = false;
      overlayUrl();
    }
    const main = isLikes ? d.likes ?? d.likesEstimate : d.subscribers;
    tween(out.querySelector('.main-n'), st.last.main, main);
    tween(out.querySelector('.views-n'), st.last.views, d.views);
    if (isLikes) { const w = out.querySelector('.watch-n'); if (d.watching == null) w.textContent = '—'; else tween(w, st.last.watching, d.watching); }
    st.last = { main, views: d.views, watching: d.watching };
    st.at = Date.now();
    drawGoal();
  }

  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const link = await resolveQuery(input, isLikes ? 'video' : 'channel');
    if (!link) return;
    clearInterval(st.timer);
    // The "Updated N s ago" line only needs a clock once this counter is in use.
    st.clock ||= setInterval(() => { const u = card.querySelector('.upd'); if (st.at && u) u.textContent = `Updated ${Math.round((Date.now() - st.at) / 1000)} s ago · every ${isLikes ? 30 : 60} s`; }, 1000);
    Object.assign(st, { link, last: {}, at: 0, d: null });
    ov.hidden = true;
    card.querySelector('.ctr-link').innerHTML = '';
    busy(form, out, 'Connecting…', async () => {
      await tick();
      st.timer = setInterval(() => tick().catch(() => {}), isLikes ? 30000 : 60000);
    });
  });
  ov.addEventListener('change', overlayUrl);
  ov.addEventListener('input', (e) => { if (e.target.dataset.o === 'goal') overlayUrl(); });
}
document.querySelectorAll('.ctr').forEach(setupCounter);

// ---------- calculator ----------
const n0 = (id) => Math.max(0, Number($(id).value) || 0);
function calc() {
  const views = n0('c-views'), share = Math.min(100, n0('c-short')) / 100;
  const long = views * (1 - share), short = views * share;
  const month = (long / 1000) * n0('c-rpm') + (short / 1000) * n0('c-srpm');
  const typical = n0('c-typical');
  // Sponsors usually pay per 1,000 expected views of one integration: roughly $10 (low) to $30 (typical) to $50 (premium niches).
  const spon = (cpm) => (typical / 1000) * cpm;
  $('calc-out').innerHTML = `
    <div class="card"><h3>YouTube ad earnings</h3><div class="big">${money(month)} <small class="muted" style="font-size:16px">a month</small></div>
      <p class="muted">${money(month * 12)} a year · ${money(month / 30)} a day. Long videos ${money((long / 1000) * n0('c-rpm'))}, Shorts ${money((short / 1000) * n0('c-srpm'))}.</p>
      <div class="brow"><span>At $1 RPM</span><div class="track"><i style="width:${(1 / 6) * 100}%"></i></div><b>${money((long / 1000) * 1 + (short / 1000) * n0('c-srpm'))}</b></div>
      <div class="brow"><span>At $3 RPM</span><div class="track"><i style="width:50%"></i></div><b>${money((long / 1000) * 3 + (short / 1000) * n0('c-srpm'))}</b></div>
      <div class="brow"><span>At $6 RPM</span><div class="track"><i class="hot" style="width:100%"></i></div><b>${money((long / 1000) * 6 + (short / 1000) * n0('c-srpm'))}</b></div></div>
    <div class="card"><h3>What to charge a sponsor, per video</h3><div class="big">${money(spon(30))}</div>
      <p class="muted">Range ${money(spon(10))} (new to sponsors or a broad niche) to ${money(spon(50))} (tech, finance, software and other high-value niches), for a 60 to 90 second integration on a video that gets ${full(typical)} views. A dedicated video is usually priced 2 to 3 times higher.</p></div>
    <p class="muted">Estimates from typical industry rates. Real rates depend on niche, audience country and engagement.</p>`;
}
for (const id of ['c-views', 'c-short', 'c-rpm', 'c-srpm', 'c-typical']) $(id).addEventListener('input', calc);
$('calc-load').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const link = await resolveQuery($('calc-url'), 'channel');
  if (!link) return;
  busy($('calc-load'), $('calc-out'), 'Loading the channel…', async () => {
    const d = await api('/api/channel', { url: link });
    const m = d.summary;
    const lv = m.last30.longViews, sv = m.last30.shortViews;
    // Views on the last 30 days of uploads understate monthly views, so take the larger of that and the lifetime monthly average.
    const months = Math.max(1, (Date.now() - Date.parse(d.channel.created)) / 2.63e9);
    $('c-views').value = Math.round(Math.max(lv + sv, (d.stats.views || 0) / months));
    $('c-short').value = lv + sv ? Math.round((sv / (lv + sv)) * 100) : 0;
    $('c-typical').value = m.medianViewsLong || 0;
    calc();
    $('calc-out').insertAdjacentHTML('afterbegin', `<p class="note">Filled in from ${esc(d.channel.name)}. Change any number to see what if.</p>`);
  });
});

// ---------- start ----------
// Phones get a floating tab bar at the bottom: a copy of the header's tabs, placed outside the header so its glass blurs the page behind it.
{ const bar = document.querySelector('.tabs').cloneNode(true); bar.className = 'tabbar'; bar.setAttribute('aria-label', 'Sections'); document.body.append(bar); }
// Light / dark. By default the site follows the device; picking the device's own look
// goes back to following it. The choice is remembered only in this browser.
const deviceDark = matchMedia('(prefers-color-scheme: dark)');
const shownTheme = () => document.documentElement.dataset.theme || (deviceDark.matches ? 'dark' : 'light');
function paintThemeButtons() {
  document.querySelectorAll('[data-mode-set]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.modeSet === shownTheme())));
}
function setTheme(m) {
  const device = deviceDark.matches ? 'dark' : 'light';
  if (m === device) {
    delete document.documentElement.dataset.theme;
    try { localStorage.removeItem('ytt-theme'); } catch {}
  } else {
    document.documentElement.dataset.theme = m;
    try { localStorage.setItem('ytt-theme', m); } catch {}
  }
  paintThemeButtons();
}
document.querySelectorAll('[data-mode-set]').forEach((b) => b.addEventListener('click', () => setTheme(b.dataset.modeSet)));
deviceDark.addEventListener('change', paintThemeButtons);
paintThemeButtons();
// ----- Liquid glass: a lens filter per surface that bends the page behind it -----
// Only Chrome-based browsers apply SVG filters to what's behind an element; others keep the Clear look.
const liquid = (() => {
  const ua = navigator.userAgent;
  const ok = /Chrome\/|Edg\//.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua); // iPhone browsers all use Safari's engine
  // Bending is costly, so only the big glass pieces get a lens; small tiles and buttons keep the Clear look.
  const SEL = '.top,.tabbar,.ask,.grid-in,#o-form,.panel,.card:not(.panel .card):not(.ctr .card),.ctr,.lab .fields,.calc .fields,.vhead';
  const ns = 'http://www.w3.org/2000/svg';
  let defs, ro, mo, onScroll, n = 0, on = false, hashHooked = false;
  // The lens depends only on the size, so pieces of the same size share one filter.
  const sized = new WeakMap(), filters = new Map();
  // Displacement map: red pushes sideways, green up/down; 128 means "no bend". Strong near the edges, flat in the middle.
  function map(w, h, e) {
    const g = (id, x2, y2, horiz) => `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="${x2}" y2="${y2}">` +
      // eased curve: strongest right at the edge, fading smoothly to no bend
      (() => { const L = horiz ? w : h, k = e / L, pts = []; for (let i = 0; i <= 6; i++) { const t = i / 6, d = (1 - t) ** 2; pts.push([t * k, 128 + 90 * d]); pts.unshift; } const out = pts.slice(); for (let i = 6; i >= 0; i--) { const t = i / 6, d = (1 - t) ** 2; out.push([1 - t * k, 128 - 90 * d]); } return out.map(([o, v]) => [o, Math.round(v)]); })().map(([o, v]) => `<stop offset="${Math.max(0, Math.min(1, o))}" stop-color="rgb(${horiz ? v : 0},${horiz ? 0 : v},0)"/>`).join('') + '</linearGradient>';
    const svg = `<svg xmlns="${ns}" width="${w}" height="${h}"><defs>${g('r', w, 0, true)}${g('g', 0, h, false)}</defs><rect width="${w}" height="${h}" fill="url(#r)"/><rect width="${w}" height="${h}" fill="url(#g)" style="mix-blend-mode:screen"/></svg>`;
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }
  function filterFor(w, h) {
    const key = w + 'x' + h;
    let id = filters.get(key);
    if (id) return id;
    id = 'lq' + (++n); filters.set(key, id);
    const edge = Math.min(44, w / 3, h / 2.4);
    const scale = Math.min(34, Math.max(10, Math.min(w, h) * 0.22));
    const f = document.createElementNS(ns, 'filter'); f.id = id; defs.append(f);
    f.setAttribute('x', '0'); f.setAttribute('y', '0'); f.setAttribute('width', w); f.setAttribute('height', h);
    f.setAttribute('filterUnits', 'userSpaceOnUse'); f.setAttribute('color-interpolation-filters', 'sRGB');
    f.innerHTML = `<feImage href="${map(w, h, edge)}" x="0" y="0" width="${w}" height="${h}" preserveAspectRatio="none" result="m0"/><feGaussianBlur in="m0" stdDeviation="2" result="m"/>` +
      `<feDisplacementMap in="SourceGraphic" in2="m" scale="${scale}" xChannelSelector="R" yChannelSelector="G"/>`;
    return id;
  }
  function lens(el, r = el.getBoundingClientRect()) {
    if (!r.width && !r.height) return; // hidden (another tab): keep its lens for when it shows again
    const w = Math.max(8, Math.round(r.width / 4) * 4), h = Math.max(8, Math.round(r.height / 4) * 4);
    const id = filterFor(w, h);
    if (sized.get(el) === id) return;
    sized.set(el, id);
    const v = `url(#${id}) blur(0.6px) saturate(160%)`;
    el.style.backdropFilter = v; el.style.webkitBackdropFilter = v;
    el.classList.add('lq-on');
  }
  // Read every size first, then write, so the page is laid out once rather than once per piece.
  function batch(els) { const rs = els.map((el) => el.getBoundingClientRect()); els.forEach((el, i) => lens(el, rs[i])); }
  function all() {
    const els = [...document.querySelectorAll(SEL)].filter((el) => el.offsetParent || getComputedStyle(el).position === 'fixed');
    batch(els); els.forEach((el) => ro.observe(el));
    // Drop filters no piece on the page uses any more (results that were replaced).
    const used = new Set([...document.querySelectorAll('.lq-on')].map((el) => sized.get(el)));
    for (const [key, id] of filters) if (!used.has(id)) { filters.delete(key); defs.querySelector('#' + id)?.remove(); }
  }
  return {
    ok,
    start() {
      if (!ok || on) return; on = true;
      defs = document.createElementNS(ns, 'svg'); defs.id = 'lq-defs'; defs.setAttribute('aria-hidden', 'true'); document.body.append(defs);
      ro = new ResizeObserver((items) => on && batch(items.map((i) => i.target)));
      // Look for new glass pieces only when results appear, not on every tiny text update.
      let t; mo = new MutationObserver((list) => {
        if (!list.some((m) => [...m.addedNodes].some((n) => n.nodeType === 1 && (n.matches?.(SEL) || n.querySelector?.(SEL))))) return;
        clearTimeout(t); t = setTimeout(() => on && all(), 250);
      });
      mo.observe(document.querySelector('main'), { childList: true, subtree: true });
      // Pause the bending while scrolling (it has to be redrawn every frame), and bring it back when scrolling stops.
      let st; onScroll = () => { document.documentElement.classList.add('lq-moving'); clearTimeout(st); st = setTimeout(() => document.documentElement.classList.remove('lq-moving'), 180); };
      addEventListener('scroll', onScroll, { passive: true });
      if (!hashHooked) { hashHooked = true; addEventListener('hashchange', () => setTimeout(() => on && all(), 50)); } // once, however often Liquid is switched on
      all();
    },
    stop() {
      if (!on) return; on = false; ro.disconnect(); mo.disconnect(); defs.remove(); filters.clear();
      removeEventListener('scroll', onScroll); document.documentElement.classList.remove('lq-moving');
      document.querySelectorAll('.lq-on').forEach((el) => { el.style.backdropFilter = ''; el.style.webkitBackdropFilter = ''; el.classList.remove('lq-on'); });
    },
  };
})();

// Glass style: Clear (default), Frosted, Tinted or Solid. Remembered only in this browser.
// Liquid is switched off for now: to bring it back, add <option value="liquid">Liquid</option> to #glass-style
// and 'liquid' to the allowed list in index.html's head script. Its code below is kept as is.
{ const pick = $('glass-style');
  try { if (localStorage.getItem('ytt-glass') === 'liquid') localStorage.removeItem('ytt-glass'); } catch {}
  pick.value = document.documentElement.dataset.glass || 'clear';
  if (pick.value === 'liquid') liquid.start();
  const use = (g) => { pick.value = g; document.documentElement.dataset.glass = g; g === 'liquid' ? liquid.start() : liquid.stop(); };
  pick.addEventListener('change', () => {
    const g = pick.value;
    use(g);
    // Picking Liquid by hand means "keep it", even on a device where it was switched off for being slow.
    try { g === 'liquid' ? localStorage.setItem('ytt-glass-keep', '1') : localStorage.removeItem('ytt-glass-keep'); g === 'clear' ? localStorage.removeItem('ytt-glass') : localStorage.setItem('ytt-glass', g); /* Clear is the default, so it isn't stored */ } catch {}
  });
  // Lag guard: watch the frame rate while the visitor scrolls. If Liquid can't stay smooth on this device,
  // switch to Clear (looks almost the same, much lighter) and remember it for this browser only.
  let kept = false; try { kept = localStorage.getItem('ytt-glass-keep') === '1'; } catch {}
  if (liquid.ok && pick.value === 'liquid' && !kept) {
    let frames = 0, slow = 0, last = 0, raf = 0, idle;
    const tick = (t) => { if (last) { frames++; if (t - last > 28) slow++; } last = t; raf = requestAnimationFrame(tick); };
    const done = () => { removeEventListener('scroll', watch); cancelAnimationFrame(raf); };
    const watch = () => {
      if (!raf) raf = requestAnimationFrame(tick);
      clearTimeout(idle); idle = setTimeout(() => { cancelAnimationFrame(raf); raf = 0; last = 0;
        if (frames >= 90) { if (slow / frames > 0.3 && pick.value === 'liquid') { use('clear'); try { localStorage.setItem('ytt-glass', 'clear'); } catch {} } done(); }
      }, 200);
    };
    addEventListener('scroll', watch, { passive: true });
  } }
// ---------- frame grabber: full-resolution stills from your own video ----------
// Everything happens in the browser: the file is played from the device and never uploaded.
{
  const vid = $('fg-video'), seek = $('fg-seek');
  let url = null, base = 'frame', fps = null, gaps = [], dragging = false, lastMedia = null;
  const shots = [];
  const fmtT = (t) => { t = Math.max(0, t || 0); const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), x = (t % 60).toFixed(2).padStart(5, '0'); return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + x; };
  const resName = (w, h) => { const p = Math.min(w, h); return p >= 4320 ? '8K' : p >= 2160 ? '4K' : p >= 1440 ? '1440p' : p >= 1080 ? '1080p' : p >= 720 ? '720p' : p + 'p'; };
  const show = () => { $('fg-work').hidden = !url; $('fg-drop').hidden = !!url; };
  function open(file) {
    if (!file) return;
    if (!(file.type || '').startsWith('video/') && !/\.(mp4|m4v|mov|webm|mkv|avi|ogv)$/i.test(file.name)) { alert('That isn’t a video file. Pick an MP4, MOV, WebM or MKV.'); return; }
    if (url) URL.revokeObjectURL(url);
    url = URL.createObjectURL(file); base = file.name.replace(/\.[^.]+$/, '').replace(/[^\w.-]+/g, '-').slice(0, 60) || 'frame';
    fps = null; gaps = []; lastMedia = null; scanRun++;
    $('fg-suggest').textContent = 'Suggest the best frames'; delete $('fg-suggest').dataset.scanning;
    $('fg-sugg').innerHTML = '<p class="muted">Scans the whole video and picks the sharpest, clearest, most colourful moments, spread across the video. Runs on your device.</p>';
    $('fg-name').textContent = file.name; $('fg-meta').textContent = 'Opening…';
    vid.src = url; show();
  }
  vid.addEventListener('loadedmetadata', () => {
    const w = vid.videoWidth, h = vid.videoHeight;
    $('fg-meta').textContent = w ? ` · ${w}×${h} (${resName(w, h)}) · ${fmtT(vid.duration).replace(/\.\d+$/, '')}` : ' · no picture track found';
    $('fg-dur').textContent = fmtT(vid.duration); vid.currentTime = 0; tick();
  });
  vid.addEventListener('error', () => { $('fg-meta').textContent = ' · your browser can’t play this file. Export it as MP4 (H.264) and try again.'; });
  // Frame rate: measured from the frames the browser actually shows while playing (for exact frame steps).
  const onFrame = (now, md) => {
    if (lastMedia != null && md.mediaTime > lastMedia) { gaps.push(md.mediaTime - lastMedia); if (gaps.length > 40) gaps.shift(); const g = median(gaps); if (g) { const raw = 1 / g; fps = [23.976, 24, 25, 29.97, 30, 48, 50, 59.94, 60, 90, 100, 119.88, 120].reduce((b, x) => (Math.abs(x - raw) < Math.abs(b - raw) ? x : b)); } }
    lastMedia = md.mediaTime; tick();
    if (!vid.paused) vid.requestVideoFrameCallback(onFrame);
  };
  vid.addEventListener('play', () => { $('fg-play').textContent = 'Pause'; lastMedia = null; if (vid.requestVideoFrameCallback) vid.requestVideoFrameCallback(onFrame); });
  vid.addEventListener('pause', () => { $('fg-play').textContent = 'Play'; tick(); });
  function tick() {
    $('fg-cur').textContent = fmtT(vid.currentTime) + (fps ? ` · ${Math.round(fps * 100) / 100} fps` : '');
    if (!dragging && vid.duration) seek.value = Math.round((vid.currentTime / vid.duration) * 1000);
  }
  vid.addEventListener('timeupdate', tick); vid.addEventListener('seeked', tick);
  seek.addEventListener('input', () => { dragging = true; if (vid.duration) vid.currentTime = (seek.value / 1000) * vid.duration; $('fg-cur').textContent = fmtT(vid.currentTime); });
  seek.addEventListener('change', () => { dragging = false; });
  const go = (t) => { vid.pause(); if (vid.duration) vid.currentTime = Math.min(Math.max(0, t), Math.max(0, vid.duration - 0.001)); };
  const frame = (n) => go(vid.currentTime + n / (fps || 30));
  $('fg-play').addEventListener('click', () => (vid.paused ? vid.play() : vid.pause()));
  document.addEventListener('click', (e) => {
    const s = e.target.closest('[data-fg-step]'); if (s) go(vid.currentTime + Number(s.dataset.fgStep));
    const f = e.target.closest('[data-fg-frame]'); if (f) frame(Number(f.dataset.fgFrame));
  });
  // Grab: draw the decoded frame at the video's own size (or 1280×720 for YouTube), then save.
  async function snap() {
    if (!vid.videoWidth) return;
    if (vid.seeking) await new Promise((r) => vid.addEventListener('seeked', r, { once: true }));
    const fmt = $('fg-fmt').value, W = vid.videoWidth, H = vid.videoHeight;
    const c = document.createElement('canvas'), g = c.getContext('2d');
    if (fmt === 'yt') { // fill 16:9, cropping the middle if the video has another shape
      c.width = 1280; c.height = 720; const r = Math.max(1280 / W, 720 / H), w = W * r, h = H * r;
      g.imageSmoothingQuality = 'high'; g.drawImage(vid, (1280 - w) / 2, (720 - h) / 2, w, h);
    } else { c.width = W; c.height = H; g.drawImage(vid, 0, 0, W, H); }
    const type = fmt === 'png' ? 'image/png' : 'image/jpeg';
    const blob = await new Promise((r) => c.toBlob(r, type, fmt === 'png' ? undefined : 0.95));
    if (!blob) { alert('Couldn’t save that frame. Try a smaller size.'); return; }
    shots.unshift({ blob, url: URL.createObjectURL(blob), w: c.width, h: c.height, t: vid.currentTime, ext: fmt === 'png' ? 'png' : 'jpg' });
    drawShots();
    const b = $('fg-snap'); b.textContent = 'Grabbed ✓'; setTimeout(() => { b.textContent = 'Grab this frame'; }, 1200);
  }
  $('fg-snap').addEventListener('click', snap);
  const fileName = (x) => `${base}-${fmtT(x.t).replace(/:/g, 'm').replace('.', 's')}-${x.w}x${x.h}.${x.ext}`;
  function drawShots() {
    $('fg-shots-card').hidden = !shots.length;
    $('fg-shots').innerHTML = shots.map((x, i) => `<div class="fg-shot"><img src="${x.url}" alt="Frame at ${fmtT(x.t)}">
      <div class="fg-cap"><b>${fmtT(x.t)}</b><span class="muted">${x.w}×${x.h} · ${x.ext.toUpperCase()} · ${x.blob.size > 1048576 ? (x.blob.size / 1048576).toFixed(1) + ' MB' : Math.round(x.blob.size / 1024) + ' KB'}</span></div>
      <div class="fg-acts"><a class="copy" href="${x.url}" download="${esc(fileName(x))}">Download</a><button type="button" class="copy" data-fg-lab="${i}">Use in Thumbnail lab</button><button type="button" class="copy" data-fg-go="${i}">Go to frame</button><button type="button" class="copy" data-fg-del="${i}" aria-label="Remove">${ic('x')}</button></div></div>`).join('');
  }
  $('fg-shots').addEventListener('click', (e) => {
    const d = e.target.closest('[data-fg-del]'); if (d) { const [x] = shots.splice(+d.dataset.fgDel, 1); URL.revokeObjectURL(x.url); drawShots(); return; }
    const g = e.target.closest('[data-fg-go]'); if (g) { go(shots[+g.dataset.fgGo].t); return; }
    const l = e.target.closest('[data-fg-lab]');
    if (l) { const x = shots[+l.dataset.fgLab], slot = lab.variants.findIndex((v) => !v.img); setImage(slot === -1 ? lab.active : slot, new File([x.blob], fileName(x), { type: x.blob.type })); location.hash = 'thumbnails'; }
  });
  $('fg-clear').addEventListener('click', () => { shots.splice(0).forEach((x) => URL.revokeObjectURL(x.url)); drawShots(); });
  $('fg-pick').addEventListener('click', () => $('fg-file').click());
  $('fg-other').addEventListener('click', () => $('fg-file').click());
  $('fg-file').addEventListener('change', (e) => { open(e.target.files[0]); e.target.value = ''; });
  const view = $('view-frames');
  view.addEventListener('dragover', (e) => { e.preventDefault(); $('fg-drop').classList.add('over'); });
  view.addEventListener('dragleave', (e) => { if (!view.contains(e.relatedTarget)) $('fg-drop').classList.remove('over'); });
  view.addEventListener('drop', (e) => { e.preventDefault(); $('fg-drop').classList.remove('over'); open(e.dataTransfer.files[0]); });
  // ---- Suggest the best frames: sample the video on a second, hidden player and score each moment ----
  // Score = sharpness (no motion blur), contrast, colour and good exposure, each ranked against the rest of
  // this video; black, washed-out and fade frames are skipped. The top picks are kept apart in time.
  let scanRun = 0;
  const seekOn = (v, t) => new Promise((r) => { const done = () => { v.removeEventListener('seeked', done); r(); }; v.addEventListener('seeked', done); v.currentTime = t; });
  function frameStats(v) {
    const W = 192, H = Math.max(2, Math.round((192 * v.videoHeight) / v.videoWidth)), c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(v, 0, 0, W, H);
    const d = g.getImageData(0, 0, W, H).data, n = W * H, L = new Float32Array(n);
    let sl = 0, srg = 0, syb = 0, srg2 = 0, syb2 = 0;
    for (let i = 0; i < n; i++) { const R = d[i * 4], G = d[i * 4 + 1], B = d[i * 4 + 2], l = (0.2126 * R + 0.7152 * G + 0.0722 * B) / 255; L[i] = l; sl += l; const rg = R - G, yb = 0.5 * (R + G) - B; srg += rg; syb += yb; srg2 += rg * rg; syb2 += yb * yb; }
    const mean = sl / n; let vv = 0; for (let i = 0; i < n; i++) vv += (L[i] - mean) ** 2;
    let lap = 0, lap2 = 0, m = 0; // Laplacian variance: high = sharp, low = blurry
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x, q = 4 * L[i] - L[i - 1] - L[i + 1] - L[i - W] - L[i + W]; lap += q; lap2 += q * q; m++; }
    const mrg = srg / n, myb = syb / n;
    return { bright: mean, contrast: Math.sqrt(vv / n), colour: Math.sqrt(srg2 / n - mrg * mrg + (syb2 / n - myb * myb)) + 0.3 * Math.sqrt(mrg * mrg + myb * myb), sharp: lap2 / m - (lap / m) ** 2, thumb: c.toDataURL('image/jpeg', 0.8) };
  }
  async function suggest() {
    if (!url || !vid.duration) return;
    const run = ++scanRun, out = $('fg-sugg'), btn = $('fg-suggest');
    const sv = document.createElement('video'); sv.muted = true; sv.playsInline = true; sv.preload = 'auto'; sv.src = url;
    await new Promise((r, j) => { sv.addEventListener('loadeddata', r, { once: true }); sv.addEventListener('error', j, { once: true }); }).catch(() => null);
    if (!sv.videoWidth) { out.innerHTML = '<p class="err">Couldn’t read this video for suggestions.</p>'; return; }
    const dur = sv.duration, N = Math.max(12, Math.min(90, Math.round(dur / 2))), pts = [];
    btn.textContent = 'Stop'; btn.dataset.scanning = '1';
    for (let k = 0; k < N; k++) {
      if (run !== scanRun) { sv.removeAttribute('src'); sv.load(); return; }
      const t = Math.min(dur - 0.05, (dur * (k + 0.5)) / N);
      await seekOn(sv, t);
      pts.push({ t, ...frameStats(sv) });
      out.innerHTML = `<p class="muted">Scanning… ${k + 1} of ${N} moments</p><div class="gbar"><i style="width:${((k + 1) / N) * 100}%"></i></div>`;
    }
    sv.removeAttribute('src'); sv.load();
    btn.textContent = 'Scan again'; delete btn.dataset.scanning;
    // rank each trait within this video (0..1), then combine; drop unusable frames
    const ok = pts.filter((p) => p.bright > 0.06 && p.bright < 0.94 && p.contrast > 0.04);
    if (!ok.length) { out.innerHTML = '<p class="note">Every sampled frame was too dark, too bright or too flat to suggest.</p>'; return; }
    const rank = (k) => { const s = ok.map((p) => p[k]).sort((a, b) => a - b); return (x) => s.length > 1 ? s.indexOf(x) / (s.length - 1) : 1; };
    const rs = rank('sharp'), rc = rank('contrast'), rk = rank('colour');
    ok.forEach((p) => { const exp = 1 - Math.min(1, Math.abs(p.bright - 0.5) / 0.4); p.score = Math.round(100 * (0.35 * rs(p.sharp) + 0.25 * rc(p.contrast) + 0.25 * rk(p.colour) + 0.15 * exp)); });
    const gap = dur / 12, picks = [];
    for (const p of [...ok].sort((a, b) => b.score - a.score)) { if (picks.every((q) => Math.abs(q.t - p.t) >= gap)) picks.push(p); if (picks.length === 6) break; }
    // keep weak picks only when there's nothing better (at least 3 shown)
    const top = picks[0]?.score || 0; while (picks.length > 3 && picks[picks.length - 1].score < Math.min(50, top - 30)) picks.pop();
    const why = (p) => [rs(p.sharp) > 0.7 ? 'sharp' : '', rc(p.contrast) > 0.7 ? 'punchy contrast' : '', rk(p.colour) > 0.7 ? 'colourful' : '', Math.abs(p.bright - 0.5) < 0.15 ? 'well lit' : ''].filter(Boolean).join(', ') || 'balanced';
    out.innerHTML = `<div class="fg-shots">${picks.map((p, i) => `<div class="fg-shot"><img src="${p.thumb}" alt="Suggested frame at ${fmtT(p.t)}">
      <div class="fg-cap"><b>#${i + 1} · ${fmtT(p.t)}</b><span class="muted">score ${p.score} · ${why(p)}</span></div>
      <div class="fg-acts"><button type="button" class="copy" data-fg-sgo="${p.t}">Go to frame</button><button type="button" class="copy" data-fg-sgrab="${p.t}">Grab</button></div></div>`).join('')}</div>
      <p class="muted">Picked from ${pts.length} moments across the video. Step a few frames either side to find the exact expression you want; faces and text aren’t judged, so you’re the final pick.</p>`;
  }
  $('fg-suggest').addEventListener('click', () => { if ($('fg-suggest').dataset.scanning) { scanRun++; $('fg-suggest').textContent = 'Suggest the best frames'; delete $('fg-suggest').dataset.scanning; $('fg-sugg').innerHTML = '<p class="muted">Stopped.</p>'; } else suggest(); });
  $('fg-sugg').addEventListener('click', async (e) => {
    const g = e.target.closest('[data-fg-sgo]'); if (g) { go(+g.dataset.fgSgo); vid.scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
    const s2 = e.target.closest('[data-fg-sgrab]'); if (s2) { go(+s2.dataset.fgSgrab); await new Promise((r) => setTimeout(r, 30)); await snap(); $('fg-shots-card').scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }
  });
  // Keys, only on this tab and not while typing.
  addEventListener('keydown', (e) => {
    if (view.hidden || !url || e.target.closest('input:not([type=range]),textarea,select') || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === ' ') { e.preventDefault(); vid.paused ? vid.play() : vid.pause(); }
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); const dir = e.key === 'ArrowLeft' ? -1 : 1; e.shiftKey ? go(vid.currentTime + 5 * dir) : frame(dir); }
    else if (e.key === 's' || e.key === 'S') { e.preventDefault(); snap(); }
  });
}
// ---------- transcript: what's said in a video ----------
// Every language Whisper understands; names are shown in the visitor's own language.
const WHISPER_LANGS = 'en zh es hi ar bn pt ru ja de fr ur id tr ko it vi pl uk nl th fa ta te mr gu kn ml pa ms tl fil sw he el cs ro hu sv da fi no nn sk bg hr sr bs sl lt lv et mk sq hy ka az kk uz tg tk mn ne si km lo my am so ha yo sn ln mg af ca eu gl cy ga mt is fo lb oc br la sa yi ps sd as bo tt ba be ht haw mi jw su yue'.split(' ').filter((c) => c !== 'fil' && c !== 'ga');
{ const sel = document.getElementById('tr-lang'); let dn = null; try { dn = new Intl.DisplayNames([navigator.language || 'en'], { type: 'language' }); } catch {}
  WHISPER_LANGS.map((c) => [c, (dn && dn.of(c === 'jw' ? 'jv' : c)) || c]).sort((a, b) => a[1].localeCompare(b[1])).forEach(([c, n]) => sel.insertAdjacentHTML('beforeend', `<option value="${c}">${n}</option>`)); }
const TR_FORMATS = [['txt', 'Plain text (.txt)'], ['times', 'Text with times (.txt)'], ['srt', 'Subtitles for YouTube and editors (.srt)'], ['vtt', 'Web subtitles (.vtt)'], ['lrc', 'Song lyrics with timing (.lrc)'], ['csv', 'Spreadsheet (.csv)'], ['json', 'For apps and developers (.json)']];
// The browser decodes the file's sound, turns it into small 16 kHz mono pieces of about 30 seconds (cut at
// quiet moments so words aren't split), and the site's server transcribes each piece with Whisper.
{
  let run = 0, result = null, fileBase = 'transcript', fileUrl = null, lastDetected = null, lastUnsure = false, lastSkipped = 0;
  // Sync lyrics: optional song title and artist, for LRC headers, file names and the transcriber's hint
  const songInfo = () => ({ title: $('tr-title').value.trim(), artist: $('tr-artist').value.trim() });
  const lrcHead = () => { const { title, artist } = result?.ly ? songInfo() : {}; return [`[ti:${title || fileBase.replace(/[-_]+/g, ' ')}]`, ...(artist ? [`[ar:${artist}]`] : []), '[by:YT Tools lyrics sync]']; };
  const dlBase = () => { if (!result?.ly) return fileBase; const { title, artist } = songInfo(), n = [artist, title].filter(Boolean).join(' - '); return n ? n.replace(/[\\/:*?"<>|]+/g, '').replace(/\s+/g, ' ').trim().slice(0, 80) : fileBase; };
  const out = $('tr-out');
  const stamp = (t, srt = false) => { t = Math.max(0, t); const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), x = Math.floor(t % 60), ms = Math.round((t % 1) * 1000);
    return srt ? `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')},${String(ms).padStart(3, '0')}` : (h ? `${h}:${String(m).padStart(2, '0')}` : m) + ':' + String(x).padStart(2, '0'); };
  function wav(samples, rate) { // 16-bit PCM WAV
    const b = new ArrayBuffer(44 + samples.length * 2), v = new DataView(b), w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
    w(0, 'RIFF'); v.setUint32(4, 36 + samples.length * 2, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, samples.length * 2, true);
    for (let i = 0; i < samples.length; i++) { const x = Math.max(-1, Math.min(1, samples[i])); v.setInt16(44 + i * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true); }
    return new Blob([b], { type: 'audio/wav' });
  }
  // Cut points about every 30 s, moved to the quietest half-second between 22 and 30 s.
  function cuts(data, rate) {
    const out = [0], win = rate / 2;
    let start = 0;
    while (data.length - start > rate * 30) {
      let best = start + rate * 30, bestE = Infinity;
      for (let p = start + rate * 22; p + win < start + rate * 30; p += win / 2) { let e = 0; for (let i = p; i < p + win; i += 8) e += data[i] * data[i]; if (e < bestE) { bestE = e; best = p + win / 2; } }
      start = Math.round(best); out.push(start);
    }
    out.push(data.length); return out;
  }
  // Whisper quirk: the first word after a pause often gets a start time that stretches back over the silence
  // (its end time is right). If a word lasts far longer than a word that size can, start it just before its end.
  // Long notes: a word held for seconds looks like a stretched start. If someone is singing during the stretch (the voice
  // band clearly above the quietest moments around it), it's a held note and keeps its start.
  function sungThrough(d, rate, a, b, words) {
    const step = Math.round(rate * 0.05), lv = (t0, t1) => { const o = []; for (let i = Math.max(0, Math.round(t0 * rate)); i + step <= Math.min(d.length, Math.round(t1 * rate)); i += step) { let e = 0; for (let j = i; j < i + step; j += 2) e += d[j] * d[j]; o.push(10 * Math.log10(e / (step / 2) + 1e-10)); } return o; };
    const q = (arr, p) => { const x = [...arr].sort((m, n) => m - n); return x[Math.floor((x.length - 1) * p)]; };
    const gap = lv(a, b), near = lv(a - 6, b + 6); if (gap.length < 3 || near.length < 10) return false;
    // the level of clearly sung short words nearby, and of the music on its own (the quietest moments nearby)
    const sung = words.filter(([s0, e0]) => e0 - s0 < 0.9 && Math.abs(s0 - a) < 10).flatMap(([s0, e0]) => lv(s0, e0));
    const floor = q(near, 0.15), voice = sung.length >= 4 ? q(sung, 0.5) : floor + 10;
    return q(gap, 0.5) > (floor + voice) / 2 && q(gap, 0.5) - floor > 1.5; // closer to singing than to the music alone
  }
  function fixStart(word, start, end) {
    // a character of Japanese, Chinese, Thai… is a whole syllable, so it counts as about three letters
    const plain = word.replace(/[^\p{L}\p{N}]/gu, ''), syl = (plain.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/gu) || []).length;
    const chars = plain.length + syl * 2 || 1, longest = Math.max(0.4, chars * 0.13);
    return end - start > longest ? end - Math.min(0.55, Math.max(0.18, chars * 0.08)) : start;
  }
  // Rebuild lines from word timings so each line starts exactly when it's said: break at the end of a sentence,
  // at a pause, or when a line gets long (subtitle length). Songs break on the singer's pauses and commas.
  function lines(words, off) {
    const songMode = song(), maxLen = songMode ? 48 : 42, maxDur = songMode ? 8 : 6, gapBreak = songMode ? 0.35 : 0.6;
    const out = []; let cur = [];
    const flush = () => { if (!cur.length) return; const text = cur.map((w) => w[0]).join('').replace(/\s+/g, ' ').trim(); if (text) out.push({ start: cur[0][1] + off, end: cur[cur.length - 1][2] + off, text }); cur = []; };
    words.forEach((w, i) => {
      const listNo = /^\d+[.)]$/.test(w[0].trim()); // "1." "2)" start a new line rather than ending one
      if (listNo) flush();
      const prev = cur[cur.length - 1];
      // words left before this sentence ends: don't strand one or two of them on a line of their own
      let left = 0; for (let j = i; j < words.length; j++) { left++; const t = words[j][0].trim(); if (/[.!?…]["”’)]?$/.test(t) && !/^\d+[.)]$/.test(t)) break; if (j > i && /^\d+[.)]$/.test(t)) { left--; break; } }
      const len = cur.map((x) => x[0]).join('').trim().length;
      const tooLong = len + w[0].length > maxLen && !(left <= 2 && len + w[0].length <= maxLen + 18) && cur.length > 2;
      if (prev && (w[1] - prev[2] > gapBreak || tooLong || w[2] - cur[0][1] > maxDur)) flush();
      cur.push(w);
      if (!listNo && /[.!?…]["”’)]?$/.test(w[0].trim()) || (songMode && /,$/.test(w[0].trim()) && cur.length > 3)) flush();
    });
    flush();
    // tidy up: a line that's only a list number joins the next line; a one-word ending joins the line before
    const tidy = [];
    for (let i = 0; i < out.length; i++) {
      const l = out[i], nx = out[i + 1];
      if (/^\d+[.)]?$/.test(l.text) && nx && nx.start - l.end < 2.5) { out[i + 1] = { start: l.start, end: nx.end, text: l.text + ' ' + nx.text }; continue; }
      const last = tidy[tidy.length - 1];
      if (last && !/\s/.test(l.text) && !/[.!?…]$/.test(last.text) && l.start - last.end < 1 && (last.text + ' ' + l.text).length <= maxLen + 18) { last.text += ' ' + l.text; last.end = l.end; continue; }
      tidy.push(l);
    }
    return tidy;
  }
  // Decode-side clean-up for each kind of audio (see "What's in it").
  async function render(audio, k) {
    const rate = 16000;
    const off = new OfflineAudioContext(1, Math.ceil(audio.duration * rate), rate);
    const src = off.createBufferSource(); src.buffer = audio;
    if (k === 'hiband') { const hp = off.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 3900; hp.Q.value = 0.7; const hp2 = off.createBiquadFilter(); hp2.type = 'highpass'; hp2.frequency.value = 3900; hp2.Q.value = 0.7; src.connect(hp); hp.connect(hp2); hp2.connect(off.destination); } // only the sound above ~4 kHz, for detection
    else if (k === 'song' || k === 'noisy') {
      // Vocal focus for songs and loud backgrounds: cut the bass and drums that mask voices and lift the voice band.
      // Transcribe page: no squashing (it raised the music with the voice, and louder audio transcribed worse).
      const hp = off.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 120; hp.Q.value = 0.7;
      const hp2 = off.createBiquadFilter(); hp2.type = 'highpass'; hp2.frequency.value = 120; hp2.Q.value = 0.7;
      const lp = off.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 7000; lp.Q.value = 0.7;
      const presence = off.createBiquadFilter(); presence.type = 'peaking'; presence.frequency.value = 2500; presence.Q.value = 0.9; presence.gain.value = 4;
      if (k === 'song') {
        // Lyrics sync: also even out loud and quiet parts. Tested on 60+ songs (held notes, soft lines), this placed lines
        // best here, even though plain transcription (Transcribe page) did better without it.
        const comp = off.createDynamicsCompressor(); comp.threshold.value = -38; comp.knee.value = 12; comp.ratio.value = 6; comp.attack.value = 0.005; comp.release.value = 0.2;
        const gain = off.createGain(); gain.gain.value = 2.2;
        src.connect(hp); hp.connect(hp2); hp2.connect(presence); presence.connect(lp); lp.connect(comp); comp.connect(gain); gain.connect(off.destination);
      } else { src.connect(hp); hp.connect(hp2); hp2.connect(presence); presence.connect(lp); lp.connect(off.destination); }
    } else if (k === 'quiet' || k === 'phone') {
      // Lift soft or uneven speech: even out the level and bring quiet parts up (phone audio also loses its rumble).
      const hp = off.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = k === 'phone' ? 150 : 80;
      const comp = off.createDynamicsCompressor(); comp.threshold.value = k === 'quiet' ? -45 : -35; comp.knee.value = 10; comp.ratio.value = k === 'quiet' ? 8 : 5; comp.attack.value = 0.004; comp.release.value = 0.25;
      const gain = off.createGain(); gain.gain.value = k === 'quiet' ? 3 : 2;
      src.connect(hp); hp.connect(comp); comp.connect(gain); gain.connect(off.destination);
    } else src.connect(off.destination);
    src.start();
    return (await off.startRendering()).getChannelData(0);
  }
  // "Detect it for me": look at the sound itself. Loudness in 50 ms steps gives the voice level (the loud end) and
  // the background (the quiet end); how much sound is above 3.6 kHz tells a phone line apart from a normal recording.
  function detectKind(d, hb, rate) {
    const step = Math.round(rate * 0.05), lv = [];
    for (let i = 0; i + step <= d.length; i += step) { let e = 0; for (let j = i; j < i + step; j += 2) e += d[j] * d[j]; lv.push(10 * Math.log10(e / (step / 2) + 1e-10)); }
    if (lv.length < 20) return 'talk';
    const sorted = [...lv].sort((a, b) => a - b), q = (p) => sorted[Math.floor((sorted.length - 1) * p)];
    const voice = q(0.9), floor = q(0.15), gap = voice - floor;
    let hi = 0, all = 0; for (let i = 0; i < d.length; i += 3) { all += d[i] * d[i]; hi += hb[i] * hb[i]; }
    const hiShare = hi / (all + 1e-12); // phone lines carry almost nothing above 3.4 kHz
    if (voice < -34) return 'quiet';
    if (floor > -42 && gap < 16) return 'noisy';
    if (hiShare < 0.008) return 'phone';
    return 'talk';
  }
  async function go(file) {
    if (!file) return;
    if (lyricsTask()) { lastSong = file.name; dropHint(file.name); }
    const cleaned = lyricsTask() ? cleanLyrics($('tr-lyrics').value) : null, lyricLines = cleaned ? cleaned.lines : null; lastSkipped = cleaned?.skipped || 0;
    if (lyricLines && !lyricLines.length) { out.innerHTML = '<p class="err">Paste the song’s lyrics first, one lyric line per line.</p>'; $('tr-lyrics').focus(); return; }
    if (fileUrl) URL.revokeObjectURL(fileUrl); fileUrl = URL.createObjectURL(file);
    const lyricLang = lyricLines ? langFromText(lyricLines.join(' ')) : null, lyricsPlain = lyricLines ? fold(lyricLines.join(' ')).replace(/[^\p{L}\p{N}' ]+/gu, ' ').replace(/\s+/g, ' ') : '';
    const lyricWords = lyricLines ? lyricLines.flatMap((l, i) => parseLyricLine(l).toks.map((t, k) => (k === 0 && i ? { ...t, sp: true } : t))) : null, heard = [];
    let detected = null; lastUnsure = false; const me = ++run; result = null; fileBase = file.name.replace(/\.[^.]+$/, '').replace(/[^\w.-]+/g, '-').slice(0, 60) || 'transcript';
    const status = (html) => { if (me === run) out.innerHTML = html; };
    status(`<p class="wait">Reading the sound from “${esc(file.name)}”…</p>`);
    let data, plainData, rate = 16000;
    try {
      const ac = new (window.AudioContext || window.webkitAudioContext)();
      const audio = await ac.decodeAudioData(await file.arrayBuffer()); ac.close?.();
      let k = kind();
      if (k === 'auto') { const plain = await render(audio, 'talk'); k = detectKind(plain, await render(audio, 'hiband'), rate); detected = k; data = k === 'talk' ? plain : await render(audio, k); }
      else data = await render(audio, k);
      plainData = k === 'song' ? await render(audio, 'talk') : data; // untouched levels, for spotting long notes
      // keep the original level (the transcriber did worse on audio made louder); only turn it down if it would clip
      if (k !== 'talk' && k !== 'interview' && k !== 'lesson') { let peak = 0; for (let i = 0; i < data.length; i += 2) peak = Math.max(peak, Math.abs(data[i])); if (peak > 0.98) { const g = 0.98 / peak; for (let i = 0; i < data.length; i++) data[i] *= g; } }
    } catch { status('<p class="err">Couldn’t read any sound from that file. Try an MP4, MOV, WebM, MP3, M4A or WAV file.</p>'); return; }
    const secs = data.length / rate, mins = secs / 60;
    if (mins > 120) { status('<p class="err">That’s over 2 hours of audio, more than the daily free allowance. Try a shorter file.</p>'); return; }
    const cp = cuts(plainData || data, rate), pieces = cp.length - 1, segs = []; let text = [], lang = null, bestProb = 0; const langs = new Set(), votes = {};
    const topVote = () => Object.entries(votes).sort((x, y) => y[1] - x[1])[0]?.[0];
    const lsel = $('tr-lang').value;
    for (let k = 0; k < pieces; k++) {
      if (me !== run) return;
      status(`<p class="muted">Transcribing ${stamp(secs)} of audio… piece ${k + 1} of ${pieces}</p><div class="gbar"><i style="width:${(k / pieces) * 100}%"></i></div><button type="button" class="ghost" data-tr-stop>Stop</button>`);
      const blob = wav(data.subarray(cp[k], cp[k + 1]), rate), off = cp[k] / rate;
      let r = null; const lp = lyricWords ? lyricPos(lyricWords, heard) : 0; // how far the lyrics have got (worked out once per piece)
      for (let tries = 0; tries < 2 && !r; tries++) {
        try {
          // Songs with lyrics: show Whisper the stretch of lyrics it's most likely hearing next (where the alignment so far reached).
          const hint = { interview: 'A conversation between people.', lesson: 'A tutorial explaining a topic step by step.' }[kind()] || '';
          const words = [hint, ...(lyricLines ? [songInfo().title, songInfo().artist] : [$('tr-words').value.trim()])].filter(Boolean).join(' '), prev = lyricWords ? (lp >= lyricWords.length ? '' : joinToks(lyricWords.slice(Math.max(0, lp - 3), lp + 55))) : text.length ? text[text.length - 1].slice(-220) : '';
          // With lyrics on Auto detect the language is never locked from the first piece (any mix of languages works);
          // it's set only when the lyrics' script points to one language.
          const open = !lsel && lyricLines && (lyricLang === 'mixed' || lyricLang === 'open' || !lyricLang);
          const mixed = lsel === 'mixed' || open, useLang = mixed ? '' : lsel || lyricLang || lang;
          const qs = new URLSearchParams({ mode: detected || kind(), ...(useLang ? { lang: useLang } : {}), ...($('tr-translate').checked ? { task: 'translate' } : {}), ...(words || prev ? { prompt: [words, prev].filter(Boolean).join('. ') } : {}) });
          const res = await fetch('/api/transcribe?' + qs, { method: 'POST', body: blob, headers: { 'content-type': 'audio/wav' } });
          const j = await res.json().catch(() => ({}));
          if (j.ok) r = j; else if (j.code === 'ai-quota' || j.code === 'visitor-limit' || tries) { status(`<p class="err">${esc(j.error || 'The transcription service didn’t answer.')}</p>${segs.length ? '<p class="muted">Here’s what was done before it stopped:</p>' : ''}`); if (lyricLines && heard.length) { const err = out.innerHTML; finishLyrics(lyricLines, heard, [...langs].join(','), secs, voiceRises(plainData || data, rate)); out.insertAdjacentHTML('afterbegin', err); return; } if (segs.length) finish(segs, text, [...langs].join(','), true); return; }
        } catch { if (tries) { status('<p class="err">Couldn’t reach the site. Check your connection and try again.</p>'); return; } }
      }
      // keep the language for the rest once a piece has enough words to be sure (an intro with a few unclear words can be misread)
      // Lock the language for the rest only when the transcriber is sure of it (at least 70%) and the piece has enough words;
      // loud music or a short intro can make a wrong guess. Otherwise keep a vote, weighted by how sure it was.
      const enough = r.text.trim().split(/\s+/).length >= 8 || [...r.text.replace(/\s/g, '')].length >= 20, prob = r.languageProb ?? 1;
      if (r.language) { votes[r.language] = (votes[r.language] || 0) + prob * (enough ? 2 : 1); bestProb = Math.max(bestProb, r.language === topVote() ? prob : 0); }
      if (!lang && enough && prob >= 0.7) lang = r.language;
      if (r.language) langs.add(r.language);
      const spans = r.segments.flatMap((x) => (x.words || []).map((w) => [w[1] + off, w[2] + off]));
      r.segments.forEach((x) => { if (x.words) x.words = x.words.map((w) => { const f = fixStart(w[0], w[1], w[2]); return [w[0], f !== w[1] && song() && sungThrough(plainData, rate, w[1] + off, f + off, spans) ? w[1] : f, w[2], f]; }); });
      if (r.segments.length) r.segments.forEach((x) => (x.words?.length ? lines(x.words, off) : [{ start: x.start + off, end: x.end + off, text: x.text.trim() }]).forEach((l) => segs.push(l)));
      else if (r.text.trim()) segs.push({ start: off, end: cp[k + 1] / rate, text: r.text.trim() });
      text.push(r.text.trim());
      // Over music the transcriber sometimes repeats words it just heard (often starting at exactly 0 s of a piece), or
      // leaves near-zero-length words: leave those out of the lyric matching.
      const recent = heard.slice(-12).map((h) => norm(h.w));
      // Lines the transcriber makes up over music with no words (its well-known filler), unless the lyrics really have them.
      const filler = (t) => { const n = fold(t).replace(/[^\p{L}\p{N}' ]+/gu, ' ').replace(/\s+/g, ' ').trim(); return FILLER.some((f) => n === f || (n.startsWith(f) && n.length < f.length + 12)) && !lyricsPlain.includes(n); };
      r.segments.filter((x) => !(lyricLines && filler(x.text || ''))).forEach((x) => (x.words || []).forEach((w, k) => {
        const word = w[0].trim(), tooShort = w[2] - w[1] < 0.05, echo = w[1] < 0.05 && k === 0 && recent.includes(norm(word));
        // a loop: the same word again at (nearly) the same moment as the one before can't really be sung
        const last = heard[heard.length - 1], stacked = last && norm(last.w) === norm(word) && Math.abs(w[1] + off - last.s) < 0.12;
        if (word && !tooShort && !echo && !stacked) heard.push({ w: word, s: w[1] + off, e: w[2] + off, sf: (w[3] ?? w[1]) + off });
      }));
    }
    lastDetected = detected;
    if (lyricLines) return finishLyrics(lyricLines, heard, [...langs].join(','), secs, voiceRises(plainData || data, rate));
    // Unsure? Say so: low confidence, or the same short line over and over (what the transcriber writes when it can't make out the audio).
    const sentences = text.join(' ').split(/[.!?。！？]+/).map((x) => x.trim().toLowerCase()).filter(Boolean), rep = {};
    sentences.forEach((x) => { if (x.length < 40) rep[x] = (rep[x] || 0) + 1; });
    const filler = Object.values(rep).some((n) => n >= 3 && n >= sentences.length / 2);
    lastUnsure = !$('tr-lang').value && (bestProb < 0.6 || filler);
    const shown = $('tr-lang').value === 'mixed' ? [...langs] : [lang || topVote()].filter(Boolean); // one language unless Mixed was picked
    finish(segs, text, shown.join(','), false);
  }
  // ---- lyrics sync: match the user's lyrics, word by word, to the words Whisper heard (with their times) ----
  // ---- lyric lines → tokens. Languages written without spaces (Japanese, Chinese, Thai…) are split per character,
  // so they can be matched and karaoke-timed character by character. Furigana: [漢字|かんじ] or 漢字《かんじ》.
  const NOSPACE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;
  let gidSeq = 0;
  const FILLER = ["we'll be right back", 'we will be right back', 'thank you', 'thank you for watching', 'thanks for watching', 'thank you so much for watching', 'please subscribe', 'subscribe to my channel', 'like and subscribe', "i'm sorry", 'subtitles by', 'subtitles by the amara org community', 'translated by', 'transcribed by', 'продолжение следует', 'спасибо за просмотр', 'ご視聴ありがとうございました', 'お疲れ様でした', '字幕由', '请不吝点赞 订阅 转发 打赏支持明镜与点点栏目', 'sous titrage', 'untertitel der amara org community', 'gracias por ver', 'obrigado por assistir', 'music', 'applause'];
  // Keep only what's sung: section labels ([Verse 1], [Chorus: Name]) are left out (furigana [漢字|かんじ] stays).
  function cleanLyrics(text) {
    const lines = text.replace(/\r/g, '').split('\n').map((l) => l.trim()).filter(Boolean);
    const out = lines.filter((l) => !/^[\[［][^\]］|｜\/]*[\]］]$/.test(l));
    return { lines: out, skipped: lines.length - out.length };
  }
  function parseLyricLine(raw) {
    const segs = []; const re = /[\[［]([^\]］|｜\/]+)[|｜\/]([^\]］]+)[\]］]|[｜|]?(\p{Script=Han}+)《([^》]+)》/gu; let last = 0, m;
    while ((m = re.exec(raw))) { if (m.index > last) segs.push({ text: raw.slice(last, m.index) }); segs.push({ text: m[1] || m[3], rd: (m[2] || m[4]).trim() }); last = re.lastIndex; }
    if (last < raw.length) segs.push({ text: raw.slice(last) });
    const toks = []; let gap = false;
    segs.forEach((sg) => {
      if (sg.rd) { const gid = ++gidSeq; [...sg.text].forEach((ch, k) => toks.push({ w: ch, sp: k === 0 && gap && toks.length > 0, gid, ...(k === 0 ? { rd: sg.rd, base: sg.text } : {}) })); gap = false; return; }
      sg.text.split(/(\s+)/).forEach((part) => {
        if (!part) return; if (/^\s+$/.test(part)) { gap = true; return; }
        let first = true;
        for (const chunk of part.split(/(?<=\p{L}-)(?=\p{L})/u).flatMap((seg) => seg.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]|[^\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]+/gu) || [])) { toks.push({ w: chunk, sp: first && gap && toks.length > 0 }); first = false; }
        gap = false;
      });
    });
    return { text: segs.map((x) => x.text).join('').replace(/\s+/g, ' ').trim(), toks };
  }
  // Join tokens back into text (spaces only where the lyrics had them). Furigana groups show their base once.
  const joinToks = (toks, ruby) => toks.map((t, i) => (i && t.sp ? ' ' : '') + (t.gid && !t.rd ? '' : t.rd ? (ruby ? `${t.base}(${t.rd})` : t.base) : t.w)).join('');
  // Whisper's words for those languages are split into characters too, sharing the word's time evenly.
  const expandHeard = (heard) => heard.flatMap((h) => { if (!NOSPACE.test(h.w)) return [h]; const ch = [...h.w.replace(/\s+/g, '')], step = (h.e - h.s) / Math.max(1, ch.length); return ch.map((c, k) => ({ w: c, s: h.s + k * step, e: h.s + (k + 1) * step })); });
  // The song's language from its lyrics' writing system, for scripts that point to one language.
  function langFromText(t) {
    // count letters per writing system (Japanese = kana plus the kanji used with them)
    const n = (re) => (t.match(re) || []).length, kana = n(/[\p{Script=Hiragana}\p{Script=Katakana}]/gu);
    const groups = [['ja', kana ? kana + n(/\p{Script=Han}/gu) : 0], ['zh', kana ? 0 : n(/\p{Script=Han}/gu)], ['ko', n(/\p{Script=Hangul}/gu)], ['th', n(/\p{Script=Thai}/gu)], ['lo', n(/\p{Script=Lao}/gu)], ['km', n(/\p{Script=Khmer}/gu)], ['my', n(/\p{Script=Myanmar}/gu)], ['ka', n(/\p{Script=Georgian}/gu)], ['hy', n(/\p{Script=Armenian}/gu)], ['el', n(/\p{Script=Greek}/gu)], ['he', n(/\p{Script=Hebrew}/gu)], ['am', n(/\p{Script=Ethiopic}/gu)], ['bn', n(/\p{Script=Bengali}/gu)], ['ta', n(/\p{Script=Tamil}/gu)], ['te', n(/\p{Script=Telugu}/gu)], ['kn', n(/\p{Script=Kannada}/gu)], ['ml', n(/\p{Script=Malayalam}/gu)], ['gu', n(/\p{Script=Gujarati}/gu)], ['pa', n(/\p{Script=Gurmukhi}/gu)], ['si', n(/\p{Script=Sinhala}/gu)], ['bo', n(/\p{Script=Tibetan}/gu)],
      [null, n(/\p{Script=Latin}/gu)], [null, n(/\p{Script=Cyrillic}/gu)], [null, n(/\p{Script=Arabic}/gu)], [null, n(/\p{Script=Devanagari}/gu)]].filter((g) => g[1]);
    const total = groups.reduce((a, g) => a + g[1], 0); if (!total) return null;
    groups.sort((a, b) => b[1] - a[1]);
    if (groups[0][1] / total < 0.9) return 'mixed'; // two or more writing systems: Korean + English, Japanese + Korean…
    // one writing system: name the language only when that script belongs to one; Latin, Cyrillic, Arabic and
    // Devanagari are shared (and songs often mix e.g. Spanish and English), so those stay open too
    return groups[0][0] || 'open';
  }
  // a lyric token that is a stutter fragment (ba- in back-back-ba-ba) is marked so it can match a heard 'back'
  // every part of a hyphenated stutter (back-back-ba-ba-b) is marked; so is a heard piece the transcriber wrote as '-back'
  const lnorm = (t, i, all) => norm(t.w) + (/\p{L}-$/u.test(t.w) || (i > 0 && !t.sp && /\p{L}-$/u.test(all[i - 1].w)) ? '~' : '');
  const hnorm = (h) => norm(h.w) + (/^-\p{L}/u.test(h.w) ? '~' : '');
  const norm = (w) => fold(w).replace(/[^\p{L}\p{N}']+/gu, '').replace(/'/g, '');
  const lev = (a, b) => { if (Math.abs(a.length - b.length) > 2) return 9; const d = Array.from({ length: b.length + 1 }, (_, j) => j); for (let i = 1; i <= a.length; i++) { let p = d[0]; d[0] = i; for (let j = 1; j <= b.length; j++) { const t = d[j]; d[j] = Math.min(d[j] + 1, d[j - 1] + 1, p + (a[i - 1] === b[j - 1] ? 0 : 1)); p = t; } } return d[b.length]; };
  const sim = (a, b) => {
    const af = a?.endsWith('~'), bf = b?.endsWith('~'), x = af ? a.slice(0, -1) : a, y = bf ? b.slice(0, -1) : b;
    if (bf && !af) return -1; // a heard stutter piece only matches a stutter piece in the lyrics
    if (af) return x && y && (y === x || y.startsWith(x)) ? (bf ? 2 : 1) : -1; // ba- / b- match a heard 'back'
    return simW(x, y);
  };
  const simW = (a, b) => (!a || !b ? -1 : a === b ? 2 : (a.length > 3 && b.length > 3 && (a.startsWith(b) || b.startsWith(a) || lev(a, b) <= 1)) || (a.length > 5 && lev(a, b) <= 2) ? 1 : -1);
  // Global alignment (Needleman–Wunsch): returns, for each lyric word, the index of the heard word it matches (or -1).
  function align(L, R) {
    // whole-number scores (x10) so equal paths tie exactly; on a tie a lyric word takes the EARLIER heard word
    // (a phrase the transcriber repeated, or hallucinated over music, doesn't pull the lyrics later)
    // a match also earns a tiny bonus that is bigger for earlier lyric words (at most 1/40 of a gap): it never changes a real
    // decision, but between equal choices heard words go to the EARLIEST lyric words that fit (when only some of a run of
    // repeated lines, or of a stutter, were heard, it's the first ones)
    const n = L.length, m = R.length, W = m + 1, S = new Int32Array((n + 1) * W), D = new Uint8Array((n + 1) * W), gap = -4000;
    for (let i = 1; i <= n; i++) { S[i * W] = i * gap; D[i * W] = 2; } for (let j = 1; j <= m; j++) { S[j] = j * gap; D[j] = 3; }
    for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) {
      const sc = sim(L[i - 1], R[j - 1]), d = S[(i - 1) * W + j - 1] + sc * 10000 + (sc > 0 ? Math.floor((100 * (n - i)) / n) : 0), u = S[(i - 1) * W + j] + gap, l = S[i * W + j - 1] + gap;
      if (l >= d && l >= u) { S[i * W + j] = l; D[i * W + j] = 3; } else if (d >= u) { S[i * W + j] = d; D[i * W + j] = 1; } else { S[i * W + j] = u; D[i * W + j] = 2; }
    }
    const match = new Int32Array(n).fill(-1); let i = n, j = m;
    while (i > 0 && j > 0) { const dir = D[i * W + j]; if (dir === 1) { if (sim(L[i - 1], R[j - 1]) > 0) match[i - 1] = j - 1; i--; j--; } else if (dir === 2) i--; else j--; }
    return match;
  }
  // How far into the lyrics the song has got so far (for the next piece's prompt).
  function lyricPos(lyricWords, heard) {
    if (!heard.length) return 0;
    const m = align(lyricWords.map(lnorm), expandHeard(heard).map(hnorm));
    let last = -1; m.forEach((j, i) => { if (j >= 0) last = i; }); return last + 1;
  }
  // How sharply the voice range (300–3400 Hz) rises, every 10 ms: where a singer comes in. A small FFT per frame.
  function voiceRises(d, rate) {
    const N = 512, hop = Math.round(rate / 100), bins = [Math.round((300 * N) / rate), Math.round((3400 * N) / rate)], frames = Math.max(0, Math.floor((d.length - N) / hop));
    const win = new Float32Array(N).map((_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1)));
    const re = new Float32Array(N), im = new Float32Array(N), prev = new Float32Array(bins[1] - bins[0] + 1), flux = new Float32Array(frames);
    const rev = new Uint16Array(N); for (let i = 0, b = Math.log2(N); i < N; i++) { let x = i, y = 0; for (let k = 0; k < b; k++) { y = (y << 1) | (x & 1); x >>= 1; } rev[i] = y; }
    for (let f = 0; f < frames; f++) {
      for (let i = 0; i < N; i++) { re[rev[i]] = d[f * hop + i] * win[i]; im[rev[i]] = 0; }
      for (let size = 2; size <= N; size <<= 1) { const h = size >> 1, a = (-2 * Math.PI) / size; for (let st = 0; st < N; st += size) for (let k = 0; k < h; k++) { const c = Math.cos(a * k), sn = Math.sin(a * k), i2 = st + k + h, tr = re[i2] * c - im[i2] * sn, ti = re[i2] * sn + im[i2] * c; re[i2] = re[st + k] - tr; im[i2] = im[st + k] - ti; re[st + k] += tr; im[st + k] += ti; } }
      let sum = 0; for (let b = bins[0]; b <= bins[1]; b++) { const m = Math.log1p(Math.hypot(re[b], im[b]) * 10), dd = m - prev[b - bins[0]]; if (dd > 0 && f) sum += dd; prev[b - bins[0]] = m; }
      flux[f] = sum;
    }
    return { flux, hop: hop / rate };
  }
  function finishLyrics(lyricLines, heard, lang, secs, rises) {
    const parsed = lyricLines.map(parseLyricLine), L = []; parsed.forEach((pl, li) => pl.toks.forEach((t) => L.push({ ...t, li })));
    heard = expandHeard(heard);
    const match = align(L.map(lnorm), heard.map(hnorm));
    // A line's first word stretched back over the gap before it is a stretched start, not a long note (held notes come at
    // line ends, or on sounds like oh, ooh, yeah): use the trimmed start for it.
    const HELD = /^(o+h*|a+h*|o+|u+h*|e+h*|y+e+a*h*|woa*h+|whoa+|la+|na+|da+|m+|hm+|hey+|ay+|baby)$/;
    const firstOfLine = L.map((x, i) => i === 0 || L[i - 1].li !== x.li);
    // (only a clearly impossible stretch: fast singing really does give a short word 0.5–0.8 s)
    const tOf = (i, j) => (firstOfLine[i] && !HELD.test(norm(L[i].w)) && heard[j].e - heard[j].s > 1.2 ? Math.max(heard[j].s, heard[j].sf) : heard[j].s);
    const anchors = []; match.forEach((j, i) => { if (j >= 0) anchors.push([i, tOf(i, j)]); });
    // Misheard words still tell the time: between two placed words, lyric words that weren't matched take the times of the
    // heard words that weren't matched there ("It's" sung, "That's" heard), in order.
    const pairs = [[-1, -1], ...match.map((j, i) => [i, j]).filter((x) => x[1] >= 0), [L.length, heard.length]];
    const misheard = [];
    for (let k = 0; k + 1 < pairs.length; k++) {
      const [i0, j0] = pairs[k], [i1, j1] = pairs[k + 1], nl = i1 - i0 - 1, nh = j1 - j0 - 1;
      if (nl < 1 || nh < 1 || nl > 6 || nh > 6 || Math.abs(nl - nh) > 2 || heard[j1 - 1].s - heard[j0 + 1].s > 4) continue; // small, similar gaps only
      for (let t = 0; t < nl; t++) misheard.push([i0 + 1 + t, tOf(i0 + 1 + t, j0 + 1 + Math.floor((t * nh) / nl))]);
    }
    const taken = new Set(anchors.map((a) => a[0])); misheard.forEach((a) => { if (!taken.has(a[0])) { taken.add(a[0]); anchors.push(a); } }); anchors.sort((a, b) => a[0] - b[0]);
    // keep anchors in time order (drop any that would make time run backwards)
    const ok = []; anchors.forEach((a) => { if (!ok.length || a[1] >= ok[ok.length - 1][1]) ok.push(a); });
    const timeOf = (i) => {
      if (!ok.length) return (i / Math.max(1, L.length)) * secs;
      let lo = null, hi = null; for (const a of ok) { if (a[0] <= i) lo = a; if (a[0] >= i) { hi = a; break; } }
      if (lo && lo[0] === i) return lo[1];
      if (lo && hi) return lo[1] + ((hi[1] - lo[1]) * (i - lo[0])) / (hi[0] - lo[0]);
      if (hi) return Math.max(0, hi[1] - (hi[0] - i) * 0.4);
      return Math.min(secs, lo[1] + (i - lo[0]) * 0.4);
    };
    const anchored = new Set(ok.map((a) => a[0]));
    const endOf = new Map(); match.forEach((j, i) => { if (j >= 0 && anchored.has(i)) endOf.set(i, heard[j].e); }); // when each placed word ends (long notes)
    // where the singer starts a phrase: a heard word after a pause of half a second or more
    const phrase = heard.filter((h, k) => k === 0 || h.s - heard[k - 1].e >= 0.5).map((h) => h.s);
    const lines = parsed.map((pl, li) => { const idx = L.map((x, i) => (x.li === li ? i : -1)).filter((i) => i >= 0); const words = idx.map((i) => { const { li: _l, ...t } = L[i]; return { ...t, t: timeOf(i), ...(endOf.has(i) ? { e: endOf.get(i) } : {}) }; }); return { text: pl.text, words, start: words[0].t }; });
    // A line's opening words can get matched to the same words at the end of the line before (a repeated word heard once).
    // If a phrase starts between the line's start and its next placed word, the line really starts there.
    lines.forEach((l, li) => {
      const idx = L.map((x, i) => (x.li === li ? i : -1)).filter((i) => i >= 0);
      const nk = idx.findIndex((gi, k) => k > 0 && anchored.has(gi)); if (nk < 1) return;
      const nextT = l.words[nk].t, P = phrase.filter((t) => t > l.start + 0.8 && t <= nextT + 0.05).pop();
      if (P == null) return;
      for (let k = 0; k < nk; k++) l.words[k].t = P + ((nextT - P) * k) / nk;
      l.start = l.words[0].t;
    });
    // When the words can't be matched (a language the transcriber writes in the wrong letters, or garbles), its timing of
    // where the singer starts each phrase is still right: place lines at the phrase starts.
    const lineIdx = parsed.map((_, li) => L.map((x, i) => (x.li === li ? i : -1)).filter((i) => i >= 0));
    const spread = (l, t0, t1) => { const n = l.words.length; l.words.forEach((w, k) => { w.t = t0 + ((Math.max(t0 + 0.3 * n, t1) - t0) * k) / n; delete w.e; }); l.start = t0; };
    const gaps = heard.slice(1).map((h, k) => ({ t: h.s, size: h.s - heard[k].e })), spreadRun = new Set();
    if (ok.filter((a) => match[a[0]] >= 0).length / Math.max(1, L.length) < 0.4 && heard.length && gaps.length >= lines.length - 1) {
      const starts = [heard[0].s, ...gaps.sort((x, y) => y.size - x.size).slice(0, lines.length - 1).map((g) => g.t).sort((x, y) => x - y)];
      lines.forEach((l, li) => { const next = starts[li + 1] ?? heard[heard.length - 1].e; const lastHeard = heard.filter((h) => h.s >= starts[li] && h.s < next).pop(); spread(l, starts[li], lastHeard ? lastHeard.e : next - 0.2); });
    } else {
      // A run of lines the transcriber didn't hear (vocal chops, effects): spread them line by line across the time between the
      // last heard line before and the first heard line after, each line keeping its words together; snap to a heard phrase
      // start when one is close.
      const heardLine = (li) => lineIdx[li].some((gi) => anchored.has(gi));
      for (let li = 0; li < lines.length; li++) {
        if (heardLine(li)) continue;
        let z = li; while (z + 1 < lines.length && !heardLine(z + 1)) z++;
        const n = z - li + 1, A = li ? Math.max(...lines[li - 1].words.map((w) => w.e ?? w.t)) + 0.3 : Math.max(0, (heard[0]?.s ?? 0) - 0.5), B = z + 1 < lines.length ? lines[z + 1].start - 0.2 : secs;
        if (n >= 2 && B - A > n * 1.2) {
          const slot = (B - A) / n;
          for (let k = 0; k < n; k++) {
            const l = lines[li + k]; let t0 = A + slot * k;
            const P = phrase.find((t) => Math.abs(t - t0) < Math.min(1.5, slot / 2)); if (P != null) t0 = P;
            spread(l, t0, t0 + Math.min(slot * 0.85, 0.4 * l.words.length + 0.3)); spreadRun.add(li + k);
          }
        }
        li = z;
      }
      lines.forEach((l, li) => {
        if (lineIdx[li].some((gi) => anchored.has(gi)) || spreadRun.has(li)) return; // has a placed word (or was spread above): keep
        const prevEnd = li ? Math.max(...lines[li - 1].words.map((w) => w.e ?? w.t)) : 0, nextStart = lines[li + 1]?.start ?? secs;
        const P = phrase.find((t) => t > prevEnd + 0.2 && t < nextStart - 0.3);
        if (P != null) { const lastHeard = heard.filter((h) => h.s >= P && h.s < nextStart).pop(); spread(l, P, lastHeard ? lastHeard.e : nextStart - 0.2); }
      });
    }
    // The transcriber often times a line a little after the singer comes in. For lines it heard, if the voice range has no
    // clearly stronger rise a quarter-second or so earlier than at the line's start (drums rise everywhere), it starts there.
    if (rises?.flux.length) {
      const { flux, hop } = rises, at = (t) => Math.round(t / hop);
      const peaks = (t, a, b, base) => { const o = []; for (let k = Math.max(1, at(t + a)); k < Math.min(flux.length - 1, at(t + b)); k++) if (flux[k] >= flux[k - 1] && flux[k] >= flux[k + 1] && flux[k] > 2 * base) o.push(k); return o; };
      lines.forEach((l, li) => {
        if (!anchored.has(lineIdx[li][0]) || spreadRun.has(li)) return; // only lines whose first word was really heard
        const around = Array.from(flux.subarray(Math.max(0, at(l.start - 1)), at(l.start + 1))).sort((x, y) => x - y), base = around[Math.floor(around.length / 2)] || 0;
        const early = peaks(l.start, -0.36, -0.12, base); if (!base || !early.length) return;
        const k = early.reduce((x, y) => (flux[y] > flux[x] ? y : x)), here = Math.max(0, ...peaks(l.start, -0.05, 0.05, base).map((q) => flux[q]));
        if (flux[k] <= 1.5 * here) return; // the rise at the line's own time is about as strong: keep it
        const d = k * hop - l.start, prevEnd = li ? lines[li - 1].start + 0.1 : 0;
        if (l.start + d <= prevEnd) return;
        l.words.forEach((w) => { w.t += d; }); l.start += d;
      });
    }
    // a furigana group keeps one time (its first character's) so it lights up as a whole
    lines.forEach((l) => l.words.forEach((w, k) => { if (w.gid && !w.rd) w.t = l.words[k - 1].t; }));
    // lines the transcriber didn't hear are estimates: marked so they can be checked (or tapped along)
    lines.forEach((l, li) => { l.est = spreadRun.has(li) || !lineIdx[li].some((gi) => anchored.has(gi)); });
    // a line ends when its last word does (held notes included), or 2 s after it starts if that's unknown; never past the next line
    lines.forEach((l, i) => { const nx = lines[i + 1], lw = l.words[l.words.length - 1], lastEnd = lw.e != null && lw.e > lw.t ? lw.e + 0.3 : lw.t + 2; l.end = Math.max(l.start + 0.5, Math.min(nx ? nx.start - 0.05 : secs, lastEnd)); });
    const matched = Math.min(1, ok.filter((a) => match[a[0]] >= 0).length / Math.max(1, L.length)); // words really heard (not the misheard ones)
    tap = null; result = { segs: [], lang, ly: { lines, shift: 0, matched, style: lyPick } };
    syncSegs();
    const q = matched >= 0.75 ? ['good', 'Great match'] : matched >= 0.45 ? ['fair', 'Good match, worth a quick check'] : ['poor', 'Hard to hear the lyrics clearly; check the times'];
    out.innerHTML = `<p class="tr-sum"><span class="pill ${q[0] === 'good' ? 'monetized' : q[0] === 'fair' ? 'likely' : 'unlikely'}">${q[1]}</span> <span class="muted">${Math.round(matched * 100)}% of your lyrics’ words were heard and placed exactly; the rest sit between them. Play it and fix anything that’s off.${lastSkipped ? ` Left out ${lastSkipped} section label${lastSkipped === 1 ? '' : 's'} like [Chorus].` : ''}</span></p>
      <div class="ly-player"><audio id="ly-audio" controls preload="auto" src="${fileUrl}"></audio>
        <label class="ly-shift">Move all lines <input type="range" id="ly-shift" min="-2" max="2" step="0.05" value="0"><b id="ly-shift-v">0.00 s</b></label></div>
      <div class="ly-style"><span>Timing</span><div class="seg mini" id="ly-style" role="group" aria-label="Line by line or word by word"><button type="button" data-ly-style="line" class="on">Line by line</button><button type="button" data-ly-style="word">Word by word</button></div><span class="muted" id="ly-style-note">Each line lights up when it’s sung; downloads have one entry per line.</span></div>
      <p class="muted ly-help">Click a line to jump there. While it plays, click a line’s time to set it to “now”, or use − / + to nudge it by a tenth of a second.${lines.some((l) => l.est) ? ` <b class="ly-est-note">${lines.filter((l) => l.est).length} line${lines.filter((l) => l.est).length === 1 ? ' is' : 's are'} estimated</b> (marked ◌): they couldn’t be heard clearly, usually vocal chops or effects.` : ''}</p>
      <div class="ly-tapbar"><button type="button" data-ly-tap="start">Tap along${lines.some((l) => l.est) ? ' from the first estimated line' : ''}</button><span class="muted">Play the song and press Space (or Tap) the moment each line starts. Each tap sets that line and moves to the next.</span></div>
      <div class="ly-tap" id="ly-tap" hidden><div class="ly-tap-next"><span class="muted">Tap when you hear:</span> <b id="ly-tap-text"></b></div><button type="button" class="ly-tap-btn" data-ly-tap="tap">Tap</button><button type="button" class="ghost" data-ly-tap="undo">Undo</button><button type="button" class="ghost" data-ly-tap="stop">Done</button></div>
      <ol class="ly-lines" id="ly-lines"></ol>
      <div class="tr-cols ly-copy"><div class="copyrow"><h3>Timed lyrics</h3><button type="button" class="copy" data-tr="copy-times">Copy</button></div><div class="copyrow"><h3>Plain lyrics</h3><button type="button" class="copy" data-tr="copy-plain">Copy</button></div></div>
      <div class="tr-dl"><label>Download as<select id="tr-fmt">${TR_FORMATS.map(([k, n]) => `<option value="${k}"${k === 'lrc' ? ' selected' : ''}>${n}</option>`).join('')}<option value="elrc">Lyrics with word timing, karaoke (.lrc)</option><option value="ytt">YouTube captions with colours (.ytt)</option><option value="srtc">Subtitles with colours (.srt)</option></select></label><button type="button" data-tr="dl">Download</button></div>
      <div class="ly-colors"><span>Colours</span><label>Text <select id="ly-c-kind"><option value="solid">One colour</option><option value="grad">Gradient</option></select><input type="color" id="ly-c-text" value="#ffffff"><input type="color" id="ly-c-text2" value="#7cc7ff" hidden aria-label="Gradient end colour"></label><label id="ly-c-hi-wrap">Sung word <input type="color" id="ly-c-hi" value="#ffd400"></label><label>Edge <select id="ly-c-et"><option value="3">Outline</option><option value="1">Hard shadow</option><option value="4">Soft shadow</option><option value="2">Raised (bevel)</option><option value="0">None</option></select><input type="color" id="ly-c-edge" value="#000000" aria-label="Edge colour"></label><span class="ly-cprev" id="ly-cprev"></span></div>
      <details class="ly-more"><summary>More caption styles</summary><div class="ly-colors">
        <label>Font <select id="ly-c-fs"><option value="4">Clean (default)</option><option value="2">Serif</option><option value="1">Typewriter</option><option value="3">Mono</option><option value="5">Casual</option><option value="6">Handwritten</option><option value="7">Small caps</option></select></label>
        <label>Size <select id="ly-c-sz"><option value="75">Small</option><option value="100" selected>Normal</option><option value="125">Big</option><option value="150">Bigger</option><option value="200">Huge</option></select></label>
        <label><input type="checkbox" id="ly-c-b"> Bold</label><label><input type="checkbox" id="ly-c-i"> Italic</label><label><input type="checkbox" id="ly-c-u"> Underline</label>
        <label>Background <select id="ly-c-bo"><option value="0">None</option><option value="96">Light</option><option value="160">Medium</option><option value="254">Solid</option></select><input type="color" id="ly-c-bg" value="#000000" aria-label="Background colour"></label>
        <label>Text see-through <select id="ly-c-fo"><option value="254">No</option><option value="190">A little</option><option value="128">Half</option></select></label>
        <label>Position <select id="ly-c-pos"><option value="bottom">Bottom</option><option value="middle">Middle</option><option value="top">Top</option><option value="custom">Anywhere…</option></select></label><span class="ly-xy" id="ly-xy" hidden><label>Across <input type="range" id="ly-c-px" min="0" max="100" value="50"></label><label>Up–down <input type="range" id="ly-c-py" min="0" max="100" value="85"></label></span>
        <label>Align <select id="ly-c-al"><option value="center">Centre</option><option value="left">Left</option><option value="right">Right</option></select></label>
        <label><input type="checkbox" id="ly-c-next"> Show the next line, faded</label>
        <label id="ly-c-kara-wrap">Word by word style <select id="ly-c-kara"><option value="colour">Words change colour</option><option value="appear">Words appear one by one</option></select></label>
        <label><input type="checkbox" id="ly-c-perline"> A colour for each line (duets, choruses)</label>
        <label><input type="checkbox" id="ly-c-fade"> Fade lines in and out</label>
        <label>Furigana <select id="ly-c-ruby"><option value="above">Above</option><option value="below">Below</option></select></label>
      </div></details>
      <p class="muted ly-help ly-warn" id="ly-c-warn" hidden></p><p class="muted ly-help" id="ly-c-help">For colours and the edge on YouTube, download “YouTube captions with colours”, then in YouTube Studio go to Subtitles → Add → Upload file → With timing. The coloured .srt keeps the colours but not the edge.</p>`;
    drawLyLines(); setLyStyle(lyPick); lyWarn();
  }
  // ---- colour-coded captions (YouTube .ytt and coloured .srt) ----
  const lyCol = () => ({ text: $('ly-c-text')?.value || '#ffffff', text2: $('ly-c-kind')?.value === 'grad' ? $('ly-c-text2').value : null, hi: $('ly-c-hi')?.value || '#ffd400', edge: $('ly-c-edge')?.value || '#000000', et: $('ly-c-et')?.value ?? '3',
    fs: $('ly-c-fs')?.value || '4', sz: $('ly-c-sz')?.value || '100', b: !!$('ly-c-b')?.checked, i: !!$('ly-c-i')?.checked, u: !!$('ly-c-u')?.checked,
    bo: $('ly-c-bo')?.value || '0', bg: $('ly-c-bg')?.value || '#000000', fo: $('ly-c-fo')?.value || '254', pos: $('ly-c-pos')?.value || 'bottom', al: $('ly-c-al')?.value || 'center', next: !!$('ly-c-next')?.checked,
    px: Number($('ly-c-px')?.value ?? 50), py: Number($('ly-c-py')?.value ?? 85), kara: $('ly-c-kara')?.value || 'colour', fade: !!$('ly-c-fade')?.checked, perLine: !!$('ly-c-perline')?.checked, ruby: $('ly-c-ruby')?.value || 'above' });
  // colour of word i of n: the text colour, or a step along the gradient across the line
  const mix = (a, b, f) => '#' + [1, 3, 5].map((k) => Math.round(parseInt(a.slice(k, k + 2), 16) * (1 - f) + parseInt(b.slice(k, k + 2), 16) * f).toString(16).padStart(2, '0')).join('');
  const wordCol = (c, i, n) => (c.text2 && n > 1 ? mix(c.text, c.text2, i / (n - 1)) : c.text);
  // join neighbouring words of the same colour into one piece
  // Turn a line's tokens (with a colour each, and a time offset when words appear one by one) into caption pieces:
  // neighbours of the same colour join up; a furigana group becomes one piece carrying its reading.
  function pieces(toks, cols, offs) {
    const o = [];
    toks.forEach((t, i) => {
      if (t.gid && !t.rd) return; // the rest of a furigana group is in its first piece
      const text = (i && t.sp ? ' ' : '') + (t.rd ? t.base : t.w), last = o[o.length - 1];
      if (last && !t.rd && !last.rd && last.col === cols[i] && (offs ? last.off === offs[i] : true)) last.text += text;
      else o.push({ text, col: cols[i], ...(t.rd ? { rd: t.rd } : {}), ...(offs ? { off: offs[i] } : {}) });
    });
    return o;
  }
  // Cues for coloured captions. Word by word: the line stays on screen and each word turns the sung colour as it's sung
  // (one cue per word, the same line with more of it coloured). Line by line: one cue per line in the text colour.
  function colourCues() {
    const ly = result.ly, sh = (t) => Math.max(0, t + ly.shift), c = lyCol(), out = [];
    ly.lines.forEach((l, li) => {
      const nextText = ly.lines[li + 1]?.text || '', toks = l.words, n = toks.length;
      const lineCol = c.perLine && l.col ? l.col : null;
      const base = toks.map((_, i) => lineCol || wordCol(c, i, n));
      const cue = (s0, e0, parts, extra) => out.push({ s: sh(s0), e: sh(e0), parts, next: nextText, li, ...extra });
      if (ly.style !== 'word') return cue(l.start, l.end, pieces(toks, base));
      if (c.kara === 'appear') { // one caption per line; each word shows up at its own time (YouTube's built-in karaoke)
        return cue(l.start, l.end, pieces(toks, base, toks.map((w) => Math.max(0, w.t - l.start))));
      }
      const starts = toks.map((w, k) => k).filter((k) => !(toks[k].gid && !toks[k].rd));
      starts.forEach((k, si) => {
        const e = si + 1 < starts.length ? toks[starts[si + 1]].t : l.end;
        cue(toks[k].t, Math.max(e, toks[k].t + 0.05), pieces(toks, base.map((col, i) => (i < (starts[si + 1] ?? n) ? c.hi : col))), { first: si === 0, last: si === starts.length - 1 });
      });
    });
    out.forEach((q, i) => { const nx = out[i + 1]; if (nx && q.e > nx.s) q.e = Math.max(q.s + 0.04, nx.s); }); // never overlapping
    return out;
  }
  const xml = (t) => String(t).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  // YouTube's own timed-text format (SRV3): pens carry the colours and a dark outline so lyrics read on any video.
  // YouTube nudges every position toward the centre (x → 2% + 0.96x); undo that so lines land where they were placed.
  const ytPos = (pct) => Math.max(0, Math.min(100, Math.round((pct - 2) / 0.96)));
  function ytt() {
    const c = lyCol(), ms = (t) => Math.round(t * 1000), cues = colourCues(), pens = new Map();
    const style = `${c.b ? ' b="1"' : ''}${c.i ? ' i="1"' : ''}${c.u ? ' u="1"' : ''} fs="${c.fs}" sz="${c.sz}"`;
    // a pen per look: colour, see-through level, furigana part (1 base, 2 bracket, 4 reading above, 5 below), and whether the edge is drawn
    const penOf = (col, fo = c.fo, rb = 0, edge = true) => { const key = [col.toUpperCase(), fo, rb, edge ? 1 : 0].join('/'); if (!pens.has(key)) pens.set(key, pens.size + 1); return pens.get(key); };
    const col = { left: 0, center: 1, right: 2 }[c.al], ju = { left: 0, center: 2, right: 1 }[c.al];
    let ah, av, row;
    if (c.pos === 'custom') { ah = c.px; av = c.py; row = av < 34 ? 0 : av < 67 ? 1 : 2; }
    else { ah = { left: 6, center: 50, right: 94 }[c.al]; row = { top: 0, middle: 1, bottom: 2 }[c.pos]; av = { top: 6, middle: 50, bottom: 92 }[c.pos]; }
    const gap = Math.round(7 * (Number(c.sz) / 100)) + (cues.some((q) => q.parts.some((x) => x.rd)) && c.ruby === 'above' ? 3 : 0);
    const avMain = c.next && row === 2 ? av - gap : av, avNext = c.next && row === 2 ? av : av + gap;
    const rbText = c.ruby === 'below' ? 5 : 4;
    // a caption's pieces as <s> elements; level scales the see-through for fades
    const sp = (parts, level = 1, shiftBy = 0) => {
      const fo = String(Math.round(Number(c.fo) * level)), edge = level >= 1 || c.edge.toUpperCase() === '#222222';
      const out = [];
      parts.forEach((x) => {
        // words appearing one by one: their time from THIS caption's start (fade steps start later than the line)
        const o = x.off != null ? x.off - shiftBy : 0, t = o > 0.001 ? ` t="${ms(o)}"` : '';
        if (x.rd) { // furigana: base, "(", reading, ")" — phones without furigana show it as 漢字(かんじ)
          out.push(`<s p="${penOf(x.col, fo, 1, edge)}"${t}>${xml(x.text)}</s>`, `<s p="${penOf(x.col, fo, 2, edge)}">(</s>`, `<s p="${penOf(x.col, fo, rbText, edge)}">${xml(x.rd)}</s>`, `<s p="${penOf(x.col, fo, 2, edge)}">)</s>`);
        } else out.push(`<s p="${penOf(x.col, fo, 0, edge)}"${t}>${xml(x.text)}</s>`);
      });
      // YouTube drops the first piece's pen unless some text sits outside the pieces: an invisible zero-width space after it.
      // A caption that is a single piece carries its pen on the caption itself instead.
      if (out.length === 1) return { single: penOf(parts[0].col, fo, 0, edge), text: xml(parts[0].text) };
      out[parts[0]?.rd ? 3 : 0] += '\u200B';
      return out.join('');
    };
    const para = (s0, e0, wp, inner) => { const t = Math.max(1, ms(s0)), d = ms(e0) - t; if (d <= 0) return ''; return inner.single ? `<p t="${t}" d="${d}" p="${inner.single}" wp="${wp}" ws="1">${inner.text}</p>` : `<p t="${t}" d="${d}" wp="${wp}" ws="1">${inner}</p>`; };
    const lines = [];
    const F = 0.24, STEPS = [0.25, 0.5, 0.75]; // fades: three quick steps over a quarter second
    cues.forEach((q) => {
      const nextP = (s0, e0, level = 1) => (c.next && q.next ? para(s0, e0, 2, { single: penOf(c.text, String(Math.round(110 * level)), 0, level >= 1), text: xml(q.next) }) : '');
      const fadeIn = c.fade && (q.first ?? true) && q.e - q.s > 2 * F, fadeOut = c.fade && (q.last ?? true) && q.e - q.s > 2 * F;
      let s0 = q.s, e0 = q.e;
      if (fadeIn) { STEPS.forEach((lv, k) => { const a = q.s + (k * F) / 3, b = q.s + ((k + 1) * F) / 3; lines.push(para(a, b, 1, sp(q.parts, lv, a - q.s)), nextP(a, b, lv)); }); s0 = q.s + F; }
      if (fadeOut) e0 = q.e - F;
      lines.push(para(s0, e0, 1, sp(q.parts, 1, s0 - q.s)), nextP(s0, e0));
      if (fadeOut) [...STEPS].reverse().forEach((lv, k) => { const a = e0 + (k * F) / 3, b = e0 + ((k + 1) * F) / 3; lines.push(para(a, b, 1, sp(q.parts, lv, a - q.s)), nextP(a, b, lv)); });
    });
    const back = c.bo !== '0' ? ` bc="${c.bg.toUpperCase()}" bo="${c.bo}"` : ' bo="0"';
    const head = [...pens].map(([key, id]) => { const [cl, fo, rb, edge] = key.split('/'); const e = edge === '1' && c.et !== '0' ? ` et="${c.et}" ec="${c.edge.toUpperCase()}"` : ''; return `<pen id="${id}" fc="${cl}" fo="${fo}"${back}${e}${style}${rb !== '0' ? ` rb="${rb}"` : ''}/>`; }).join('\n');
    const wp = (id, v) => `<wp id="${id}" ap="${row * 3 + col}" ah="${ytPos(ah)}" av="${ytPos(v)}"/>`;
    return `<?xml version="1.0" encoding="utf-8"?>\n<timedtext format="3">\n<head>\n${head}\n<ws id="1" ju="${ju}"/>\n${wp(1, avMain)}\n${wp(2, avNext)}\n</head>\n<body>\n${lines.filter(Boolean).join('\n')}\n</body>\n</timedtext>\n`;
  }
  function srtColour() {
    const c = lyCol(), wb = (t) => (c.b ? `<b>${t}</b>` : t), wu = (t) => (c.u ? `<u>${t}</u>` : t), wi = (t) => (c.i ? `<i>${t}</i>` : t);
    // .srt can't make words appear one by one: those lines are shown whole
    return colourCues().map((q, i) => `${i + 1}\n${stamp(q.s, true)} --> ${stamp(q.e, true)}\n${wb(wi(wu(q.parts.map((x) => `<font color="${x.col}">${x.text}${x.rd ? `(${x.rd})` : ''}</font>`).join(''))))}\n`).join('\n');
  }
  const PREV_FONTS = { 1: '\'Courier New\',monospace', 2: '\'Times New Roman\',serif', 3: '\'Lucida Console\',monospace', 4: 'Roboto,Arial,sans-serif', 5: '\'Comic Sans MS\',cursive', 6: '\'Monotype Corsiva\',\'Apple Chancery\',cursive', 7: 'Arial,sans-serif' };
  function paintColPrev() {
    const el = $('ly-cprev'); if (!el) return; const c = lyCol(), ws = ['I', 'walked', 'along', 'the', 'river'], sung = result?.ly?.style === 'word' ? 2 : 0;
    const e = c.edge, shadow = { 3: `-1px -1px 0 ${e},1px -1px 0 ${e},-1px 1px 0 ${e},1px 1px 0 ${e}`, 1: `2px 2px 0 ${e}`, 4: `1px 2px 4px ${e}`, 2: `-1px -1px 0 rgba(255,255,255,.6),1px 1px 0 ${e}`, 0: 'none' }[c.et];
    const box = (inner, op) => `<span style="font-family:${PREV_FONTS[c.fs]};font-size:${(15 * c.sz) / 100}px;${c.fs === '7' ? 'font-variant:small-caps;' : ''}font-weight:${c.b ? 800 : 500};font-style:${c.i ? 'italic' : 'normal'};text-decoration:${c.u ? 'underline' : 'none'};opacity:${op};${c.bo !== '0' ? `background:${c.bg}${Math.round(+c.bo).toString(16).padStart(2, '0')};padding:0 4px;` : ''}text-shadow:${shadow}">${inner}</span>`;
    el.innerHTML = box(ws.map((w, i) => `<b style="color:${i < sung || (sung && c.kara === 'appear') ? (c.kara === 'appear' ? wordCol(c, i, ws.length) : c.hi) : wordCol(c, i, ws.length)};font-weight:inherit;${sung && c.kara === 'appear' && i >= sung ? 'visibility:hidden' : ''}">${w}</b>`).join(' '), +c.fo / 254) + (c.next ? `<br>${box(`<b style="color:${c.text};font-weight:inherit">under silver skies</b>`, 0.45)}` : '');
    el.style.textAlign = c.al;
  }
  out.addEventListener('input', (e) => { if (/^ly-c-/.test(e.target.id)) { if (e.target.id === 'ly-c-kind') $('ly-c-text2').hidden = e.target.value !== 'grad'; paintColPrev(); } });
  out.addEventListener('change', (e) => {
    const id = e.target.id;
    if (id === 'ly-c-kind') $('ly-c-text2').hidden = e.target.value !== 'grad';
    if (id === 'ly-c-pos') $('ly-xy').hidden = e.target.value !== 'custom';
    if (id === 'ly-c-perline') drawLyLines();
    if (/^ly-c-/.test(id)) { paintColPrev(); lyWarn(); }
  });
  out.addEventListener('input', (e) => { const i = e.target.dataset?.lyCol; if (i != null && result?.ly) result.ly.lines[+i].col = e.target.value; });
  // honest notes about where a style shows on YouTube
  function lyWarn() {
    const c = lyCol(), notes = [];
    if (c.fade) notes.push('Fades show on computers; YouTube’s phone apps may not offer captions that use them.');
    if (c.bo !== '0') notes.push('Phone apps always show a black box behind captions, whatever background you pick.');
    if (c.pos === 'custom' && (c.px < 25 || c.px > 75)) notes.push('Lines far from the centre can slide toward the edge in YouTube’s theater mode.');
    if (result?.ly?.lines.some((l) => l.words.some((w) => w.rd))) notes.push('Furigana shows on computers; phone apps show it as 漢字(かんじ).');
    const el = $('ly-c-warn'); if (el) { el.hidden = !notes.length; el.textContent = notes.join(' '); }
  }
  // Apply the global shift and copy lyric lines into result.segs (what every export reads).
  function syncSegs() {
    const ly = result.ly, sh = (t) => Math.max(0, t + ly.shift);
    result.segs = ly.style === 'word'
      ? ly.lines.flatMap((l) => { const ws = l.words.filter((w) => !(w.gid && !w.rd)); return ws.map((w, i) => ({ start: sh(w.t), end: sh(i + 1 < ws.length ? ws[i + 1].t : l.end), text: w.rd ? w.base : w.w })); })
      : ly.lines.map((l) => ({ start: sh(l.start), end: sh(l.end), text: l.text }));
  }
  function drawLyLines() {
    const box = $('ly-lines'); if (!box) return;
    box.innerHTML = result.ly.lines.map((l, i) => `<li data-ly="${i}"${l.est ? ' class="est" title="Estimated: this line couldn’t be heard clearly (vocal chops, effects). Check it, or use Tap along."' : ''}${i === tap?.i ? ' data-tapnext' : ''}><button type="button" class="ly-t" data-ly-set="${i}" title="Set to the song’s current time">${lrcStamp(l.start + result.ly.shift).slice(1, -1)}</button>
      <button type="button" class="ly-n" data-ly-nudge="${i}" data-by="-0.1" aria-label="Earlier">−</button><button type="button" class="ly-n" data-ly-nudge="${i}" data-by="0.1" aria-label="Later">+</button>
      ${$('ly-c-perline')?.checked ? `<input type="color" class="ly-lc" data-ly-col="${i}" value="${l.col || lyCol().text}" aria-label="Colour for this line">` : ''}<span class="ly-txt" data-ly-seek="${i}">${result.ly.style === 'word' ? l.words.map((w, k) => `${k && w.sp ? ' ' : ''}<span class="ly-w" data-w="${k}">${esc(w.rd ? w.w : w.w)}</span>`).join('') : esc(l.text)}${l.words.some((w) => w.rd) ? `<span class="ly-ruby muted">${esc(joinToks(l.words, true))}</span>` : ''}</span></li>`).join('');
  }
  // keep each line's end just before the next line starts after an edit
  function fixEnds() { const ls = result.ly.lines; ls.forEach((l, i) => { const nx = ls[i + 1]; if (nx && l.end > nx.start - 0.05) l.end = Math.max(l.start + 0.3, nx.start - 0.05); if (l.end < l.start + 0.3) l.end = l.start + 0.3; }); }
  function moveLine(i, t) { const l = result.ly.lines[i], d = t - l.start; l.est = false; l.start = t; l.end += d; l.words.forEach((w) => { w.t += d; if (w.e != null) w.e += d; }); result.ly.lines.sort((a, b) => a.start - b.start); fixEnds(); syncSegs(); drawLyLines(); }
  // ---- Tap along: the singer's own timing, from the person listening. Reaction time is taken off each tap.
  let tap = null; const REACT = 0.12;
  // the drop area's line: on the lyrics page it names the chosen song, or asks for the song file
  let lastSong = null;
  function dropHint(name) {
    const el = $('tr-drop-hint'); if (!el) return;
    if (!lyricsTask()) { el.textContent = 'or drop it here · TikToks, Shorts, long videos, podcasts, songs'; return; }
    el.textContent = name ? `🎵 ${name}` : 'or drop the song file here';
  }
  function tapShow() {
    const box = $('ly-tap'); if (!box || !result?.ly) return;
    box.hidden = !tap; document.querySelector('.ly-tapbar').hidden = !!tap;
    if (!tap) return;
    const l = result.ly.lines[tap.i]; $('ly-tap-text').textContent = l ? l.text : 'All lines done';
    drawLyLines(); document.querySelector('#ly-lines li[data-tapnext]')?.scrollIntoView({ block: 'nearest' });
  }
  function tapStart() {
    const ls = result.ly.lines, first = Math.max(0, ls.findIndex((l) => l.est)), a = $('ly-audio');
    tap = { i: first, undo: [] }; a.currentTime = Math.max(0, ls[first].start + result.ly.shift - 3); a.play(); tapShow();
  }
  function tapHit() {
    const a = $('ly-audio'), ls = result.ly.lines; if (!tap || !a || tap.i >= ls.length) return;
    const t = Math.max(0, a.currentTime - REACT - result.ly.shift), l = ls[tap.i];
    tap.undo.push({ i: tap.i, snap: ls.map((x) => ({ start: x.start, est: x.est, w: x.words.map((w) => [w.t, w.e]) })) });
    // keep the line's word rhythm: shift it, and squeeze it if it would run into the next line
    const d = t - l.start, nx = ls[tap.i + 1], span = l.words[l.words.length - 1].t - l.start;
    l.words.forEach((w) => { w.t += d; if (w.e != null) w.e += d; }); l.start = t; l.est = false;
    if (nx && !nx.est && span > 0 && t + span > nx.start - 0.15) { const k = Math.max(0.1, nx.start - 0.15 - t) / span; l.words.forEach((w) => { w.t = t + (w.t - t) * k; if (w.e != null) w.e = t + (w.e - t) * k; }); }
    // untapped lines that now sit before this tap move just after it (kept in order, still marked as estimates)
    for (let j = tap.i + 1, n = 1; j < ls.length && ls[j].start <= t + 0.2; j++, n++) { const dj = t + 0.4 * n - ls[j].start; ls[j].words.forEach((w) => { w.t += dj; if (w.e != null) w.e += dj; }); ls[j].start += dj; ls[j].est = true; }
    tap.i++; fixEnds(); syncSegs(); tapShow();
  }
  function tapUndo() {
    const u = tap?.undo.pop(); if (!u) return;
    result.ly.lines.forEach((x, k) => { const sn = u.snap[k]; x.start = sn.start; x.est = sn.est; x.words.forEach((w, q) => { w.t = sn.w[q][0]; if (sn.w[q][1] != null) w.e = sn.w[q][1]; }); });
    tap.i = u.i; fixEnds(); syncSegs(); tapShow();
  }
  document.addEventListener('keydown', (e) => {
    if (!tap || !$('ly-tap') || e.target.closest('input, textarea, select')) return;
    if (e.code === 'Space') { e.preventDefault(); tapHit(); } else if (e.key === 'Backspace') { e.preventDefault(); tapUndo(); } else if (e.key === 'Escape') { tap = null; tapShow(); drawLyLines(); }
  });
  out.addEventListener('click', (e) => {
    const b = e.target.closest('[data-ly-tap]'); if (!b || !result?.ly) return;
    const k = b.dataset.lyTap; if (k === 'start') tapStart(); else if (k === 'tap') tapHit(); else if (k === 'undo') tapUndo(); else { tap = null; tapShow(); drawLyLines(); }
  });
  let lyRaf = 0;
  function lyFollow() {
    const a = $('ly-audio'); if (!a || !result?.ly) return;
    const t = a.currentTime - result.ly.shift; let cur = -1;
    result.ly.lines.forEach((l, i) => { if (t >= l.start - 0.02) cur = i; });
    document.querySelectorAll('#ly-lines li').forEach((li, i) => li.classList.toggle('now', i === cur));
    if (result.ly.style === 'word') document.querySelectorAll('#ly-lines li').forEach((li, i) => { const ws = result.ly.lines[i].words; li.querySelectorAll('.ly-w').forEach((sp, k) => { sp.classList.toggle('sung', i < cur || (i === cur && t >= ws[k].t - 0.02)); sp.classList.toggle('on', i === cur && t >= ws[k].t - 0.02 && (k + 1 >= ws.length || t < ws[k + 1].t - 0.02)); }); });
    if (!a.paused) lyRaf = requestAnimationFrame(lyFollow);
  }
  out.addEventListener('play', (e) => { if (e.target.id === 'ly-audio') { cancelAnimationFrame(lyRaf); lyFollow(); } }, true);
  out.addEventListener('seeked', (e) => { if (e.target.id === 'ly-audio') lyFollow(); }, true);
  out.addEventListener('input', (e) => { if (e.target.id === 'ly-shift' && result?.ly) { result.ly.shift = Number(e.target.value); $('ly-shift-v').textContent = (result.ly.shift >= 0 ? '+' : '') + result.ly.shift.toFixed(2) + ' s'; syncSegs(); drawLyLines(); lyFollow(); } });
  out.addEventListener('click', (e) => {
    if (!result?.ly) return;
    const a = $('ly-audio');
    const set = e.target.closest('[data-ly-set]'); if (set && a) { moveLine(+set.dataset.lySet, a.currentTime - result.ly.shift); return; }
    const nd = e.target.closest('[data-ly-nudge]'); if (nd) { const i = +nd.dataset.lyNudge; moveLine(i, Math.max(0, result.ly.lines[i].start + Number(nd.dataset.by))); return; }
    const st = e.target.closest('[data-ly-style]');
    if (st) { setLyStyle(st.dataset.lyStyle); return; }
    const sk = e.target.closest('[data-ly-seek]'); if (sk && a) { a.currentTime = Math.max(0, result.ly.lines[+sk.dataset.lySeek].start + result.ly.shift - 0.15); a.play(); }
  });
  function finish(segs, text, lang, partial) {
    result = { segs: segs.filter((x) => x.text), lang };
    const words = result.segs.reduce((t, x) => t + x.text.split(/\s+/).filter(Boolean).length, 0);
    const head = $('tr-out').querySelector('.err')?.outerHTML || '';
    out.innerHTML = `${partial ? head : ''}<p class="muted tr-sum">${words.toLocaleString()} words${lang ? ` · ${esc(lang.split(',').map((c) => { try { return new Intl.DisplayNames([navigator.language || 'en'], { type: 'language' }).of(c === 'jw' ? 'jv' : c); } catch { return c; } }).join(', '))}` : ''}${$('tr-translate').checked ? ' · translated into English' : ''}${lastDetected ? ` · sounded like: ${esc(KIND_NAMES[lastDetected])}` : ''}</p>${lastUnsure && !partial ? '<p class="muted ly-warn">The language isn’t certain. If the words look wrong, pick the language from the Language menu and try again.</p>' : ''}
      <div class="tr-cols">
        <div><div class="copyrow"><h3>With times</h3><button type="button" class="copy" data-tr="copy-times">Copy</button></div><div class="tr-text" id="tr-text"></div></div>
        <div><div class="copyrow"><h3>Plain text</h3><button type="button" class="copy" data-tr="copy-plain">Copy</button></div><div class="tr-text tr-plain" id="tr-plain"></div></div>
      </div>
      <div class="tr-dl"><label>Download as<select id="tr-fmt">${TR_FORMATS.map(([k, n]) => `<option value="${k}"${k === (song() ? 'lrc' : 'txt') ? ' selected' : ''}>${n}</option>`).join('')}</select></label><button type="button" data-tr="dl">Download</button></div>`;
    paint();
  }
  function paint() {
    const box = $('tr-text'); if (!box || !result) return;
    const none = '<p class="muted">No speech found in this file.</p>';
    box.innerHTML = result.segs.length ? result.segs.map((x) => `<p><span class="tr-t">${stamp(x.start)}</span>${esc(x.text)}</p>`).join('') : none;
    $('tr-plain').innerHTML = result.segs.length ? (song() ? result.segs.map((x) => `<p>${esc(x.text)}</p>`).join('') : `<p>${esc(plain(false))}</p>`) : none;
  }
  const lyricsTask = () => document.querySelector('#tr-task .on')?.dataset.trtask === 'lyrics';
  const song = () => lyricsTask(); // songs are handled on the Sync lyrics page
  const kind = () => (lyricsTask() ? 'song' : $('tr-mode').value);
  const KIND_NAMES = { talk: 'clear talking', noisy: 'talking over a loud background', quiet: 'a quiet voice or whispers', phone: 'a phone call or rough recording' };
  const plain = (times) => (!times && result.ly ? result.ly.lines.map((l) => l.text).join('\n') : result.segs.map((x) => (times ? `[${stamp(x.start)}] ` : '') + x.text).join(times || song() ? '\n' : ' '));
  // LRC: [mm:ss.xx] per line, the format music players and lyric videos use.
  const lrcStamp = (t) => { t = Math.max(0, t); const m = Math.floor(t / 60), x = (t % 60).toFixed(2).padStart(5, '0'); return `[${String(m).padStart(2, '0')}:${x}]`; };
  // Every download format: [file extension, contents].
  const vttStamp = (t) => stamp(t, true).replace(',', '.');
  const csvCell = (x) => `"${String(x).replace(/"/g, '""')}"`;
  const TR_MAKE = {
    txt: () => ['txt', plain(false) + '\n'],
    times: () => ['txt', plain(true) + '\n'],
    srt: () => ['srt', srt()],
    vtt: () => ['vtt', 'WEBVTT\n\n' + result.segs.map((x, i) => `${vttStamp(x.start)} --> ${vttStamp(cueEnd(i))}\n${x.text}\n`).join('\n')],
    lrc: () => (result.ly?.style === 'word' ? TR_MAKE.elrc() : ['lrc', lrc()]),
    ytt: () => ['ytt', ytt()],
    srtc: () => ['srt', srtColour()],
    // Enhanced LRC: each line, then each word with its own time, for karaoke-style lyric videos.
    elrc: () => ['lrc', [...lrcHead(), ...(result.ly ? result.ly.lines.map((l) => lrcStamp(l.start + result.ly.shift) + l.words.filter((w) => !(w.gid && !w.rd)).map((w, k) => `${k && w.sp ? ' ' : ''}<${lrcStamp(w.t + result.ly.shift).slice(1, -1)}>${w.rd ? w.base : w.w}`).join('')) : result.segs.map((x) => lrcStamp(x.start) + x.text))].join('\n') + '\n'],
    csv: () => ['csv', '\ufeff' + ['start_seconds,end_seconds,start,text', ...result.segs.map((x) => [x.start.toFixed(2), x.end.toFixed(2), stamp(x.start), csvCell(x.text)].join(','))].join('\n') + '\n'],
    json: () => ['json', JSON.stringify({ language: result.lang, segments: result.segs.map((x) => ({ start: +x.start.toFixed(2), end: +x.end.toFixed(2), text: x.text })), text: plain(false) }, null, 2)],
  };
  const lrc = () => result.ly ? [...lrcHead(), ...result.ly.lines.map((l) => lrcStamp(l.start + result.ly.shift) + l.text)].join('\n') + '\n' : [`[ti:${fileBase.replace(/[-_]+/g, ' ')}]`, '[by:YT Tools transcript]', ...result.segs.map((x) => lrcStamp(x.start) + x.text)].join('\n') + '\n';
  // a cue's end: at least a short moment on screen, but never past the next cue's start
  const cueEnd = (i) => { const x = result.segs[i], nx = result.segs[i + 1], minDur = result.ly?.style === 'word' ? 0.1 : 0.5; let e = Math.max(x.end, x.start + minDur); if (nx) e = Math.min(e, Math.max(x.start + 0.05, nx.start)); return e; };
  const srt = () => result.segs.map((x, i) => `${i + 1}\n${stamp(x.start, true)} --> ${stamp(cueEnd(i), true)}\n${x.text}\n`).join('\n');
  const save = (name, body) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([body], { type: 'text/plain;charset=utf-8' })); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };
  out.addEventListener('click', (e) => {
    if (e.target.closest('[data-tr-stop]')) { run++; out.innerHTML = '<p class="muted">Stopped.</p>'; return; }
    const b = e.target.closest('[data-tr]'); if (!b || !result) return;
    const k = b.dataset.tr;
    if (k === 'copy-times') copyText(plain(true), b);
    if (k === 'copy-plain') copyText(plain(false), b);
    if (k === 'dl') { const f = $('tr-fmt').value, [ext, body] = TR_MAKE[f](); save(`${dlBase()}${f === 'times' ? '-with-times' : f === 'elrc' ? '-karaoke' : f === 'srtc' ? '-colour' : ''}.${ext}`, body); }
  });
  const LY_NOTES = { line: 'Each line lights up when it’s sung; downloads have one entry per line.', word: 'Each word lights up as it’s sung; downloads are timed word by word (LRC becomes karaoke LRC).' };
  let lyPick = 'line';
  $('ly-style-pre').addEventListener('click', (e) => { const b = e.target.closest('[data-ly-pre]'); if (!b) return; setLyStyle(b.dataset.lyPre); });
  // one choice, mirrored in the setup row and the results row
  function setLyStyle(v) {
    lyPick = v;
    document.querySelectorAll('[data-ly-pre],[data-ly-style]').forEach((x) => x.classList.toggle('on', (x.dataset.lyPre || x.dataset.lyStyle) === v));
    $('ly-pre-note').textContent = LY_NOTES[v]; if ($('ly-style-note')) $('ly-style-note').textContent = LY_NOTES[v];
    // the sung-word colour and karaoke style only apply word by word
    ['ly-c-hi-wrap', 'ly-c-kara-wrap'].forEach((id) => { if ($(id)) $(id).hidden = v !== 'word'; });
    if (result?.ly) { result.ly.style = v; syncSegs(); drawLyLines(); lyFollow(); paintColPrev(); }
  }
  $('tr-task').addEventListener('click', (e) => {
    const b = e.target.closest('[data-trtask]'); if (!b) return;
    document.querySelectorAll('#tr-task [data-trtask]').forEach((x) => x.classList.toggle('on', x === b));
    const ly = b.dataset.trtask === 'lyrics';
    $('tr-lyrics-wrap').hidden = !ly; $('ly-style-pre-wrap').hidden = !ly; $('tr-mode').closest('label').hidden = ly; $('tr-translate').closest('label').hidden = ly; $('tr-words').closest('label').hidden = ly; document.querySelectorAll('.tr-song').forEach((x) => { x.hidden = !ly; }); if (ly) $('tr-translate').checked = false;
    $('tr-pick').textContent = ly ? 'Choose the song' : 'Choose a video or audio file';
    dropHint(ly ? lastSong : null);
  });
  $('tr-pick').addEventListener('click', () => $('tr-file').click());
  $('tr-file').addEventListener('change', (e) => { go(e.target.files[0]); e.target.value = ''; });
  const card = $('kit-transcript');
  card.addEventListener('dragover', (e) => { e.preventDefault(); $('tr-drop').classList.add('over'); });
  card.addEventListener('dragleave', (e) => { if (!card.contains(e.relatedTarget)) $('tr-drop').classList.remove('over'); });
  card.addEventListener('drop', (e) => { e.preventDefault(); $('tr-drop').classList.remove('over'); go(e.dataTransfer.files[0]); });
}
fetch('/api/config').then((r) => r.json()).then((c) => {
  if (!c.ok) return;
  $('site-name').textContent = c.name;
  document.title = c.name;
  document.documentElement.dataset.badges = c.timeBadges || 'all';
  $('credit-top').textContent = c.credit;
  $('credit-foot').textContent = c.credit;
}).catch(() => {});
fillCountries($('o-region'), 'WW'); fillCountries($('kw-region'), visitorRegion()); fillCountries($('top-region'), visitorRegion());
setMode('trending');
titleCount();
seo(); chapters(); ypp(); titlesCompare();
calc();
drawSlots();
drawPreviews();
route();

// ---------- Mix maker: many songs into one long file, with YouTube chapters ----------
(() => {
  if (!$('kit-mix')) return;
  // icons: Lucide (lucide.dev, ISC licence), drawn inline in the site's line style
  const IC = {"play": "<path d=\"M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z\"/>", "pause": "<rect x=\"14\" y=\"3\" width=\"5\" height=\"18\" rx=\"1\"/> <rect x=\"5\" y=\"3\" width=\"5\" height=\"18\" rx=\"1\"/>", "lock": "<rect width=\"18\" height=\"11\" x=\"3\" y=\"11\" rx=\"2\" ry=\"2\"/> <path d=\"M7 11V7a5 5 0 0 1 10 0v4\"/>", "unlock": "<rect width=\"18\" height=\"11\" x=\"3\" y=\"11\" rx=\"2\" ry=\"2\"/> <path d=\"M7 11V7a5 5 0 0 1 9.9-1\"/>", "reset": "<path d=\"M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8\"/> <path d=\"M3 3v5h5\"/>", "reverb": "<path d=\"M16.247 7.761a6 6 0 0 1 0 8.478\"/> <path d=\"M19.075 4.933a10 10 0 0 1 0 14.134\"/> <path d=\"M4.925 19.067a10 10 0 0 1 0-14.134\"/> <path d=\"M7.753 16.239a6 6 0 0 1 0-8.478\"/> <circle cx=\"12\" cy=\"12\" r=\"2\"/>", "bass": "<rect width=\"16\" height=\"20\" x=\"4\" y=\"2\" rx=\"2\"/> <path d=\"M12 6h.01\"/> <circle cx=\"12\" cy=\"14\" r=\"4\"/> <path d=\"M12 14h.01\"/>", "d8": "<path d=\"M20.341 6.484A10 10 0 0 1 10.266 21.85\"/> <path d=\"M3.659 17.516A10 10 0 0 1 13.74 2.152\"/> <circle cx=\"12\" cy=\"12\" r=\"3\"/> <circle cx=\"19\" cy=\"5\" r=\"2\"/> <circle cx=\"5\" cy=\"19\" r=\"2\"/>", "muffle": "<path d=\"M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z\"/> <path d=\"M16 9a5 5 0 0 1 0 6\"/>", "fade": "<path d=\"M5 21v-6\"/> <path d=\"M12 21V9\"/> <path d=\"M19 21V3\"/>", "up": "<path d=\"m5 12 7-7 7 7\"/> <path d=\"M12 19V5\"/>", "down": "<path d=\"M12 5v14\"/> <path d=\"m19 12-7 7-7-7\"/>", "x": "<path d=\"M18 6 6 18\"/> <path d=\"m6 6 12 12\"/>", "grip": "<circle cx=\"9\" cy=\"12\" r=\"1\"/> <circle cx=\"9\" cy=\"5\" r=\"1\"/> <circle cx=\"9\" cy=\"19\" r=\"1\"/> <circle cx=\"15\" cy=\"12\" r=\"1\"/> <circle cx=\"15\" cy=\"5\" r=\"1\"/> <circle cx=\"15\" cy=\"19\" r=\"1\"/>"};
  const ic = (k) => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${IC[k]}</svg>`;
  let items = [], seq = 0, busy = false, lastSkipped = [];
  // ---- autosave: the list, titles, order, settings and the song files stay in this browser's own storage (on this device,
  // never uploaded), so a power cut or a closed tab doesn't lose the mix. Restore or start fresh on the next visit.
  const SAVE_FIELDS = ['mx-xf', 'mx-gap', 'mx-trim', 'mx-level', 'mx-fmt', 'mx-bits', 'mx-rate', 'mx-name', 'mx-goal', 'mx-goal-own'];
  let dbp = null, saveTimer = 0, saveOff = false, restoring = false, parked = false; // parked: the mix is finished, nothing kept
  const KEEP_DAYS = 7; // an unfinished mix that isn't picked up again is deleted after this
  const db = () => dbp || (dbp = new Promise((res, rej) => { const r = indexedDB.open('yt-tools-mix', 1); r.onupgradeneeded = () => { r.result.createObjectStore('songs'); r.result.createObjectStore('state'); }; r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }));
  const tx = async (store, mode, fn) => { const d = await db(); return new Promise((res, rej) => { const t = d.transaction(store, mode), st = t.objectStore(store), out = fn(st); t.oncomplete = () => res(out?.result); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); }); };
  const saveSong = (x) => { if (saveOff || parked) return; tx('songs', 'readwrite', (st) => st.put({ file: x.file, name: x.file.name, type: x.file.type, lastModified: x.file.lastModified }, x.id)).catch((e) => { if (e?.name === 'QuotaExceededError') { saveOff = true; $('mx-count').textContent += ' · too big to keep saved on this device'; } }); };
  const dropSong = (id) => tx('songs', 'readwrite', (st) => st.delete(id)).catch(() => {});
  function saveState() {
    if (restoring || parked) return; clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      const fields = {}; SAVE_FIELDS.forEach((id) => { const el = $(id); fields[id] = el.type === 'checkbox' ? el.checked : el.value; });
      const total = items.reduce((a, x) => a + (x.exact || x.dur || 0), 0);
      tx('state', 'readwrite', (st) => st.put({ at: Date.now(), seq, total, list: items.map((x) => ({ id: x.id, title: x.title, dur: x.dur })), fields }, 'project')).catch(() => {});
    }, 400);
  }
  async function offerRestore() {
    try {
      const p = await tx('state', 'readonly', (st) => st.get('project'));
      if (p && Date.now() - p.at > KEEP_DAYS * 864e5) { forget(); return; } // too old: delete it, don't offer it
      // tidy up: any saved song file that isn't in the saved list any more is deleted
      try { const keep = new Set((p?.list || []).map((x) => x.id)), keys = await tx('songs', 'readonly', (st) => st.getAllKeys()); await tx('songs', 'readwrite', (st) => { (keys || []).forEach((k) => { if (!keep.has(k)) st.delete(k); }); }); } catch {}
      if (!p || !p.list?.length || items.length) return;
      $('mx-resume-text').textContent = `Continue your unfinished mix? ${p.list.length} song${p.list.length === 1 ? '' : 's'}${p.total ? `, ${clock(p.total)}` : ''} · saved ${new Date(p.at).toLocaleString()}`;
      $('mx-resume').hidden = false;
    } catch {}
  }
  async function restore() {
    const p = await tx('state', 'readonly', (st) => st.get('project')); if (!p) return;
    restoring = true; $('mx-resume').hidden = true;
    Object.entries(p.fields || {}).forEach(([id, v]) => { const el = $(id); if (!el) return; if (el.type === 'checkbox') el.checked = !!v; else el.value = v; });
    $('mx-gap-wrap').hidden = $('mx-xf').value !== '0'; $('mx-bits-wrap').hidden = $('mx-fmt').value === 'mp3';
    const got = [];
    for (const it of p.list) { const rec = await tx('songs', 'readonly', (st) => st.get(it.id)); if (!rec) continue; const f = rec.file instanceof File ? rec.file : new File([rec.file], rec.name, { type: rec.type, lastModified: rec.lastModified }); got.push({ id: it.id, file: f, title: it.title, dur: it.dur || 0, exact: null }); }
    items = got; seq = Math.max(p.seq || 0, ...items.map((x) => x.id), 0); restoring = false;
    if (got.length < p.list.length) $('mx-count').textContent += ` · ${p.list.length - got.length} song(s) couldn’t be restored`;
    draw(); saveState();
  }
  async function forget() { $('mx-resume').hidden = true; try { await tx('songs', 'readwrite', (st) => st.clear()); await tx('state', 'readwrite', (st) => st.clear()); } catch {} }
  navigator.storage?.persist?.().catch(() => {});
  offerRestore();
  const clock = (t) => { t = Math.max(0, Math.floor(t + 1e-6)); const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s2 = String(t % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${s2}` : `${m}:${s2}`; };
  // A readable title from the file's own song info (MP3 ID3 tags), else from its name without the usual download clutter.
  // Keep only "Artist - Title": drop download-site names and web addresses, quality labels, "(Official Audio)"-style tags,
  // track numbers and file extensions. Real parts of a title (feat., Remix, Edit, VIP, Live) stay.
  const SITE = /\b(?:www\.)?[a-z0-9-]+\.(?:com|net|org|io|cc|to|me|co|biz|info|xyz|site|live|app|pk|in|ru|top|club|fm|lol|link|click|cloud|ws|tv|mobi|audio|music)\b/gi;
  const JUNKWORD = /\b(official|audio|video|lyrics?|lyric video|visuali[sz]er|music video|mv|copyright free( music)?|no ?copyright ?sounds|ncs release|ncs|monstercat release|free download|out now|full song|original mix|remaster(ed)?( \d{4})?|hq|hd|hi-?res|lossless|4k|8k|1080p|720p|480p|mp3|m4a|flac|wav|\d{2,3} ?kbps|\d{2,3}k|\d{2,3} ?kbit|kbps|y2mate|savefrom|ytmp3|yt1s|loader\.?to|mp3juices?|mp3skull|tubidy|snaptube|cnvmp3|ezmp3|spot(ify)?down(loader)?|spotdl|downloaded? (from|by|with|via)|download(ed)?|musify|my-?free-?mp3s?|mp3 ?download|converted|soundcloud|bandcamp|youtube|spotify)\b/i;
  function cleanTitle(raw) {
    let t = String(raw || '').replace(/\.(mp3|wav|m4a|flac|ogg|oga|aac|opus|webm|wma|aiff?)$/i, '');
    t = t.replace(/_{2,}/g, ', ').replace(/_/g, ' ').replace(/[\u200B-\u200F\uFEFF]/g, '');
    t = t.replace(SITE, ' ');
    // bracketed tags that are all clutter: (Official Audio) [NCS Release] {320kbps} 【MP3】
    t = t.replace(/[(\[{【「『]([^)\]}】」』]*)[)\]}】」』]/g, (m0, inner) => (!inner.trim() || JUNKWORD.test(inner) && (/^\s*original mix\s*$/i.test(inner) || !/\b(remix|edit|vip|mix|version|feat|ft|live|cover|acoustic|instrumental)\b/i.test(inner)) ? ' ' : m0));
    // an NCS-style genre tag just before "NCS": "RUN IT BACK Techno NCS"
    t = t.replace(/\b(tropical house|progressive house|future house|techno|house|deep house|bass house|dubstep|melodic dubstep|trap|edm|dnb|drum (?:and|&) bass|future bass|electronic|hardstyle|phonk|lo-?fi|chill|garage|glitch hop|drumstep|midtempo)\s+(?=ncs\b)/gi, '');
    // track numbers: '07 - ', '3. ', 'Track 12 ', and '01 ' with a leading zero (so '50 Cent' stays)
    t = t.replace(/^\s*(?:track\s*\d{1,3}|0\d{1,2}|\d{1,3}(?=\s*[-.)_:]))\s*[-.)_:]?\s*/i, '').replace(/\s+/g, ' ').trim();
    // " - " separated parts: keep the artist and title, drop parts that are only clutter
    const parts = t.split(/\s+[-–—|~•·]\s+|\s+-(?=\S)|(?<=\S)-\s+/).map((x) => x.trim()).filter(Boolean);
    const keep = parts.filter((x) => { const rest = x.replace(new RegExp(JUNKWORD.source, 'gi'), '').replace(/[^\p{L}\p{N}]+/gu, ''); return rest.length > 0; })
      .map((x) => x.replace(new RegExp('\\s*\\b(?:' + JUNKWORD.source.slice(3, -3) + ')\\b\\s*$', 'gi'), '').replace(/\s*[-–—|,]+\s*$/, '').trim()).filter(Boolean);
    return keep.join(' - ').replace(/\s{2,}/g, ' ').replace(/^[\s,.-]+|[\s,.-]+$/g, '').trim();
  }
  const cleanName = (name) => cleanTitle(name) || name.replace(/\.[a-z0-9]{2,5}$/i, '');
  async function id3(file) {
    try {
      const b = new Uint8Array(await file.slice(0, 262144).arrayBuffer());
      if (b[0] !== 73 || b[1] !== 68 || b[2] !== 51) return null;
      const ver = b[3], size = ((b[6] & 127) << 21) | ((b[7] & 127) << 14) | ((b[8] & 127) << 7) | (b[9] & 127), tags = {};
      const text = (d) => { const enc = d[0], body = d.subarray(1); try { return new TextDecoder(enc === 1 || enc === 2 ? (enc === 2 ? 'utf-16be' : 'utf-16') : enc === 3 ? 'utf-8' : 'latin1').decode(body).replace(/\0+$/g, '').replace(/\0/g, ' / ').trim(); } catch { return ''; } };
      for (let o = 10; o + 10 < Math.min(b.length, size + 10);) {
        const id = String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]); if (!/^[A-Z0-9]{4}$/.test(id)) break;
        const len = ver >= 4 ? ((b[o + 4] & 127) << 21) | ((b[o + 5] & 127) << 14) | ((b[o + 6] & 127) << 7) | (b[o + 7] & 127) : (b[o + 4] << 24) | (b[o + 5] << 16) | (b[o + 6] << 8) | b[o + 7];
        if (len <= 0 || o + 10 + len > b.length) break;
        if (id === 'TIT2' || id === 'TPE1') tags[id] = text(b.subarray(o + 10, o + 10 + len));
        o += 10 + len;
      }
      const title = cleanTitle(tags.TIT2), artist = cleanTitle(tags.TPE1);
      if (!title) return null;
      return artist && !title.toLowerCase().startsWith(artist.toLowerCase()) ? `${artist} - ${title}` : title;
    } catch { return null; }
  }
  const metaDur = (file) => new Promise((res) => { const a = new Audio(), u = URL.createObjectURL(file); a.preload = 'metadata'; a.onloadedmetadata = () => { res(isFinite(a.duration) ? a.duration : 0); URL.revokeObjectURL(u); }; a.onerror = () => { res(0); URL.revokeObjectURL(u); }; a.src = u; });
  async function add(files, force = false) {
    // from a folder: its songs in name order (01, 02, … or A–Z); anything that isn't audio is skipped
    const list = [...files].filter((f) => /^audio\//.test(f.type) || /\.(mp3|wav|m4a|flac|ogg|oga|aac|opus|webm)$/i.test(f.name))
      .sort((a, b) => (a.webkitRelativePath || a.name).localeCompare(b.webkitRelativePath || b.name, undefined, { numeric: true, sensitivity: 'base' }));
    if (!list.length) return;
    // the same file again (same name and size) is skipped, unless asked to add it anyway
    const key = (f) => `${f.name}|${f.size}`, have = new Set(items.map((x) => key(x.file))), skipped = [];
    for (const f of list) { if (!force && have.has(key(f))) { skipped.push(f); continue; } have.add(key(f)); const it = { id: ++seq, file: f, title: cleanName(f.name), dur: 0, exact: null }; items.push(it); if (!parked) saveSong(it); }
    if (parked && list.length) { parked = false; items.forEach(saveSong); } // more songs after a finished mix: keep the new list safe again
    $('mx-resume').hidden = true;
    lastSkipped = skipped; $('mx-dupe').hidden = !skipped.length;
    if (skipped.length) $('mx-dupe-text').textContent = `Already in the list, so not added again: ${skipped.slice(0, 3).map((f) => cleanName(f.name)).join(', ')}${skipped.length > 3 ? ` and ${skipped.length - 3} more` : ''}.`;
    draw();
    await Promise.all(items.filter((x) => !x.dur).map(async (x) => { const [t, d] = await Promise.all([id3(x.file), metaDur(x.file)]); if (t) x.title = t; x.dur = d; }));
    draw();
  }
  const snd = { lock: true, verb: false, bass: false, d8: false, muffle: false, fade: false };
  let fxStage = false; // the first mix is always the normal version; effects apply to the version made after it
  function opts(withFx = fxStage) {
    const xf = items.length > 1 ? +$('mx-xf').value : 0, speed = withFx ? +$('mx-speed').value : 1, pitch = withFx ? (snd.lock ? speed : +$('mx-pitch').value) : 1;
    return { xf, gap: xf || items.length < 2 ? 0 : +$('mx-gap').value, trim: $('mx-trim').checked, level: $('mx-level').checked, fmt: $('mx-fmt').value, bits: +$('mx-bits').value, rate: +$('mx-rate').value,
      speed, pitch, vol: withFx ? +$('mx-vol').value : 50, verb: withFx && snd.verb ? 0.32 : 0, bass: withFx && snd.bass ? 8 : 0, d8: withFx && snd.d8, muffle: withFx && snd.muffle, fade: withFx && snd.fade };
  }
  const fxOn = (o) => o.speed !== 1 || o.pitch !== 1 || o.bass || o.d8 || o.verb || o.muffle || o.fade || o.vol !== 50;
  const fxLabel = (o) => [o.speed > 1 && o.pitch > 1 ? 'Nightcore' : o.speed < 1 && o.pitch < 1 ? 'Slowed' : o.speed !== 1 ? (o.speed > 1 ? 'Sped Up' : 'Slowed') : o.pitch !== 1 ? (o.pitch > 1 ? 'Pitched Up' : 'Pitched Down') : '', o.verb && o.speed < 1 ? '+ Reverb' : o.verb ? 'Reverb' : '', o.bass ? 'Bass Boosted' : '', o.d8 ? '8D' : '', o.muffle ? 'Muffled' : '', o.fade ? 'Faded' : '', o.vol > 50 ? 'Louder' : o.vol < 50 ? 'Quieter' : ''].filter(Boolean).join(' ').replace(/^\+ /, '');
  // Time-stretch (WSOLA): a new length without changing pitch. Overlapping slices of the song are laid down at the new pace,
  // each nudged to where it lines up best with the last, so the sound stays smooth.
  function stretch(L, R, f) {
    if (Math.abs(f - 1) < 1e-3) return [L, R];
    const N = 2048, Ho = 512, S = 256, len = L.length, outLen = Math.ceil(len * f), w = new Float32Array(N).map((_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
    const oL = new Float32Array(outLen + N), oR = new Float32Array(outLen + N), nm = new Float32Array(outLen + N);
    const D = 4, dm = new Float32Array(Math.ceil(len / D)); for (let i = 0; i < dm.length; i++) dm[i] = (L[i * D] + R[i * D]) * 0.5;
    const C = 256; let prev = -1;
    for (let o = 0; o < outLen; o += Ho) {
      let pos = Math.min(Math.max(0, Math.round(o / f)), Math.max(0, len - N));
      if (prev >= 0) { // line this slice up with the natural continuation of the last one
        const nat = Math.min(prev + Ho, len - N), a0 = Math.floor(nat / D); let best = 0, bestV = -Infinity;
        for (let dlt = -S; dlt <= S; dlt += D) { const b0 = Math.floor((pos + dlt) / D); if (b0 < 0 || (pos + dlt) > len - N) continue; let v = 0; for (let k = 0; k < C && a0 + k < dm.length && b0 + k < dm.length; k++) v += dm[a0 + k] * dm[b0 + k]; if (v > bestV) { bestV = v; best = dlt; } }
        pos = Math.min(Math.max(0, pos + best), Math.max(0, len - N));
      }
      for (let k = 0; k < N && pos + k < len; k++) { oL[o + k] += L[pos + k] * w[k]; oR[o + k] += R[pos + k] * w[k]; nm[o + k] += w[k]; }
      prev = pos;
    }
    for (let k = 0; k < outLen; k++) if (nm[k] > 1e-4) { oL[k] /= nm[k]; oR[k] /= nm[k]; }
    return [oL.subarray(0, outLen), oR.subarray(0, outLen)];
  }
  // Effects, rendered in the browser's audio engine: pitch (playback rate), bass boost, muffle, 8D, reverb; then the time-stretch
  // brings the length to the chosen speed (locked: no stretch, the classic Nightcore / slowed sound).
  async function applyFx(L, R, rate, o) {
    const n = Math.ceil(L.length / o.pitch) + (o.verb ? Math.round(rate * 2.6) : 0), off = new OfflineAudioContext(2, n, rate), b = off.createBuffer(2, L.length, rate); // room for the reverb to fade out
    b.copyToChannel(L, 0); b.copyToChannel(R, 1);
    const src = off.createBufferSource(); src.buffer = b; src.playbackRate.value = o.pitch; let node = src;
    if (o.bass) { const sh = off.createBiquadFilter(); sh.type = 'lowshelf'; sh.frequency.value = 110; sh.gain.value = o.bass; node.connect(sh); node = sh; }
    if (o.muffle) { const lp = off.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 650; lp.Q.value = 0.8; node.connect(lp); node = lp; }
    if (o.d8) {
      const mono = off.createGain(); mono.channelCount = 1; mono.channelCountMode = 'explicit'; mono.channelInterpretation = 'speakers';
      const pan = off.createStereoPanner(), secs = n / rate, steps = Math.max(2, Math.ceil(secs * 20)), curve = new Float32Array(steps);
      for (let k = 0; k < steps; k++) curve[k] = Math.sin((2 * Math.PI * (k / 20)) / 8) * 0.9; // one full circle every 8 s
      pan.pan.setValueCurveAtTime(curve, 0, secs); node.connect(mono); mono.connect(pan); node = pan;
    }
    if (o.verb) {
      const conv = off.createConvolver(); conv.buffer = room(off, rate); const wet = off.createGain(), dry = off.createGain(); wet.gain.value = o.verb * 0.5; dry.gain.value = 1 - o.verb * 0.35;
      node.connect(conv); conv.connect(wet); wet.connect(off.destination); node.connect(dry); dry.connect(off.destination);
    } else node.connect(off.destination);
    src.start(); const r = await off.startRendering();
    return stretch(r.getChannelData(0), r.getChannelData(1), o.pitch / o.speed);
  }
  // a generated room for the reverb
  function room(ctx, rate) { const len = Math.round(rate * 2.6), ir = ctx.createBuffer(2, len, rate); for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let k = 0; k < len; k++) d[k] = (Math.random() * 2 - 1) * Math.pow(1 - k / len, 3.2); } return ir; }

  // ---- live preview: hear the settings while moving the sliders ----
  const PS_CODE = `class PS extends AudioWorkletProcessor{static get parameterDescriptors(){return[{name:'ratio',defaultValue:1,minValue:0.25,maxValue:4}]}
constructor(){super();this.W=2048;this.S=8192;this.b=[new Float32Array(8192),new Float32Array(8192)];this.w=0;this.ph=0}
process(ins,outs,p){const i=ins[0],o=outs[0];if(!i||!i.length)return true;const r=p.ratio[0],W=this.W,S=this.S;
for(let n=0;n<o[0].length;n++){for(let c=0;c<o.length;c++)this.b[c][this.w]=(i[c]||i[0])[n];
if(Math.abs(r-1)<1e-3){for(let c=0;c<o.length;c++)o[c][n]=(i[c]||i[0])[n]}else{this.ph=(this.ph+(1-r)/W+1)%1;const p1=this.ph,p2=(p1+.5)%1,g1=Math.sin(Math.PI*p1)**2,g2=Math.sin(Math.PI*p2)**2;
for(let c=0;c<o.length;c++){const b=this.b[c],rd=(d)=>{let x=this.w-d;x=((x%S)+S)%S;const a=Math.floor(x),f=x-a;return b[a]*(1-f)+b[(a+1)%S]*f};o[c][n]=rd(p1*W+2)*g1+rd(p2*W+2)*g2}}
this.w=(this.w+1)%S}return true}}registerProcessor('mx-ps',PS)`;
  let pv = null, pvItem = null, lastMix = null, fxLines = '';
  async function previewGraph() {
    if (pv) return pv;
    const ctx = new (window.AudioContext || window.webkitAudioContext)(), el = new Audio(); el.crossOrigin = 'anonymous';
    const src = ctx.createMediaElementSource(el); let ps = null;
    try { await ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([PS_CODE], { type: 'text/javascript' }))); ps = new AudioWorkletNode(ctx, 'mx-ps', { outputChannelCount: [2] }); } catch {}
    const bass = ctx.createBiquadFilter(); bass.type = 'lowshelf'; bass.frequency.value = 110;
    const muf = ctx.createBiquadFilter(); muf.type = 'lowpass'; muf.Q.value = 0.8;
    const stereo = ctx.createGain(), mono = ctx.createGain(); mono.channelCount = 1; mono.channelCountMode = 'explicit';
    const pan = ctx.createStereoPanner(), lfo = ctx.createOscillator(), lfoAmt = ctx.createGain(); lfo.frequency.value = 1 / 8; lfoAmt.gain.value = 0.9; lfo.connect(lfoAmt); lfoAmt.connect(pan.pan); lfo.start();
    const d8in = ctx.createGain(), mix = ctx.createGain(), conv = ctx.createConvolver(), wet = ctx.createGain(), dry = ctx.createGain(), vol = ctx.createGain();
    conv.buffer = room(ctx, ctx.sampleRate);
    (ps ? (src.connect(ps), ps) : src).connect(bass); bass.connect(muf);
    muf.connect(stereo); stereo.connect(mix); muf.connect(d8in); d8in.connect(mono); mono.connect(pan); pan.connect(mix);
    mix.connect(dry); dry.connect(vol); mix.connect(conv); conv.connect(wet); wet.connect(vol); vol.connect(ctx.destination);
    pv = { ctx, el, ps, bass, muf, stereo, d8in, wet, dry, vol };
    el.addEventListener('ended', () => { $('mx-play').innerHTML = ic('play'); });
    return pv;
  }
  function previewApply() {
    if (!pv) return; const o = opts(true), t = pv.ctx.currentTime;
    pv.el.preservesPitch = pv.el.mozPreservesPitch = pv.el.webkitPreservesPitch = !snd.lock; // locked: pitch moves with speed
    pv.el.playbackRate = o.speed;
    if (pv.ps) pv.ps.parameters.get('ratio').setValueAtTime(snd.lock ? 1 : o.pitch, t);
    pv.bass.gain.setTargetAtTime(o.bass, t, 0.03); pv.muf.frequency.setTargetAtTime(o.muffle ? 650 : 20000, t, 0.03);
    pv.stereo.gain.setTargetAtTime(o.d8 ? 0 : 1, t, 0.03); pv.d8in.gain.setTargetAtTime(o.d8 ? 1 : 0, t, 0.03);
    pv.wet.gain.setTargetAtTime(o.verb * 0.5, t, 0.03); pv.dry.gain.setTargetAtTime(1 - o.verb * 0.35, t, 0.03);
    pv.vol.gain.setTargetAtTime(Math.pow(o.vol / 50, 2), t, 0.03);
  }
  function previewSong(x) {
    pvItem = x; $('mx-prevname').textContent = x ? `Preview: ${x.title}` : '';
    if (pv) { pv.el.pause(); $('mx-play').innerHTML = ic('play'); if (pv.url) URL.revokeObjectURL(pv.url); pv.url = null; }
  }
  $('mx-play').addEventListener('click', async () => {
    const g = await previewGraph(); if (g.ctx.state === 'suspended') g.ctx.resume().catch(() => {}); // don't wait on it: with no sound device it never finishes
    if (!pvItem) { if (!lastMix) return; previewSong({ title: 'your mix', file: lastMix }); }
    if (!g.url) { g.url = URL.createObjectURL(pvItem.file); g.el.src = g.url; }
    if (g.el.paused) {
      previewApply();
      try { await g.el.play(); $('mx-play').innerHTML = ic('pause'); }
      catch { $('mx-prevname').textContent = 'The browser didn’t allow playback. Click Play again, or check that sound is on.'; }
    } else { g.el.pause(); $('mx-play').innerHTML = ic('play'); }
  });
  const showSound = () => {
    const sp = +$('mx-speed').value; if (snd.lock) $('mx-pitch').value = String(sp);
    $('mx-speed-v').textContent = sp.toFixed(2) + '×'; $('mx-pitch-v').textContent = (+$('mx-pitch').value).toFixed(2) + '×'; $('mx-vol-v').textContent = $('mx-vol').value;
    $('mx-lock').innerHTML = ic(snd.lock ? 'lock' : 'unlock'); $('mx-lock').classList.toggle('on', snd.lock); $('mx-lock').setAttribute('aria-pressed', String(snd.lock));
    document.querySelectorAll('[data-mxt]').forEach((b) => { const on = !!snd[b.dataset.mxt]; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
    $('mx-soundnote').textContent = snd.lock ? 'Locked: speed and pitch move together (the classic Nightcore / slowed sound). Unlock the lock to change one without the other.' : 'Unlocked: speed changes keep the pitch, and pitch changes keep the speed.';
    previewApply(); soundButton();
  };
  function soundButton() { const o = opts(true), b = $('mx-make-fx'); b.disabled = busy || !fxOn(o); b.textContent = b.disabled ? 'Pick a sound first' : `Make the ${fxLabel(o) || 'new'} version`; }
  const markPreset = (k) => document.querySelectorAll('[data-mxp]').forEach((x) => x.classList.toggle('on', x.dataset.mxp === k));
  $('mx-sound').addEventListener('input', (e) => { markPreset(null); if (e.target.id === 'mx-pitch' && snd.lock) { $('mx-speed').value = e.target.value; } showSound(); });
  $('mx-sound').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b || b.id === 'mx-play') return;
    markPreset(b.dataset.mxp || null);
    if (b.id === 'mx-lock') { snd.lock = !snd.lock; if (snd.lock) $('mx-pitch').value = $('mx-speed').value; }
    else if (b.dataset.mxt) snd[b.dataset.mxt] = !snd[b.dataset.mxt];
    else if (b.dataset.mxreset) $('mx-' + b.dataset.mxreset).value = '1';
    else if (b.dataset.mxp) {
      const P = { normal: [1, 1, true, {}], nightcore: [1.25, 1.25, true, {}], slowed: [0.8, 0.8, true, { verb: true }], bass: [1, 1, true, { bass: true }], '8d': [1, 1, true, { d8: true }] }[b.dataset.mxp];
      $('mx-speed').value = String(P[0]); $('mx-pitch').value = String(P[1]); snd.lock = P[2]; Object.assign(snd, { verb: false, bass: false, d8: false, muffle: false, fade: snd.fade }, P[3]);
    }
    showSound();
  });
  // start times: each song starts where its crossfade (or the gap before it) starts
  function starts(useExact) {
    const o = opts(); let t = 0; return items.map((x, i) => { const s0 = t, d = (useExact && x.exact) || (x.dur || 0) / o.speed; t += d + o.gap - (i + 1 < items.length ? Math.min(o.xf, d / 3) : 0); return s0; });
  }
  function chapters() {
    const st = starts(true), o = opts(), len = (x) => x.exact || (x.dur || 0) / o.speed; const total = items.reduce((a, x, i) => a + len(x) - (i ? Math.min(o.xf, len(x) / 3) : 0) + (i ? o.gap : 0), 0);
    const single = items.length === 1; $('mx-chbox').hidden = single; $('mx-make').textContent = single ? 'Make the file' : 'Make the mix';
    $('mx-xf').closest('label').hidden = single; $('mx-gap-wrap').hidden = single || o.xf !== 0 || $('mx-xf').value !== '0';
    $('mx-name').placeholder = single ? `${items[0].title}${fxOn(o) ? ` (${fxLabel(o)})` : ''}` : 'e.g. Late night study mix';
    const made = items.length && items.every((x) => x.exact && x.start != null);
    const lines = items.map((x, i) => `${clock(made ? x.start : st[i])} ${x.title}`); // after a mix: the exact times from the file
    const exact = items.length && items.every((x) => x.exact);
    const notes = [];
    if (items.length < 3) notes.push('YouTube needs at least 3 chapters.');
    if (items.some((x) => (x.exact || x.dur) && (x.exact || x.dur) < 10)) notes.push('Every chapter must be at least 10 seconds long, so very short tracks won’t work as chapters.');
    $('mx-ch').value = lines.join('\n');
    $('mx-chnote').textContent = [exact ? 'Exact times from the finished mix. Paste these into your video’s description.' : 'Times so far come from the song lengths; after “Make the mix” they’re exact (trimmed silence included).', ...notes].join(' ');
    // target length: how full the mix is, and about how many more songs it needs (at these songs' average length)
    const gsel = $('mx-goal').value, goal = gsel === 'custom' ? Math.max(0, +$('mx-goal-own').value || 0) * 60 : +gsel;
    $('mx-goal-own-wrap').hidden = gsel !== 'custom';
    const bar = $('mx-bar'), gt = $('mx-goaltext'); bar.hidden = !goal;
    if (goal) {
      const known = items.filter((x) => x.exact || x.dur), avg = known.length ? known.reduce((a, x) => a + (x.exact || x.dur), 0) / known.length - (o.xf ? Math.min(o.xf, 10) : -o.gap) : 0, left = goal - total;
      const pct = Math.min(100, (total / goal) * 100); bar.querySelector('i').style.width = pct + '%'; bar.setAttribute('aria-valuenow', String(Math.round(pct))); bar.classList.toggle('full', left <= 0);
      gt.textContent = left > 0 ? `${clock(total)} of ${clock(goal)} · ${clock(left)} to go${avg > 0 ? ` · about ${Math.ceil(left / avg)} more song${Math.ceil(left / avg) === 1 ? '' : 's'}` : ''}` : `${clock(total)} · target of ${clock(goal)} reached${left < -1 ? ` (${clock(-left)} over)` : ''}`;
    } else gt.textContent = '';
    const mins = total / 60, rate = o.rate, mb = { mp3: (320 / 8) * total / 1000, wav: (rate * 2 * (o.bits / 8) * total) / 1e6 };
    $('mx-size').textContent = total ? `about ${clock(total)} long · ${o.fmt === 'wav' ? '' : `MP3 ≈ ${Math.round(mb.mp3)} MB`}${o.fmt === 'both' ? ' · ' : ''}${o.fmt === 'mp3' ? '' : `WAV ≈ ${mb.wav > 1000 ? (mb.wav / 1000).toFixed(1) + ' GB' : Math.round(mb.wav) + ' MB'}`}` : '';
    return { mins };
  }
  function draw() {
    $('mx-body').hidden = !items.length; saveState();
    if (!busy && lastMix && !items.every((x) => x.exact)) { $('mx-sound').hidden = true; lastMix = null; previewSong(null); }
    $('mx-count').textContent = `${items.length} song${items.length === 1 ? '' : 's'} · click a title to rename it`;
    $('mx-backup').textContent = parked ? 'Mix finished · the backup was deleted to free up space' : saveOff ? 'Too big to back up on this device' : 'Backed up on this device · deleted when your mix is done, or after 7 days';
    const st = starts(true), tkey = (t) => fold(t).replace(/[^\p{L}\p{N}]+/gu, ''), seen = new Map(), dupe = new Set();
    // a likely duplicate: the whole "Artist - Title" matches AND the length is within 5 s (other songs by the same artist, or a
    // remix / live / extended version with the same name but another length, are not flagged)
    items.forEach((x) => { const k = tkey(x.title); if (!k) return; const prev = (seen.get(k) || []).filter((y) => !x.dur || !y.dur || Math.abs(x.dur - y.dur) <= 5); prev.forEach((y) => { dupe.add(x.id); dupe.add(y.id); }); seen.set(k, [...(seen.get(k) || []), x]); });
    $('mx-list').innerHTML = items.map((x, i) => `<li data-id="${x.id}"${dupe.has(x.id) ? ' class="dupe"' : ''}><span class="mx-grip" title="Drag to move up or down" aria-hidden="true">${ic('grip')}</span><span class="mx-at">${clock(st[i])}</span><input class="mx-title" data-mx-title="${x.id}" value="${esc(x.title)}" aria-label="Song title" title="Click to rename"><span class="mx-dur muted">${dupe.has(x.id) ? '<b class="mx-dupetag" title="Another song in the list has the same title">Duplicate?</b> ' : ''}${x.dur ? clock(x.exact || x.dur) : '…'}</span>
      <button type="button" class="ly-n" data-mx-del="${x.id}" aria-label="Remove">${ic('x')}</button></li>`).join('');
    chapters();
  }
  const move = (id, by) => { const i = items.findIndex((x) => x.id === id), j = i + by; if (i < 0 || j < 0 || j >= items.length) return; [items[i], items[j]] = [items[j], items[i]]; items.forEach((x) => { x.exact = null; x.start = null; }); draw(); };
  // Drag a song up or down with the mouse (or a finger): grab the row anywhere except its title box. The row follows the
  // pointer, the others slide aside, and the list scrolls by itself near its top or bottom edge.
  let dragId = null; const list = $('mx-list');
  list.addEventListener('pointerdown', (e) => {
    const li = e.target.closest('li'); if (!li || busy || e.button > 0 || e.target.closest('input, button')) return;
    const rows = [...list.children], from = rows.indexOf(li), y0 = e.clientY, h = li.getBoundingClientRect().height + 2;
    let moving = false, to = from, raf = 0, lastY = y0;
    const place = () => {
      const lr = list.getBoundingClientRect(), dy = lastY - y0 + (list.scrollTop - sc0);
      li.style.transform = `translateY(${dy}px)`;
      to = Math.max(0, Math.min(rows.length - 1, from + Math.round(dy / h)));
      rows.forEach((r, k) => { if (r === li) return; const shift = from < to && k > from && k <= to ? -h : from > to && k < from && k >= to ? h : 0; r.style.transform = shift ? `translateY(${shift}px)` : ''; });
      // scroll the list when dragging near its edges
      const edge = 40, v = lastY < lr.top + edge ? -12 : lastY > lr.bottom - edge ? 12 : 0;
      if (v) { list.scrollTop += v; raf = requestAnimationFrame(place); } else raf = 0;
    };
    const sc0 = list.scrollTop;
    const move = (ev) => {
      lastY = ev.clientY;
      if (!moving) { if (Math.abs(lastY - y0) < 5) return; moving = true; dragId = +li.dataset.id; li.classList.add('dragging'); list.classList.add('sorting'); li.setPointerCapture?.(e.pointerId); }
      ev.preventDefault(); if (!raf) place();
    };
    const up = () => {
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); cancelAnimationFrame(raf);
      rows.forEach((r) => { r.style.transform = ''; }); li.classList.remove('dragging'); list.classList.remove('sorting'); dragId = null;
      if (moving && to !== from) { const [it] = items.splice(from, 1); items.splice(to, 0, it); items.forEach((x) => { x.exact = null; x.start = null; }); draw(); }
    };
    window.addEventListener('pointermove', move, { passive: false }); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
  });
  $('mx-pick').addEventListener('click', () => $('mx-file').click());

  $('mx-file').addEventListener('change', (e) => { add(e.target.files); e.target.value = ''; });
  const drop = $('mx-drop');
  drop.addEventListener('dragover', (e) => { if (dragId != null) return; e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  // a dropped folder: read every file inside it (and its subfolders)
  const readEntry = (en) => new Promise((res) => {
    if (en.isFile) return en.file((f) => { try { Object.defineProperty(f, 'webkitRelativePath', { value: en.fullPath.replace(/^\//, '') }); } catch {} res([f]); }, () => res([]));
    if (!en.isDirectory) return res([]);
    const r = en.createReader(), all = []; const more = () => r.readEntries(async (ents) => { if (!ents.length) { res((await Promise.all(all.map(readEntry))).flat()); return; } all.push(...ents); more(); }, () => res([])); more();
  });
  drop.addEventListener('drop', async (e) => {
    e.preventDefault(); drop.classList.remove('over');
    const ents = [...(e.dataTransfer.items || [])].map((it) => it.webkitGetAsEntry?.()).filter(Boolean);
    add(ents.some((x) => x.isDirectory) ? (await Promise.all(ents.map(readEntry))).flat() : e.dataTransfer.files);
  });
  $('kit-mix').addEventListener('click', (e) => {
    if (busy) return;
    const t = e.target.closest('button'); if (!t) return;
    if (t.dataset.mxUp) move(+t.dataset.mxUp, -1); else if (t.dataset.mxDown) move(+t.dataset.mxDown, 1);
    else if (t.dataset.mxDel) { dropSong(+t.dataset.mxDel); items = items.filter((x) => x.id !== +t.dataset.mxDel); draw(); }
    else if (t.dataset.mx === 'sort') { items.sort((a, b) => a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: 'base' })); items.forEach((x) => { x.exact = null; x.start = null; }); draw(); }
    else if (t.dataset.mx === 'shuffle') { for (let i = items.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [items[i], items[j]] = [items[j], items[i]]; } items.forEach((x) => { x.exact = null; x.start = null; }); draw(); }
    else if (t.dataset.mx === 'dupe-add') { const f = lastSkipped; $('mx-dupe').hidden = true; add(f, true); }
    else if (t.dataset.mx === 'dupe-ok') $('mx-dupe').hidden = true;
    else if (t.dataset.mx === 'clear') { items = []; $('mx-out').innerHTML = ''; forget(); draw(); }
    else if (t.dataset.mx === 'restore') restore();
    else if (t.dataset.mx === 'fresh') forget();
    else if ('mxCopyfx' in t.dataset) navigator.clipboard?.writeText(fxLines).then(() => { t.textContent = 'Copied'; setTimeout(() => { t.textContent = 'Copy chapters'; }, 1500); });
    else if (t.dataset.mx === 'copy') navigator.clipboard?.writeText($('mx-ch').value).then(() => { t.textContent = 'Copied'; setTimeout(() => { t.textContent = 'Copy'; }, 1500); });
  });
  $('kit-mix').addEventListener('input', (e) => { saveState(); if (e.target.id === 'mx-goal-own') return chapters(); const id = e.target.dataset?.mxTitle; if (id) { const x = items.find((y) => y.id === +id); if (x) { x.title = e.target.value; chapters(); } } });
  $('kit-mix').addEventListener('change', (e) => {
    if (e.target.id === 'mx-xf') $('mx-gap-wrap').hidden = e.target.value !== '0';
    if (e.target.id === 'mx-fmt') $('mx-bits-wrap').hidden = e.target.value === 'mp3';
    if (/^mx-(xf|gap|trim|level|rate|speed|bass|8d|verb)$/.test(e.target.id)) items.forEach((x) => { x.exact = null; x.start = null; });
    if (e.target.id === 'mx-goal-own') chapters();
    if (/^mx-/.test(e.target.id)) draw();
  });

  // ---- making the mix: one song at a time (so even 50 songs fit in memory), encoded in a background worker ----
  $('mx-make').addEventListener('click', () => make(false));
  $('mx-make-fx').addEventListener('click', () => make(true));
  async function make(fx) {
    if (busy || !items.length) return; fxStage = fx;
    if (pv) { pv.el.pause(); $('mx-play').innerHTML = ic('play'); }
    const o = opts(), out = $(fx ? 'mx-out-fx' : 'mx-out'), btn = $(fx ? 'mx-make-fx' : 'mx-make'); busy = true; btn.disabled = true; $('mx-make').disabled = true;
    const est = items.reduce((a, x) => a + (x.dur || 0), 0);
    if (o.fmt !== 'mp3' && o.rate * 2 * (o.bits / 8) * est > 3.9e9) { out.innerHTML = '<p class="err">That’s too long for one WAV file (over 4 GB). Pick 16-bit, fewer songs, or MP3.</p>'; busy = false; btn.disabled = false; $('mx-make').disabled = false; return; }
    const worker = new Worker('/mix-worker.js'); let waiting = new Map(), wid = 0;
    worker.onmessage = (e) => { if (e.data.type === 'done') { waiting.get(e.data.id)?.(); waiting.delete(e.data.id); } };
    const send = (L, R) => new Promise((res) => { const id = ++wid; waiting.set(id, res); worker.postMessage({ type: 'pcm', id, L, R }, [L.buffer, R.buffer]); });
    worker.postMessage({ type: 'init', rate: o.rate, kbps: o.fmt === 'wav' ? 0 : 320, wav: o.fmt !== 'mp3', bits: o.bits });
    const ctx = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: o.rate });
    let tail = null, pos = 0; const t0 = Date.now(); let failed = [];
    const status = (i, what) => { out.innerHTML = `<p class="muted">${what} · song ${i + 1} of ${items.length}</p><div class="gbar"><i style="width:${(i / items.length) * 100}%"></i></div>`; };
    // keep a few chunks ahead of the encoder, so reading the next song overlaps with encoding this one
    const inflight = []; const sendAll = async (L, R) => { for (let i = 0; i < L.length; i += 1 << 20) { const a = L.slice(i, i + (1 << 20)), b = R.slice(i, i + (1 << 20)); pos += a.length; inflight.push(send(a, b)); if (inflight.length >= 4) await inflight.shift(); } };
    for (let i = 0; i < items.length; i++) {
      const x = items[i]; status(i, `Mixing “${esc(x.title)}”`);
      let buf; try { buf = await ctx.decodeAudioData(await x.file.arrayBuffer()); } catch { failed.push(x.title); x.exact = 0; continue; }
      let L = buf.getChannelData(0), R = buf.numberOfChannels > 1 ? buf.getChannelData(1) : buf.getChannelData(0);
      // trim silence (below about -50 dB) at both ends, keeping a short breath
      if (o.trim) { const th = 0.003; let a = 0, z = L.length - 1; while (a < z && Math.abs(L[a]) < th && Math.abs(R[a]) < th) a++; while (z > a && Math.abs(L[z]) < th && Math.abs(R[z]) < th) z--; a = Math.max(0, a - Math.round(0.05 * o.rate)); z = Math.min(L.length, z + Math.round(0.3 * o.rate)); L = L.subarray(a, z); R = R.subarray(a, z); }
      if (o.speed !== 1 || o.pitch !== 1 || o.bass || o.d8 || o.verb || o.muffle) [L, R] = await applyFx(L, R, o.rate, o);
      // even out loudness: bring each song's average level to the same target, never clipping
      let g = 1;
      if (o.level) { let e2 = 0, n = 0, pk = 0; for (let k = 0; k < L.length; k += 4) { const v = (Math.abs(L[k]) + Math.abs(R[k])) / 2; if (v > 0.01) { e2 += v * v; n++; } pk = Math.max(pk, Math.abs(L[k]), Math.abs(R[k])); } const rms = n ? Math.sqrt(e2 / n) : 0; if (rms > 0) g = Math.min(4, Math.max(0.25, 0.2 / rms)); if (pk * g > 0.98) g = 0.98 / Math.max(pk, 1e-6); }
      else { let pk = 0; for (let k = 0; k < L.length; k += 2) pk = Math.max(pk, Math.abs(L[k]), Math.abs(R[k])); if (pk > 0.98) g = 0.98 / pk; } // effects can push it over: never clip
      g *= Math.pow(o.vol / 50, 2); // volume: 50 = as it is
      { let pk = 0; for (let k = 0; k < L.length; k += 2) pk = Math.max(pk, Math.abs(L[k]), Math.abs(R[k])); if (pk * g > 0.98) g = 0.98 / pk; } // never clip
      const len = L.length, xf = i ? Math.min(Math.round(o.xf * o.rate), Math.floor(len / 3), tail ? tail[0].length : 0) : 0;
      const Lg = new Float32Array(len), Rg = new Float32Array(len); for (let k = 0; k < len; k++) { Lg[k] = L[k] * g; Rg[k] = R[k] * g; }
      // Fade: in at the very start of the mix, out at the very end
      if (o.fade) { const F = Math.min(Math.round(3 * o.rate), Math.floor(len / 3)); if (i === 0) for (let k = 0; k < F; k++) { const f = k / F; Lg[k] *= f; Rg[k] *= f; } if (i === items.length - 1) for (let k = 0; k < F; k++) { const f = k / F; Lg[len - 1 - k] *= f; Rg[len - 1 - k] *= f; } }
      buf = null;
      if (i && o.gap) await sendAll(new Float32Array(Math.round(o.gap * o.rate)), new Float32Array(Math.round(o.gap * o.rate)));
      let startAt;
      if (tail && xf) {
        // equal-power crossfade: the end of the last song under the start of this one
        const tl = tail[0].length, pre = tl - xf; if (pre > 0) await sendAll(tail[0].slice(0, pre), tail[1].slice(0, pre));
        startAt = pos;
        const mL = new Float32Array(xf), mR = new Float32Array(xf);
        for (let k = 0; k < xf; k++) { const f = k / xf, fi = Math.sin((f * Math.PI) / 2), fo = Math.cos((f * Math.PI) / 2); mL[k] = tail[0][pre + k] * fo + Lg[k] * fi; mR[k] = tail[1][pre + k] * fo + Rg[k] * fi; }
        await sendAll(mL, mR);
      } else { if (tail) await sendAll(tail[0], tail[1]); startAt = pos; }
      // keep the end of this song back for the next crossfade
      const keep = i + 1 < items.length ? Math.min(Math.round(o.xf * o.rate), Math.floor(len / 3)) : 0;
      await sendAll(Lg.slice(xf, len - keep), Rg.slice(xf, len - keep));
      tail = keep ? [Lg.slice(len - keep), Rg.slice(len - keep)] : null;
      if (fx) { x.fxStart = startAt / o.rate; x.fxOk = true; } else { x.start = startAt / o.rate; x.exact = len / o.rate; } // the two versions keep their own times
    }
    if (tail) await sendAll(tail[0], tail[1]);
    await Promise.all(inflight); ctx.close?.();
    status(items.length - 1, o.fmt === 'wav' ? 'Finishing the WAV file' : 'Finishing the MP3 (the encoder catches up)');
    const res = await new Promise((r) => { worker.onmessage = (e) => { if (e.data.type === 'result') r(e.data); else if (e.data.type === 'done') { waiting.get(e.data.id)?.(); waiting.delete(e.data.id); } }; worker.postMessage({ type: 'end' }); });
    worker.terminate();
    // exact chapters from where each song really started in the file
    const lines = fx ? items.filter((x) => x.fxOk).map((x) => `${clock(x.fxStart)} ${x.title}`) : items.filter((x) => x.exact).map((x) => `${clock(x.start)} ${x.title}`);
    if (!fx) $('mx-ch').value = lines.join('\n'); busy = false; $('mx-make').disabled = false; fxStage = false; soundButton();
    const base = ($('mx-name').value.trim() || (items.length === 1 ? `${items[0].title}${fxOn(o) ? ` (${fxLabel(o)})` : ''}` : `mix${fxOn(o) ? ` (${fxLabel(o)})` : ''}`)).replace(/[\\/:*?"<>|]+/g, '').slice(0, 80) || 'mix', total = pos / o.rate;
    const link = (blob, ext, label) => { const u = URL.createObjectURL(blob); return `<a class="btn-dl" href="${u}" download="${esc(base)}.${ext}">Download ${label} (${blob.size > 1e9 ? (blob.size / 1e9).toFixed(2) + ' GB' : Math.round(blob.size / 1e6) + ' MB'})</a>`; };
    out.innerHTML = `<p class="tr-sum"><span class="pill monetized">${items.length === 1 ? 'Ready' : 'Mix ready'}</span> <span class="muted">${clock(total)} long · ${items.length === 1 ? esc(items[0].title) : `${lines.length} songs`}${fxOn(o) ? ` · ${esc(fxLabel(o))}` : ''} · made in ${Math.round((Date.now() - t0) / 1000)} s${failed.length ? ` · couldn’t read: ${esc(failed.join(', '))}` : ''}</span></p>
      <audio controls preload="metadata" src="${URL.createObjectURL(res.mp3 || res.wav)}" class="mx-player"></audio>
      <div class="mx-dls">${res.mp3 ? link(res.mp3, 'mp3', 'MP3 · 320 kbps') : ''}${res.wav ? link(res.wav, 'wav', `WAV · ${o.bits}-bit`) : ''}${items.length > 1 ? `<a class="btn-dl ghost" href="${URL.createObjectURL(new Blob([lines.join('\n') + '\n'], { type: 'text/plain' }))}" download="${esc(base)} - chapters.txt">Download chapters (.txt)</a>` : ''}</div>`;
    if (!fx) $('mx-list').querySelectorAll('.mx-at').forEach((el, i) => { if (items[i]?.exact) el.textContent = clock(items[i].start); });
    if (fx && items.length > 1) { fxLines = lines.join('\n'); out.querySelector('.mx-dls').insertAdjacentHTML('beforeend', '<button type="button" class="ghost mx-copyfx" data-mx-copyfx>Copy chapters</button>'); out.insertAdjacentHTML('beforeend', `<p class="muted mx-chnote">The chapters are updated for this version (it plays at ${o.speed.toFixed(2)}× speed).</p>`); }
    if (!fx) $('mx-chnote').textContent = 'Exact times from the finished mix. Paste these into your video’s description.';
    if (!fx) { parked = true; forget(); $('mx-backup').textContent = 'Mix finished · the backup was deleted to free up space'; } // finished: nothing to rescue any more, free the space
    if (!fx) { lastMix = res.mp3 || res.wav; $('mx-sound').hidden = false; previewSong({ title: items.length === 1 ? items[0].title : 'your mix', file: lastMix }); $('mx-out-fx').innerHTML = ''; }
  }
})();
}
