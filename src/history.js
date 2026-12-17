// Growth history: one snapshot a day (subscribers, total views, videos) for each tracked channel.
// Stored in Cloudflare Workers KV. Free-plan limits allow about 1,000 writes a day, so tracking
// is capped and each channel gets at most one write a day.
import { CheckError, parseInput } from './checker.js';
import { resolveChannelId } from './yt.js';

const MAX_TRACKED = 400;
const MAX_POINTS = 1100;
const FORGET_AFTER_DAYS = 90; // stop tracking channels nobody has checked for this long
const DAILY_FOR_DAYS = 180; // keep daily points this long; older ones are thinned to one a week
const SEEN_REFRESH_DAYS = 3; // update "last viewed" at most this often, to save writes
const today = () => new Date().toISOString().slice(0, 10);
const daysAgo = (d) => (Date.now() - Date.parse(d + 'T00:00:00Z')) / 86400000;

// The tracked list: [{ id, seen }] where "seen" is the last day someone checked the channel.
async function getList(kv) {
  const raw = await getJSON(kv, 'tracked', []);
  return raw.map((x) => (typeof x === 'string' ? { id: x, seen: today() } : x)); // older format was plain ids
}

// Keeps recent history daily and thins anything older to one point per week.
export function compact(points) {
  const out = []; let lastWeek = null;
  for (const p of points) {
    if (daysAgo(p.d) <= DAILY_FOR_DAYS) { out.push(p); continue; }
    const t = Date.parse(p.d + 'T00:00:00Z'); const week = Math.floor(t / (7 * 86400000));
    if (week !== lastWeek) { out.push(p); lastWeek = week; }
  }
  return out.slice(-MAX_POINTS);
}

async function getJSON(kv, key, fallback) {
  try { return (await kv.get(key, 'json')) ?? fallback; } catch { return fallback; }
}

// Adds today's numbers for a channel (once a day) and starts tracking it. When all spots are taken,
// the channel nobody has checked for longest makes room. "viewed" is true when a person checked it.
export async function recordSnapshot(kv, ch, viewed = true) {
  if (!kv || !ch?.id) return { tracked: false };
  const d = today();
  let list = await getList(kv);
  let entry = list.find((x) => x.id === ch.id);
  let listChanged = false;
  if (!entry) {
    if (!viewed) return { tracked: false };
    if (list.length >= MAX_TRACKED) {
      const oldest = list.reduce((a, b) => (a.seen <= b.seen ? a : b));
      if (oldest.seen >= d) return { tracked: false, full: true }; // everything was checked today; try again tomorrow
      list = list.filter((x) => x !== oldest);
      await kv.delete('h:' + oldest.id);
    }
    entry = { id: ch.id, seen: d }; list.push(entry); listChanged = true;
  } else if (viewed && daysAgo(entry.seen) >= SEEN_REFRESH_DAYS) { entry.seen = d; listChanged = true; }
  if (listChanged) await kv.put('tracked', JSON.stringify(list));
  const key = 'h:' + ch.id;
  const points = await getJSON(kv, key, []);
  if (!points.length || points[points.length - 1].d !== d) {
    points.push({ d, s: ch.subscribers ?? null, v: ch.views ?? null, n: ch.videos ?? null });
    await kv.put(key, JSON.stringify(compact(points)));
  }
  return { tracked: true };
}

// The daily job: fetch every tracked channel's counts, 50 per YouTube lookup, and record them.
export async function snapshotAll(env, fetchFn = fetch) {
  const kv = env.HISTORY, key = env.YT_API_KEY;
  if (!kv || !key) return { done: 0 };
  // First, forget channels nobody has checked in a long time, freeing room and daily writes.
  const all = await getList(kv);
  const keep = all.filter((x) => daysAgo(x.seen) < FORGET_AFTER_DAYS);
  if (keep.length !== all.length) {
    for (const x of all) if (!keep.includes(x)) await kv.delete('h:' + x.id);
    await kv.put('tracked', JSON.stringify(keep));
  }
  const list = keep.map((x) => x.id);
  let done = 0;
  for (let i = 0; i < list.length; i += 50) {
    const ids = list.slice(i, i + 50);
    const r = await fetchFn('https://www.googleapis.com/youtube/v3/channels?' + new URLSearchParams({ part: 'statistics', id: ids.join(',') }), { headers: { 'X-goog-api-key': key } });
    if (!r.ok) break; // out of allowance or YouTube trouble: try again tomorrow
    const data = await r.json();
    for (const c of data.items || []) {
      const st = c.statistics;
      await recordSnapshot(kv, { id: c.id, subscribers: st.hiddenSubscriberCount ? null : Number(st.subscriberCount), views: Number(st.viewCount), videos: Number(st.videoCount) }, false);
      done++;
    }
  }
  return { done };
}

// History for one channel, with gains over the last day, week and month when available.
export async function channelHistory(raw, env, fetchFn = fetch) {
  if (!env.HISTORY) throw new CheckError('Growth history isn’t set up on this site yet.', 500);
  const input = parseInput(raw);
  const id = await resolveChannelId(input, env.YT_API_KEY, fetchFn);
  const points = await getJSON(env.HISTORY, 'h:' + id, []);
  const list = (await getList(env.HISTORY)).map((x) => x.id);
  const at = (daysAgo) => {
    if (!points.length) return null;
    const target = new Date(Date.now() - daysAgo * 86400000).toISOString().slice(0, 10);
    // the latest point on or before the target day
    for (let i = points.length - 1; i >= 0; i--) if (points[i].d <= target) return points[i];
    return null;
  };
  const last = points[points.length - 1];
  const gain = (days) => { const p = at(days); return p && last && p !== last ? { subs: last.s != null && p.s != null ? last.s - p.s : null, views: last.v - p.v, videos: last.n - p.n, since: p.d } : null; };
  return {
    ok: true, id, points, tracking: list.includes(id), full: list.length >= MAX_TRACKED && !list.includes(id),
    since: points[0]?.d || null, gains: { day: gain(1), week: gain(7), month: gain(30) },
  };
}
