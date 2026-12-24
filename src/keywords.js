// Keyword research: what people type into YouTube search, and how crowded a topic is.
import { CheckError, parseInput } from './checker.js';
import { resolveChannelId, fetchRetry, seconds } from './yt.js';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const API = 'https://www.googleapis.com/youtube/v3/';

const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, 100);
const code2 = (s, d) => (/^[a-z]{2}$/i.test(s || '') ? s.toLowerCase() : d);
// Country for YouTube searches: a two-letter code, or WW for worldwide (no country filter).
const regionOf = (r) => (r === 'WW' ? 'WW' : /^[A-Z]{2}$/.test(r || '') ? r : 'US');
const inRegion = (region) => (region === 'WW' ? {} : { regionCode: region });
// Country for search suggestions: worldwide leaves it out.
const glOf = (g) => (String(g || '').toUpperCase() === 'WW' ? '' : code2(g, 'us'));

// YouTube's own search suggestions (the list that drops down as you type), free and public.
async function suggestOnce(q, hl, gl, fetchFn) {
  const url = `https://suggestqueries.google.com/complete/search?client=firefox&ds=yt&hl=${hl}${gl ? `&gl=${gl}` : ''}&q=${encodeURIComponent(q)}`;
  try {
    const r = await fetchFn(url, { headers: { 'User-Agent': UA, Accept: 'application/json' } });
    if (!r.ok) return [];
    const text = await r.text();
    const data = JSON.parse(text);
    return Array.isArray(data?.[1]) ? data[1].map((x) => (Array.isArray(x) ? x[0] : x)).filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

// Asks for suggestions with common starts and endings, which is how people actually search.
const MODIFIERS = [['', ''], ['how to ', ''], ['best ', ''], ['', ' for beginners'], ['', ' vs'], ['', ' tips'], ['why ', ''], ['', ' 2026']];

export async function suggestKeywords(raw, opts = {}, fetchFn = fetch) {
  const q = clean(raw).toLowerCase();
  if (q.length < 2) throw new CheckError('Type a topic or keyword, for example “budget camera”.');
  const hl = code2(opts.hl, 'en'), gl = glOf(opts.gl);
  const lists = await Promise.all(MODIFIERS.map(([a, b]) => suggestOnce(a + q + b, hl, gl, fetchFn)));
  const seen = new Map();
  lists.forEach((list, li) => list.forEach((s, i) => {
    const k = s.toLowerCase().trim();
    if (!k || k === q) return;
    // Higher in YouTube's list, and from the plain search, means more people search it.
    const score = (10 - Math.min(i, 9)) * (li === 0 ? 2 : 1);
    seen.set(k, (seen.get(k) || 0) + score);
  }));
  const keywords = [...seen].sort((a, b) => b[1] - a[1]).slice(0, 60).map(([keyword, score]) => ({ keyword, popularity: score }));
  if (!keywords.length) throw new CheckError('YouTube had no suggestions for that. Try a shorter or more common phrase.', 404);
  const top = keywords[0].popularity;
  keywords.forEach((k) => { k.level = k.popularity >= top * 0.6 ? 'high' : k.popularity >= top * 0.25 ? 'medium' : 'low'; });
  return { ok: true, query: q, keywords, checkedAt: new Date().toISOString() };
}

async function api(path, params, key, fetchFn) {
  if (!key) throw new CheckError('This site isn’t fully set up yet. Let the person who shared it with you know.', 500);
  const r = await fetchRetry(fetchFn, API + path + '?' + new URLSearchParams(params), { headers: { 'X-goog-api-key': key, Accept: 'application/json' } }).catch(() => { throw new CheckError('Couldn’t reach YouTube. Check your internet connection and try again.', 502); });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) {
    if (/quota/i.test(d?.error?.errors?.[0]?.reason || '')) throw new CheckError('This site has used up today’s YouTube lookups.', 429, 'quota');
    throw new CheckError('YouTube didn’t answer properly. Try again in a minute.', 502);
  }
  return d;
}

const median = (a) => { const s = [...a].sort((x, y) => x - y); const h = s.length >> 1; return s.length ? (s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2) : null; };

// How crowded a keyword is: who ranks at the top of YouTube search for it, and how big they are.
export async function keywordCompetition(raw, opts = {}, key, fetchFn = fetch) {
  const q = clean(raw);
  if (q.length < 2) throw new CheckError('Type a keyword to check.');
  const region = regionOf(opts.region);
  const s = await api('search', { part: 'id', type: 'video', q, maxResults: 15, ...inRegion(region), order: 'relevance' }, key, fetchFn);
  const ids = (s.items || []).map((i) => i.id?.videoId).filter(Boolean);
  if (!ids.length) return { ok: true, query: q, level: 'low', results: 0, note: 'Hardly anyone has made a video on this yet.', top: [] };
  const v = await api('videos', { part: 'snippet,statistics,contentDetails', id: ids.join(',') }, key, fetchFn);
  const chIds = [...new Set((v.items || []).map((x) => x.snippet.channelId))];
  const c = await api('channels', { part: 'statistics', id: chIds.join(',') }, key, fetchFn);
  const subsOf = Object.fromEntries((c.items || []).map((x) => [x.id, x.statistics.hiddenSubscriberCount ? null : Number(x.statistics.subscriberCount)]));
  const now = Date.now();
  const top = (v.items || []).map((x) => ({
    id: x.id,
    title: x.snippet.title,
    channel: x.snippet.channelTitle,
    subscribers: subsOf[x.snippet.channelId] ?? null,
    views: Number(x.statistics.viewCount || 0),
    ageDays: Math.round((now - Date.parse(x.snippet.publishedAt)) / 86400000),
    thumb: (x.snippet.thumbnails?.medium || x.snippet.thumbnails?.default || {}).url || null,
    tags: x.snippet.tags || [],
    descLen: (x.snippet.description || '').length,
    duration: seconds(x.contentDetails?.duration),
  }));
  const subs = top.map((t) => t.subscribers).filter((n) => n != null);
  const medSubs = median(subs);
  const medViews = median(top.map((t) => t.views));
  const small = top.filter((t) => t.subscribers != null && t.subscribers < 10000).length;
  const recent = top.filter((t) => t.ageDays <= 180).length;
  const titleHits = top.filter((t) => t.title.toLowerCase().includes(q.toLowerCase())).length;
  // Big channels, many exact-title matches and few small channels on page one mean a crowded topic.
  let points = 0;
  points += medSubs > 1e6 ? 3 : medSubs > 1e5 ? 2 : medSubs > 1e4 ? 1 : 0;
  points += titleHits >= 10 ? 2 : titleHits >= 5 ? 1 : 0;
  points += small >= 5 ? -2 : small >= 2 ? -1 : small === 0 ? 1 : 0; // no small channel on page one is a bad sign
  const level = points >= 4 ? 'high' : points >= 2 ? 'medium' : 'low';
  const note = {
    high: 'Big channels dominate the top results. Aim for a more specific angle.',
    medium: 'A strong title and thumbnail can still get you in.',
    low: 'Small channels rank here, so new videos have a real chance.',
  }[level];
  const seo = seoBenchmark(top, q);
  return {
    ok: true, query: q, region, level, note, ...seo,
    medianSubscribers: medSubs, medianViews: medViews, smallChannels: small, recentVideos: recent, exactTitleMatches: titleHits,
    results: Number(s.pageInfo?.totalResults || 0), top: top.slice(0, 10).map(({ tags, ...t }) => t), checkedAt: new Date().toISOString(),
  };
}

// How popular one exact phrase is: the fewer letters someone has to type before YouTube
// suggests it, the more people search it. Returns 0–100.
export async function keywordPopularity(raw, opts = {}, fetchFn = fetch) {
  const q = clean(raw).toLowerCase();
  if (q.length < 2) throw new CheckError('Type a keyword.');
  const hl = code2(opts.hl, 'en'), gl = glOf(opts.gl);
  // Try a handful of prefix lengths: a few letters, then each word boundary, then the full phrase.
  const cuts = new Set([2, 3, 4, 6, 8].filter((n) => n < q.length));
  [...q.matchAll(/ /g)].forEach((m) => { cuts.add(m.index); cuts.add(m.index + 2); });
  cuts.add(q.length);
  const lens = [...cuts].filter((n) => n >= 2 && n <= q.length).sort((a, b) => a - b).slice(0, 12);
  const results = await Promise.all(lens.map((n) => suggestOnce(q.slice(0, n), hl, gl, fetchFn).then((list) => ({ n, list: list.map((x) => x.toLowerCase().trim()) }))));
  const hit = results.find((r) => r.list.includes(q));
  let popularity = 0, typed = null, rank = null;
  if (hit) {
    typed = hit.n; rank = hit.list.indexOf(q) + 1;
    popularity = Math.round(Math.max(5, 100 * (1 - (hit.n - 2) / Math.max(q.length, 6))) - (rank - 1) * 2);
  }
  const level = popularity >= 60 ? 'high' : popularity >= 30 ? 'medium' : popularity > 0 ? 'low' : 'rare';
  return { ok: true, query: q, popularity: Math.max(0, Math.min(100, popularity)), level, typed, rank };
}

// What the top-ranking videos for a keyword have in common: their most-used tags and typical setup.
function seoBenchmark(top, q) {
  const count = new Map();
  top.forEach((t) => new Set(t.tags.map((x) => x.toLowerCase().trim())).forEach((x) => x && count.set(x, (count.get(x) || 0) + 1)));
  const tags = [...count].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).slice(0, 30).map(([tag, n]) => ({ tag, n }));
  const med = (a) => median(a.filter((x) => x != null));
  const ql = q.toLowerCase();
  return {
    topTags: tags,
    benchmark: {
      titleLength: med(top.map((t) => [...t.title].length)),
      tagCount: med(top.map((t) => t.tags.length)),
      descLength: med(top.map((t) => t.descLen)),
      keywordInTitle: top.filter((t) => t.title.toLowerCase().includes(ql)).length,
      of: top.length,
    },
  };
}

// Where a video (or any video from a channel) ranks in YouTube search for a keyword, top 50.
export async function rankTracker(rawQ, rawTarget, opts = {}, key, fetchFn = fetch) {
  const q = clean(rawQ);
  if (q.length < 2) throw new CheckError('Type the keyword to check.');
  const target = parseInput(rawTarget);
  const region = regionOf(opts.region);
  const channelId = target.kind === 'video' ? null : await resolveChannelId(target, key, fetchFn);
  const s = await api('search', { part: 'snippet', type: 'video', q, maxResults: 50, ...inRegion(region), order: 'relevance' }, key, fetchFn);
  const items = (s.items || []).map((it, i) => ({ pos: i + 1, id: it.id?.videoId, title: it.snippet.title, channel: it.snippet.channelTitle, channelId: it.snippet.channelId, thumb: (it.snippet.thumbnails?.medium || {}).url || null }));
  const mine = items.filter((it) => (target.kind === 'video' ? it.id === target.id : it.channelId === channelId));
  // SEO gap: compare the video with the top 10 for this keyword.
  let gap = null;
  const ids = [...new Set([...items.slice(0, 10).map((x) => x.id), target.kind === 'video' ? target.id : mine[0]?.id].filter(Boolean))];
  if (ids.length) {
    const v = await api('videos', { part: 'snippet', id: ids.join(',') }, key, fetchFn);
    const byId = Object.fromEntries((v.items || []).map((x) => [x.id, x.snippet]));
    const myId = target.kind === 'video' ? target.id : mine[0]?.id;
    const my = byId[myId];
    const top = items.slice(0, 10).map((x) => byId[x.id]).filter(Boolean).map((sn) => ({ title: sn.title, tags: sn.tags || [], descLen: (sn.description || '').length }));
    const bench = seoBenchmark(top, q);
    if (my) {
      const myTags = new Set((my.tags || []).map((x) => x.toLowerCase().trim()));
      const ql = q.toLowerCase();
      gap = {
        title: my.title,
        keywordInTitle: my.title.toLowerCase().includes(ql),
        keywordInDescription: (my.description || '').toLowerCase().slice(0, 200).includes(ql),
        keywordAsTag: myTags.has(ql),
        tagCount: myTags.size,
        descLength: (my.description || '').length,
        missingTags: bench.topTags.filter((t) => !myTags.has(t.tag)).slice(0, 15),
        benchmark: bench.benchmark,
      };
    } else gap = { benchmark: bench.benchmark, missingTags: bench.topTags.slice(0, 15) };
  }
  return { ok: true, query: q, region, kind: target.kind, position: mine[0]?.pos ?? null, positions: mine.map((m) => m.pos), top: items.slice(0, 10), gap, checkedAt: new Date().toISOString() };
}

// The biggest channels for a topic.
export async function topChannels(rawQ, opts = {}, key, fetchFn = fetch) {
  const q = clean(rawQ);
  if (q.length < 2) throw new CheckError('Type a topic, for example “budget camera”.');
  const region = regionOf(opts.region);
  const s = await api('search', { part: 'id', type: 'channel', q, maxResults: 25, ...inRegion(region) }, key, fetchFn);
  const ids = (s.items || []).map((i) => i.id?.channelId).filter(Boolean);
  if (!ids.length) return { ok: true, query: q, channels: [] };
  const c = await api('channels', { part: 'snippet,statistics', id: ids.join(',') }, key, fetchFn);
  const now = Date.now();
  const channels = (c.items || []).map((x) => {
    const subs = x.statistics.hiddenSubscriberCount ? null : Number(x.statistics.subscriberCount);
    const views = Number(x.statistics.viewCount || 0), vids = Number(x.statistics.videoCount || 0);
    return { id: x.id, name: x.snippet.title, handle: x.snippet.customUrl || null, avatar: (x.snippet.thumbnails?.default || {}).url || null, subscribers: subs, views, videos: vids, avgViews: vids ? Math.round(views / vids) : null, years: Math.round(((now - Date.parse(x.snippet.publishedAt)) / 3.156e10) * 10) / 10 };
  }).sort((a, b) => (b.subscribers ?? -1) - (a.subscribers ?? -1));
  return { ok: true, query: q, region, channels, checkedAt: new Date().toISOString() };
}

// Plain search: find channels and/or videos by name, for people who don't have a link.
export async function searchYouTube(rawQ, opts = {}, key, fetchFn = fetch) {
  const q = clean(rawQ);
  if (q.length < 2) throw new CheckError('Type at least two letters to search.');
  const type = ['channel', 'video'].includes(opts.type) ? opts.type : 'channel,video';
  const region = regionOf(opts.region);
  const s = await api('search', { part: 'snippet', q, type, maxResults: 12, ...inRegion(region) }, key, fetchFn);
  const items = s.items || [];
  const chIds = items.filter((i) => i.id.kind === 'youtube#channel').map((i) => i.id.channelId);
  const vIds = items.filter((i) => i.id.kind === 'youtube#video').map((i) => i.id.videoId);
  const [c, v] = await Promise.all([
    chIds.length ? api('channels', { part: 'statistics,snippet', id: chIds.join(',') }, key, fetchFn) : { items: [] },
    vIds.length ? api('videos', { part: 'statistics,contentDetails', id: vIds.join(',') }, key, fetchFn) : { items: [] },
  ]);
  const cs = Object.fromEntries((c.items || []).map((x) => [x.id, x]));
  const vs = Object.fromEntries((v.items || []).map((x) => [x.id, { ...x.statistics, duration: seconds(x.contentDetails?.duration) }]));
  const results = items.map((i) => {
    const sn = i.snippet;
    if (i.id.kind === 'youtube#channel') {
      const ch = cs[i.id.channelId], st = ch?.statistics || {};
      return { kind: 'channel', id: i.id.channelId, name: sn.channelTitle || sn.title, handle: ch?.snippet?.customUrl || null,
        thumb: (sn.thumbnails?.default || {}).url || null, subscribers: st.hiddenSubscriberCount ? null : Number(st.subscriberCount ?? NaN) || null,
        videos: Number(st.videoCount || 0), url: `https://www.youtube.com/channel/${i.id.channelId}` };
    }
    return { kind: 'video', id: i.id.videoId, name: sn.title, channel: sn.channelTitle, thumb: (sn.thumbnails?.medium || sn.thumbnails?.default || {}).url || null,
      views: Number(vs[i.id.videoId]?.viewCount || 0), duration: vs[i.id.videoId]?.duration || null, published: sn.publishedAt, url: `https://www.youtube.com/watch?v=${i.id.videoId}` };
  }).filter((r) => r.id);
  // Channels first: a name search is usually for a channel.
  results.sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'channel' ? -1 : 1));
  return { ok: true, query: q, type, results };
}
