// Channel and video analysis using the official YouTube Data API v3,
// plus public-page proof for monetization (see checker.js).
import { parseInput, scrapeChannel, scrapeVideoAds, CheckError } from './checker.js';

const API = 'https://www.googleapis.com/youtube/v3/';
const DAY = 86400000;

// Typical creator RPM (what the creator keeps per 1,000 views), in USD.
// Real rates vary a lot by niche, audience country and season; these are wide public ranges.
export const RPM = {
  long: { low: 1, mid: 3, high: 6 },
  short: { low: 0.03, mid: 0.06, high: 0.1 },
};

// YouTube's API now and then fails a single request (a server hiccup): try once more before giving up.
export async function fetchRetry(fetchFn, url, init) {
  try {
    const r = await fetchFn(url, init);
    if (r.status < 500) return r;
  } catch {}
  await new Promise((ok) => setTimeout(ok, 350));
  return fetchFn(url, init);
}
async function api(path, params, key, fetchFn) {
  if (!key) throw new CheckError('This site isn’t fully set up yet. Let the person who shared it with you know.', 500);
  const url = API + path + '?' + new URLSearchParams(params);
  let res;
  try {
    res = await fetchRetry(fetchFn, url, { headers: { 'X-goog-api-key': key, Accept: 'application/json' } });
  } catch (e) {
    throw new CheckError('Couldn’t reach YouTube. Check your internet connection and try again.', 502);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const reason = data?.error?.errors?.[0]?.reason || '';
    if (/quota/i.test(reason)) {
      throw new CheckError('This site has used up today’s YouTube lookups.', 429, 'quota');
    }
    if (/keyInvalid|API_KEY|forbidden|accessNotConfigured/i.test(reason + ' ' + (data?.error?.message || ''))) {
      throw new CheckError('This site can’t connect to YouTube right now. Let the person who shared it with you know.', 500);
    }
    if (res.status === 404 && path === 'playlistItems') return { items: [], missing: true };
    throw new CheckError('YouTube didn’t answer properly. Try again in a minute.', 502);
  }
  return data;
}

const num = (v) => (v == null ? null : Number(v));

// Whether a video's length makes it a Short, given when it was posted: Shorts started in September 2020 (up to 60 s)
// and allowed up to 3 minutes from October 2024. Older short videos are just short videos.
export function shortByLength(dur, published) {
  const t = Date.parse(published || '');
  if (!(dur > 0) || (t && t < Date.parse('2020-09-14'))) return false;
  return dur <= (t && t < Date.parse('2024-10-15') ? 60 : 180);
}
export function seconds(iso) {
  const m = String(iso || '').match(/P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!m) return 0;
  return (+m[1] || 0) * 86400 + (+m[2] || 0) * 3600 + (+m[3] || 0) * 60 + (+m[4] || 0);
}

const median = (a) => {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y);
  const h = s.length >> 1;
  const m = s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2;
  return m >= 100 ? Math.round(m) : Math.round(m * 10) / 10;
};

// Typical share of viewers who like a video on YouTube, used only when nothing better is known.
const TYPICAL_LIKE_RATE = 0.035;

// When a creator hides likes, estimate them from the channel's own like rate on its other videos.
export function estimateLikes(views, peers) {
  const known = peers.filter((p) => p.likes != null && p.views > 0);
  const pv = known.reduce((t, p) => t + p.views, 0);
  const rate = known.length >= 3 && pv ? known.reduce((t, p) => t + p.likes, 0) / pv : TYPICAL_LIKE_RATE;
  return {
    likes: Math.round(views * rate),
    rate: Math.round(rate * 10000) / 100,
    basis: known.length >= 3 ? `this channel’s usual like rate (${Math.round(rate * 1000) / 10}% of viewers, from ${known.length} of its videos)` : 'a typical YouTube like rate (about 3.5% of viewers), because this channel hides likes on its videos',
  };
}

const bestThumb = (t = {}) => (t.maxres || t.standard || t.high || t.medium || t.default || {}).url || null;
// The largest thumbnail YouTube keeps for a video, with its size (usually 1280×720).
const bigThumb = (t = {}) => { const b = t.maxres || t.standard || t.high || t.medium || t.default; return b?.url ? { url: b.url, width: b.width || null, height: b.height || null } : null; };

// ---- Resolving a pasted link to a channel ID --------------------------------

export async function resolveChannelId(input, key, fetchFn) {
  if (input.kind === 'video') {
    const d = await api('videos', { part: 'snippet', id: input.id }, key, fetchFn);
    const v = d.items?.[0];
    if (!v) throw new CheckError('Couldn’t find that video. It may be private or deleted.', 404);
    return v.snippet.channelId;
  }
  const path = new URL(input.url).pathname;
  let m;
  if ((m = path.match(/^\/channel\/(UC[\w-]{22})/))) return m[1];
  let d;
  if ((m = path.match(/^\/(@[^/]+)/))) d = await api('channels', { part: 'id', forHandle: decodeURIComponent(m[1]) }, key, fetchFn);
  else if ((m = path.match(/^\/user\/([^/]+)/))) d = await api('channels', { part: 'id', forUsername: m[1] }, key, fetchFn);
  if (d?.items?.[0]?.id) return d.items[0].id;
  // /c/ custom URLs and old vanity URLs have no API lookup: read the channel ID from the page.
  const page = await scrapeChannel(input.url, fetchFn).catch(() => null);
  if (page?.id) return page.id;
  throw new CheckError('Couldn’t find that channel. Check the link, or paste a link to one of its videos instead.', 404);
}

// ---- Channel analysis --------------------------------------------------------

// Up to `max` of a playlist's newest entries (50 per page, 1 unit per page).
async function playlistIds(playlistId, max, key, fetchFn) {
  const ids = []; let token = '', more = false;
  while (ids.length < max) {
    const p = await api('playlistItems', { part: 'contentDetails', playlistId, maxResults: 50, ...(token ? { pageToken: token } : {}) }, key, fetchFn);
    if (p.missing && !ids.length) return { ids: [], more: false, missing: true };
    ids.push(...(p.items || []).map((i) => i.contentDetails.videoId));
    token = p.nextPageToken || ''; more = !!token;
    if (!token || p.missing) break;
  }
  return { ids: ids.slice(0, max), more };
}
async function recentVideos(channelId, uploads, key, fetchFn, max = 50, withText = false) {
  const tail = channelId.slice(2);
  const [list, shorts] = await Promise.all([
    playlistIds(uploads, max, key, fetchFn),
    // The channel's Shorts playlist (UUSH…) tells Shorts apart exactly; fall back to length if it is unavailable.
    playlistIds('UUSH' + tail, max, key, fetchFn).catch(() => ({ missing: true })),
  ]);
  const ids = list.ids;
  if (!ids.length) return { videos: [], shortsMethod: 'none', more: false };
  const shortSet = shorts.missing ? null : new Set(shorts.ids);
  // Shorts older than the Shorts pages we read fall back to the length rule.
  const shortsPartial = !!(shortSet && shorts.more);
  const batches = []; for (let i = 0; i < ids.length; i += 50) batches.push(ids.slice(i, i + 50));
  const parts = await Promise.all(batches.map((b) => api('videos', { part: 'snippet,statistics,contentDetails,liveStreamingDetails', id: b.join(',') }, key, fetchFn)));
  const d = { items: parts.flatMap((x) => x.items || []) };
  const now = Date.now();
  const videos = (d.items || []).map((v) => {
    const dur = seconds(v.contentDetails.duration);
    const published = v.snippet.publishedAt;
    const ageDays = Math.max((now - Date.parse(published)) / DAY, 1 / 24);
    const views = num(v.statistics.viewCount) ?? 0;
    return {
      id: v.id,
      title: v.snippet.title,
      published,
      ageDays: Math.round(ageDays * 10) / 10,
      duration: dur,
      isShort: shortSet ? shortSet.has(v.id) || (shortsPartial && shortByLength(dur, published)) : shortByLength(dur, published),
      isLive: !!v.liveStreamingDetails,
      licensed: !!v.contentDetails.licensedContent,
      // Words to search within a channel (only for the uploads list): tags and the start of the description.
      ...(withText ? { tags: v.snippet.tags || [], desc: (v.snippet.description || '').slice(0, 1500) } : {}),
      seo: { descLen: (v.snippet.description || '').length, tags: (v.snippet.tags || []).length, hashtags: ((v.snippet.description || '').match(/#[\p{L}\p{N}_]+/gu) || []).length, chapters: ((v.snippet.description || '').match(/^\s*\(?\d{1,2}:\d{2}(?::\d{2})?\)?\s/gm) || []).length >= 3 },
      views,
      likes: num(v.statistics.likeCount),
      comments: num(v.statistics.commentCount),
      viewsPerDay: Math.round(views / ageDays),
      vph: Math.round((views / (ageDays * 24)) * 10) / 10,
      thumb: bestThumb(v.snippet.thumbnails),
    };
  });
  videos.sort((a, b) => Date.parse(b.published) - Date.parse(a.published));
  return { videos, shortsMethod: shortSet ? 'exact' : 'by length (3 minutes or less)', more: list.more };
}

function summarize(videos) {
  const settled = videos.filter((v) => v.ageDays >= 3); // brand-new uploads haven't had time to gather views
  const pick = (short) => settled.filter((v) => v.isShort === short).map((v) => v.views);
  const last30 = videos.filter((v) => v.ageDays <= 30);
  let perWeek = null;
  if (videos.length >= 2) {
    const span = (Date.parse(videos[0].published) - Date.parse(videos[videos.length - 1].published)) / DAY;
    perWeek = Math.round((videos.length / Math.max(span / 7, 1)) * 10) / 10;
  }
  const longs = videos.filter((v) => !v.isShort);
  const engage = longs.filter((v) => v.views > 0 && v.likes != null);
  return {
    sample: videos.length,
    uploadsPerWeek: perWeek,
    lastUpload: videos[0]?.published || null,
    medianViewsLong: median(pick(false)),
    medianViewsShort: median(pick(true)),
    // Typical VPH: median views per hour since upload, over the same recent uploads.
    medianVphLong: median(settled.filter((v) => !v.isShort).map((v) => v.vph)),
    medianVphShort: median(settled.filter((v) => v.isShort).map((v) => v.vph)),
    // Channel-wide pace: views per hour summed over every upload from the last 30 days.
    recentVph: Math.round(videos.filter((v) => v.ageDays <= 30).reduce((s, v) => s + v.vph, 0)),
    longCount: longs.length,
    shortCount: videos.length - longs.length,
    last30: {
      uploads: last30.length,
      longViews: last30.filter((v) => !v.isShort).reduce((s, v) => s + v.views, 0),
      shortViews: last30.filter((v) => v.isShort).reduce((s, v) => s + v.views, 0),
    },
    likeRate: engage.length
      ? Math.round((engage.reduce((s, v) => s + v.likes, 0) / engage.reduce((s, v) => s + v.views, 0)) * 10000) / 100
      : null,
  };
}

function earnings(stats, summary, verdict) {
  const range = (longViews, shortViews) => {
    const r = {};
    for (const k of ['low', 'mid', 'high']) r[k] = Math.round((longViews / 1000) * RPM.long[k] + (shortViews / 1000) * RPM.short[k]);
    return r;
  };
  const recent = range(summary.last30.longViews, summary.last30.shortViews);
  // Lifetime: split total views by the long/short mix of recent videos' views.
  let lifetime = null;
  if (stats.views != null && summary.sample) {
    const lv = summary.medianViewsLong ?? 0;
    const sv = summary.medianViewsShort ?? 0;
    const shortShare = lv * summary.longCount + sv * summary.shortCount
      ? (sv * summary.shortCount) / (lv * summary.longCount + sv * summary.shortCount)
      : 0;
    lifetime = range(stats.views * (1 - shortShare), stats.views * shortShare);
  }
  return {
    applies: verdict !== 'not_monetized',
    recent30: recent,
    lifetime,
    rpm: RPM,
    basis:
      'Based on views of the videos uploaded in the last 30 days and typical YouTube pay. Older videos keep earning too, so the real monthly total is usually higher.',
  };
}

// The decision. Every public sign is weighed by how much it really proves:
//   proof      – features YouTube only gives to Partner Program channels
//   strong     – very rarely seen on channels that aren't monetized
//   supporting – common on monetized channels but possible without it
//   against    – rules that make monetization impossible
function monetization(stats, scraped, madeForKids, videos, adChecks) {
  const signs = [];
  const add = (label, value, weight, points) => signs.push({ label, value, weight, points });
  const subs = stats.hidden ? null : stats.subscribers;

  // Rules that rule it out.
  add('Subscribers (channels need 500 to join, 1,000 to earn from ads)', stats.hidden ? 'hidden' : subs.toLocaleString('en-US'),
    subs != null && subs < 1000 ? 'against' : 'info', subs != null && subs < 500 ? -100 : subs != null && subs < 1000 ? -60 : 0);

  // Channel page proof.
  if (scraped.error) {
    add('Channel page check (Join button, Store, YouTube’s label)', 'couldn’t load, try again later', 'info', 0);
  } else {
    add('YouTube’s own “monetized” label', scraped.flag === 'true' ? 'yes' : scraped.flag === 'false' ? 'no' : 'not shown',
      scraped.flag ? 'proof' : 'info', scraped.flag === 'true' ? 100 : scraped.flag === 'false' ? -100 : 0);
    add('“Join” button for paid memberships (monetized channels only)', scraped.joinButton ? 'yes' : 'no', scraped.joinButton ? 'proof' : 'info', scraped.joinButton ? 100 : 0);
    add('“Store” tab for merch (monetized channels only)', scraped.store ? 'yes' : 'no', scraped.store ? 'proof' : 'info', scraped.store ? 100 : 0);
  }

  // Licensed content: videos managed by a YouTube content partner, which monetizes them.
  const licensed = videos.filter((v) => v.licensed).length;
  // In testing, proven-monetized channels had this on every recent video and sub-1,000 channels on none.
  const share = videos.length ? licensed / videos.length : 0;
  add('Recent videos managed by a YouTube content partner', `${licensed} of ${videos.length}`, licensed ? 'strong' : 'info', share >= 0.5 && licensed >= 3 ? 70 : licensed ? 45 : 0);

  // Ads on recent videos.
  const checked = adChecks.filter((a) => !a.error);
  if (adChecks.length) {
    const withAds = checked.filter((a) => a.ads).length;
    const withMid = checked.filter((a) => a.midrolls > 0).length;
    add('Recent videos with ads scheduled', checked.length ? `${withAds} of ${checked.length} checked` : 'couldn’t check, YouTube was busy',
      withAds ? 'supporting' : 'info', checked.length ? (withAds / checked.length >= 0.66 ? 30 : withAds ? 15 : 0) : 0);
    // YouTube usually doesn't put mid-roll positions in the page, so only count them when they're actually seen.
    if (withMid) add('Recent videos with mid-roll ad breaks', `${withMid} of ${checked.length} checked`, 'strong', withMid >= 2 ? 50 : 35);
  }

  const proof = signs.some((x) => x.weight === 'proof' && x.points > 0);
  const disproof = signs.some((x) => x.points <= -100);
  const score = signs.reduce((t, x) => t + x.points, 0);
  let verdict, detail;
  if (scraped.flag === 'false') { verdict = 'not_monetized'; detail = 'YouTube itself labels this channel as not monetized.'; }
  else if (proof) {
    verdict = 'monetized';
    const what = [scraped.flag === 'true' && 'YouTube labels it as monetized', scraped.joinButton && 'it has a “Join” button for paid memberships', scraped.store && 'it has a merch “Store” tab'].filter(Boolean);
    detail = `Proven: ${what.join(' and ')}, which YouTube only allows for monetized channels.`;
    if (subs != null && subs < 1000) detail += ' With under 1,000 subscribers it earns from fans, not from ads yet.';
  } else if (disproof) { verdict = 'not_monetized'; detail = 'Proven: it has under 500 subscribers, and YouTube requires at least 500 before a channel can earn money.'; }
  else if (subs != null && subs < 1000) { verdict = 'not_monetized'; detail = 'It has under 1,000 subscribers, so it can’t earn from ads yet. It might earn a little from fans.'; }
  else if (score >= 60) { verdict = 'likely'; detail = 'Several strong signs point that way, but nothing public proves it for certain.'; }
  else if (score >= 30) { verdict = 'likely'; detail = 'There are good signs, such as ads on most of its recent videos, but nothing that proves it.'; }
  else if (checked.length >= 3 && !checked.some((a) => a.ads) && !licensed) { verdict = 'unlikely'; detail = 'None of the recent videos we checked had ads, and there are no other signs.'; }
  else { verdict = 'unknown'; detail = 'It’s big enough to be monetized, but the public signs are mixed or missing.'; }

  const notes = [];
  if (verdict === 'likely' || verdict === 'unknown') notes.push('Ads alone don’t prove it: YouTube can run ads on channels it doesn’t pay. Memberships, a Store tab or YouTube’s own label are the only public proof.');
  if (madeForKids) notes.push('This channel is marked as made for kids, so it can’t offer memberships and shows fewer ads.');
  if (verdict === 'not_monetized' && subs != null && subs < 1000) notes.push('Rare exception: a channel that was monetized before and then lost subscribers can stay monetized.');
  const confidence = { monetized: 'Proven', not_monetized: disproof || scraped.flag === 'false' ? 'Proven' : 'Very likely', likely: score >= 60 ? 'High' : 'Medium', unlikely: 'Medium', unknown: 'Low' }[verdict];
  return { verdict, detail, confidence, score, evidence: signs.map(({ label, value, weight }) => ({ label, value, weight })), notes };
}

// YouTube's own search inside one channel (100 units): finds matches older than the uploads we read.
export async function searchChannel(raw, q, key, fetchFn = fetch) {
  q = String(q || '').trim().slice(0, 100);
  if (q.length < 2) throw new CheckError('Type a word to search for.');
  const id = await resolveChannelId(parseInput(raw), key, fetchFn);
  const s = await api('search', { part: 'id', channelId: id, q, type: 'video', maxResults: 50, order: 'relevance' }, key, fetchFn);
  const ids = (s.items || []).map((i) => i.id?.videoId).filter(Boolean);
  if (!ids.length) return { ok: true, id, q, videos: [] };
  const d = await api('videos', { part: 'snippet,statistics,contentDetails', id: ids.join(',') }, key, fetchFn);
  const now = Date.now();
  const videos = (d.items || []).map((v) => {
    const dur = seconds(v.contentDetails.duration), ageDays = Math.max((now - Date.parse(v.snippet.publishedAt)) / DAY, 1 / 24), views = num(v.statistics.viewCount) ?? 0;
    return { id: v.id, title: v.snippet.title, published: v.snippet.publishedAt, ageDays: Math.round(ageDays * 10) / 10, duration: dur, isShort: shortByLength(dur, v.snippet.publishedAt), views, likes: num(v.statistics.likeCount), comments: num(v.statistics.commentCount), vph: Math.round((views / (ageDays * 24)) * 10) / 10, thumb: bestThumb(v.snippet.thumbnails), tags: v.snippet.tags || [], desc: (v.snippet.description || '').slice(0, 1500) };
  });
  return { ok: true, id, q, videos };
}
// A channel's uploads going further back (up to 500, the newest first), for longer analytics periods.
// About 30 units for 500 uploads; no page scraping.
export async function channelUploads(raw, key, fetchFn = fetch, max = 500) {
  const id = await resolveChannelId(parseInput(raw), key, fetchFn);
  const d = await api('channels', { part: 'snippet,contentDetails,statistics', id }, key, fetchFn);
  const c = d.items?.[0];
  if (!c) throw new CheckError('Couldn’t find that channel. Check the link and try again.', 404);
  const r = await recentVideos(id, c.contentDetails.relatedPlaylists.uploads, key, fetchFn, Math.min(500, Math.max(50, max)), true);
  const channel = { id, name: c.snippet?.title || '', handle: c.snippet?.customUrl || null, avatar: bestThumb(c.snippet?.thumbnails), subscribers: c.statistics.hiddenSubscriberCount ? null : num(c.statistics.subscriberCount), url: `https://www.youtube.com/channel/${id}` };
  return { ok: true, id, channel, videos: r.videos, shortsMethod: r.shortsMethod, complete: !r.more, total: num(c.statistics.videoCount), checkedAt: new Date().toISOString() };
}
export async function analyzeChannel(raw, key, fetchFn = fetch, given = null) {
  const input = given || parseInput(raw);
  const id = await resolveChannelId(input, key, fetchFn);
  const d = await api('channels', { part: 'snippet,statistics,contentDetails,status', id }, key, fetchFn);
  const c = d.items?.[0];
  if (!c) throw new CheckError('Couldn’t find that channel. Check the link and try again.', 404);

  const stats = {
    subscribers: num(c.statistics.subscriberCount),
    hidden: !!c.statistics.hiddenSubscriberCount,
    views: num(c.statistics.viewCount),
    videos: num(c.statistics.videoCount),
  };
  const [{ videos, shortsMethod }, scraped] = await Promise.all([
    recentVideos(id, c.contentDetails.relatedPlaylists.uploads, key, fetchFn),
    scrapeChannel(`https://www.youtube.com/channel/${id}`, fetchFn).catch((e) => ({ error: e.message })),
  ]);
  const summary = summarize(videos);
  // Check ads on up to 3 recent long videos (at least 3 days old, not live). One at a time to be gentle with YouTube.
  const adChecks = [];
  const sample = videos.filter((v) => !v.isShort && !v.isLive && v.ageDays >= 3 && v.duration >= 120).slice(0, 3);
  for (const v of sample) {
    adChecks.push(await scrapeVideoAds(v.id, fetchFn).catch((e) => ({ id: v.id, error: e.message })));
    if (adChecks.at(-1).error) break; // YouTube is pushing back: stop instead of asking again
  }
  const mon = monetization(stats, scraped, c.status?.madeForKids, videos, adChecks);

  return {
    ok: true,
    checkedAt: new Date().toISOString(),
    channel: {
      id,
      name: c.snippet.title,
      handle: c.snippet.customUrl || null,
      avatar: bestThumb(c.snippet.thumbnails),
      country: c.snippet.country || null,
      created: c.snippet.publishedAt,
      url: `https://www.youtube.com/channel/${id}`,
    },
    stats,
    summary,
    shortsMethod,
    monetization: mon,
    adChecks,
    verdict: mon.verdict,
    earnings: earnings(stats, summary, mon.verdict),
    videos,
  };
}

export async function analyzeVideo(raw, key, fetchFn = fetch) {
  const input = parseInput(raw);
  if (input.kind !== 'video') throw new CheckError('This needs a video or Short link, not a channel link.');
  const d = await api('videos', { part: 'snippet,statistics,contentDetails,status,liveStreamingDetails', id: input.id }, key, fetchFn);
  const v = d.items?.[0];
  if (!v) throw new CheckError('Couldn’t find that video. It may be private or deleted.', 404);

  const [channel, ads] = await Promise.all([
    analyzeChannel(null, key, fetchFn, { kind: 'channel', url: `https://www.youtube.com/channel/${v.snippet.channelId}` }),
    scrapeVideoAds(v.id, fetchFn).catch(() => null),
  ]);
  const desc = v.snippet.description || '';
  const fromList = channel.videos.find((x) => x.id === v.id);
  const dur = seconds(v.contentDetails.duration);
  const isShort = fromList ? fromList.isShort : shortByLength(dur, v.snippet.publishedAt);
  const views = num(v.statistics.viewCount) ?? 0;
  const likes = num(v.statistics.likeCount);
  // Filled in below once the channel's other videos are known.
  let likesEstimate = null;
  const comments = num(v.statistics.commentCount);
  const ageDays = Math.max((Date.now() - Date.parse(v.snippet.publishedAt)) / DAY, 1 / 24);
  if (likes == null) likesEstimate = estimateLikes(views, channel.videos.filter((x) => x.id !== v.id && x.isShort === isShort).length >= 3 ? channel.videos.filter((x) => x.id !== v.id && x.isShort === isShort) : channel.videos.filter((x) => x.id !== v.id));
  const base = isShort ? channel.summary.medianViewsShort : channel.summary.medianViewsLong;
  const vph = Math.round((views / (ageDays * 24)) * 10) / 10;
  // VPH falls as a video ages, so compare only with the channel's videos of a similar age.
  const similar = channel.videos.filter((x) => x.id !== v.id && x.isShort === isShort && x.ageDays >= ageDays * 0.5 && x.ageDays <= ageDays * 3);
  const fair = similar.length >= 3;
  const baseVph = fair ? median(similar.map((x) => x.vph)) : null;
  const peers = channel.videos.filter((x) => x.isShort === isShort);
  const rank = peers.length ? peers.filter((x) => x.views > views).length + 1 : null;
  const r = isShort ? RPM.short : RPM.long;
  let vm;

  return {
    ok: true,
    checkedAt: new Date().toISOString(),
    video: {
      id: v.id,
      title: v.snippet.title,
      published: v.snippet.publishedAt,
      ageDays: Math.round(ageDays * 10) / 10,
      duration: dur,
      isShort,
      isLive: !!v.liveStreamingDetails,
      madeForKids: !!v.status?.madeForKids,
      thumb: bestThumb(v.snippet.thumbnails),
      thumbBig: bigThumb(v.snippet.thumbnails),
      tags: v.snippet.tags || [],
      titleLength: [...v.snippet.title].length,
      description: {
        text: desc.slice(0, 5000), // YouTube descriptions are at most 5,000 characters
        length: desc.length,
        hashtags: [...new Set(desc.match(/#[\p{L}\p{N}_]+/gu) || [])].slice(0, 20),
        links: (desc.match(/https?:\/\/\S+/g) || []).length,
        chapters: (desc.match(/^\s*\(?\d{1,2}:\d{2}(?::\d{2})?\)?\s/gm) || []).length >= 3,
      },
      url: `https://www.youtube.com/watch?v=${v.id}`,
    },
    stats: {
      views,
      likes,
      likesHidden: likes == null,
      likesEstimate,
      comments,
      viewsPerDay: Math.round(views / ageDays),
      vph,
      likeRate: likes != null && views ? Math.round((likes / views) * 10000) / 100 : null,
      commentRate: comments != null && views ? Math.round((comments / views) * 10000) / 100 : null,
    },
    performance: {
      channelMedian: base,
      channelVph: baseVph,
      vphMultiple: baseVph ? Math.round((vph / baseVph) * 100) / 100 : null,
      vphBasis: fair
        ? `${similar.length} of their videos that are about the same age`
        : null,
      multiple: base ? Math.round((views / base) * 100) / 100 : null,
      rank,
      of: peers.length,
      note: ageDays < 3 ? 'This video is less than 3 days old and still picking up views, so check back in a few days for a fairer picture.' : null,
    },
    monetization: (vm = videoMonetization({ isShort, duration: dur, madeForKids: !!v.status?.madeForKids, licensed: !!v.contentDetails.licensedContent, ads, channel })),
    earnings: {
      applies: vm.verdict === 'monetized' || vm.verdict === 'likely',
      low: Math.round((views / 1000) * r.low),
      mid: Math.round((views / 1000) * r.mid),
      high: Math.round((views / 1000) * r.high),
    },
    ads: ads && { ...ads, licensed: !!v.contentDetails.licensedContent },
    // The channel's recent uploads, so the page can show where this video ranks among them.
    peers: channel.videos.filter((x) => x.id !== v.id).map((x) => ({ id: x.id, title: x.title, published: x.published, duration: x.duration, tags: x.seo?.tags ?? null, views: x.views, vph: x.vph, likes: x.likes, comments: x.comments, isShort: x.isShort, ageDays: x.ageDays, thumb: x.thumb })),
    channel: { ...channel.channel, stats: channel.stats, verdict: channel.verdict, detail: channel.monetization.detail, confidence: channel.monetization.confidence },
  };
}

// Top comments and viewer questions (no names: text and likes only).
async function videoComments(id, key, fetchFn) {
  let d;
  try {
    d = await api('commentThreads', { part: 'snippet', videoId: id, order: 'relevance', maxResults: 100, textFormat: 'plainText' }, key, fetchFn);
  } catch {
    return { disabled: true, top: [], questions: [] };
  }
  const all = (d.items || []).map((t) => {
    const c = t.snippet.topLevelComment.snippet;
    return { text: String(c.textDisplay || '').slice(0, 400), likes: c.likeCount || 0, replies: t.snippet.totalReplyCount || 0 };
  });
  const byLikes = (a, b) => b.likes - a.likes || b.replies - a.replies;
  return {
    disabled: false,
    sampled: all.length,
    top: [...all].sort(byLikes).slice(0, 6),
    questions: all.filter((c) => /\?/.test(c.text) && c.text.length > 12).sort(byLikes).slice(0, 8),
  };
}

// ---- Outlier finder -----------------------------------------------------------
// An outlier is a video with far more views than its channel usually gets.
// Score = video views ÷ the channel's average views per video (lifetime views ÷ video count).

const PERIODS = { '7d': 7, '10d': 10, '20d': 20, '30d': 30, '90d': 90, '1y': 365, any: null };

// Turns a video title into search words: drops hashtags, emoji, punctuation and filler.
function titleQuery(title) {
  const stop = new Set('a an the and or of to in on for with my your i you we it is are was this that how why what when who at by from vs'.split(' '));
  const words = title
    .replace(/#\S+/g, ' ')
    .replace(/[^\p{L}\p{N}\s'-]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 1 && !stop.has(w.toLowerCase()));
  return words.slice(0, 6).join(' ');
}

// Big YouTube markets used for the worldwide trending list.
const WORLD = ['US', 'IN', 'BR', 'ID', 'MX', 'JP', 'GB', 'DE', 'KR', 'FR', 'PH', 'CA'];
export async function findOutliers(opts, key, fetchFn = fetch) {
  const mode = opts.mode || 'trending';
  const region = opts.region === 'WW' ? 'WW' : /^[A-Z]{2}$/.test(opts.region || '') ? opts.region : 'US'; // WW = worldwide
  const format = ['long', 'short'].includes(opts.format) ? opts.format : 'any';
  const days = PERIODS[opts.period] === undefined ? 30 : PERIODS[opts.period];
  let query = (opts.q || '').trim().slice(0, 120);
  let seed = null;
  let ids = [];

  if (mode === 'video') {
    const input = parseInput(opts.video);
    if (input.kind !== 'video') throw new CheckError('Paste a link to a video or a Short.');
    const d = await api('videos', { part: 'snippet', id: input.id }, key, fetchFn);
    const v = d.items?.[0];
    if (!v) throw new CheckError('Couldn’t find that video. It may be private or deleted.', 404);
    seed = { id: v.id, title: v.snippet.title, categoryId: v.snippet.categoryId };
    if (!query) query = titleQuery(v.snippet.title) || v.snippet.title;
  }

  let trendCountries = null;
  if (mode === 'trending' && region === 'WW') {
    // YouTube has no worldwide trending list, so combine the lists of big markets (1 unit each):
    // videos trending in the most countries come first, then by how high they rank.
    const params = { part: 'id', chart: 'mostPopular', maxResults: 50 };
    if (opts.category) params.videoCategoryId = opts.category;
    const lists = await Promise.all(WORLD.map((rc) => api('videos', { ...params, regionCode: rc }, key, fetchFn).then((d) => (d.items || []).map((i) => i.id)).catch(() => [])));
    const tally = new Map();
    lists.forEach((list) => list.forEach((id, pos) => { const t = tally.get(id) || { n: 0, best: 99 }; t.n++; t.best = Math.min(t.best, pos); tally.set(id, t); }));
    if (!tally.size && opts.category) throw new CheckError('That category has no trending list right now. Try “All”.', 404);
    ids = [...tally].sort((a, b) => b[1].n - a[1].n || a[1].best - b[1].best).slice(0, 50).map(([id]) => id);
    trendCountries = Object.fromEntries([...tally].map(([id, t]) => [id, t.n]));
  } else if (mode === 'trending') {
    const params = { part: 'id', chart: 'mostPopular', regionCode: region, maxResults: 50 };
    if (opts.category) params.videoCategoryId = opts.category;
    const d = await api('videos', params, key, fetchFn);
    ids = (d.items || []).map((i) => i.id);
  } else {
    if (!query) throw new CheckError('Type a topic to search for, for example “budget cameras”.');
    const params = { part: 'id', type: 'video', q: query, maxResults: 50, order: opts.order === 'views' ? 'viewCount' : 'relevance' };
    if (region !== 'WW') Object.assign(params, { regionCode: region, relevanceLanguage: opts.lang || 'en' }); // worldwide: any country, any language
    if (days) params.publishedAfter = new Date(Date.now() - days * DAY).toISOString();
    if (format === 'short') params.videoDuration = 'short'; // under 4 minutes
    if (format === 'long') params.videoDuration = 'medium'; // refined below
    if (seed?.categoryId && opts.sameCategory !== '0') params.videoCategoryId = seed.categoryId;
    const d = await api('search', params, key, fetchFn);
    ids = (d.items || []).map((i) => i.id?.videoId).filter(Boolean);
    if (format === 'long') {
      const more = await api('search', { ...params, videoDuration: 'long' }, key, fetchFn).catch(() => ({ items: [] }));
      ids = [...new Set([...ids, ...(more.items || []).map((i) => i.id?.videoId).filter(Boolean)])].slice(0, 50);
    }
  }
  ids = ids.filter((id) => id !== seed?.id);
  if (!ids.length) return { ok: true, mode, query, seed, results: [], checkedAt: new Date().toISOString() };

  const vd = await api('videos', { part: 'snippet,statistics,contentDetails', id: ids.slice(0, 50).join(',') }, key, fetchFn);
  const chIds = [...new Set((vd.items || []).map((v) => v.snippet.channelId))];
  const cd = await api('channels', { part: 'snippet,statistics', id: chIds.slice(0, 50).join(',') }, key, fetchFn);
  const chans = Object.fromEntries((cd.items || []).map((c) => [c.id, c]));
  const now = Date.now();

  let results = (vd.items || []).map((v) => {
    const c = chans[v.snippet.channelId];
    const views = num(v.statistics.viewCount) ?? 0;
    const cViews = num(c?.statistics?.viewCount);
    const cCount = num(c?.statistics?.videoCount);
    const avg = cViews && cCount ? cViews / cCount : null;
    const subs = c?.statistics?.hiddenSubscriberCount ? null : num(c?.statistics?.subscriberCount);
    const ageDays = Math.max((now - Date.parse(v.snippet.publishedAt)) / DAY, 1 / 24);
    const dur = seconds(v.contentDetails.duration);
    return {
      id: v.id,
      title: v.snippet.title,
      thumb: bestThumb(v.snippet.thumbnails),
      published: v.snippet.publishedAt,
      ageDays: Math.round(ageDays * 10) / 10,
      duration: dur,
      isShort: shortByLength(dur, v.snippet.publishedAt), // Shorts: up to 60 s from 2020, up to 3 minutes from late 2024
      views,
      likes: num(v.statistics.likeCount),
      viewsPerDay: Math.round(views / ageDays),
      vph: Math.round((views / (ageDays * 24)) * 10) / 10,
      channel: { id: v.snippet.channelId, name: v.snippet.channelTitle, subscribers: subs, avgViews: avg ? Math.round(avg) : null, videos: cCount, avatar: bestThumb(c?.snippet?.thumbnails) },
      score: avg ? Math.round((views / avg) * 10) / 10 : null,
      perSub: subs ? Math.round((views / subs) * 100) / 100 : null,
      ...(trendCountries ? { countries: trendCountries[v.id] || 1 } : {}),
    };
  });
  if (format === 'long') results = results.filter((r) => !r.isShort);
  if (format === 'short') results = results.filter((r) => r.isShort);
  const minScore = Number(opts.min) || 0;
  // With a minimum picked, videos whose channel average is unknown can't be shown as meeting it.
  results = results.filter((r) => (minScore ? r.score != null && r.score >= minScore : true));
  results.sort((a, b) => (b.score ?? -1) - (a.score ?? -1));

  return { ok: true, mode, query, seed, region, period: days, results, checkedAt: new Date().toISOString() };
}

// ---- Live counter -------------------------------------------------------------
// Lightweight: one API unit per call. Subscriber counts over 1,000 are rounded by YouTube.
export async function channelCounts(raw, key, fetchFn = fetch) {
  const input = parseInput(raw);
  const id = await resolveChannelId(input, key, fetchFn);
  const d = await api('channels', { part: 'snippet,statistics', id }, key, fetchFn);
  const c = d.items?.[0];
  if (!c) throw new CheckError('Couldn’t find that channel. Check the link and try again.', 404);
  const subs = c.statistics.hiddenSubscriberCount ? null : num(c.statistics.subscriberCount);
  return {
    ok: true,
    id,
    name: c.snippet.title,
    avatar: bestThumb(c.snippet.thumbnails),
    subscribers: subs,
    exact: subs != null && subs < 1000,
    views: num(c.statistics.viewCount),
    videos: num(c.statistics.videoCount),
    at: new Date().toISOString(),
  };
}

// Likes, views and live viewers for one video or live stream (one API unit).
export async function videoCounts(raw, key, fetchFn = fetch) {
  const input = parseInput(raw);
  if (input.kind !== 'video') throw new CheckError('This needs your live stream or video link, not your channel link.');
  const d = await api('videos', { part: 'snippet,statistics,liveStreamingDetails', id: input.id }, key, fetchFn);
  const v = d.items?.[0];
  if (!v) throw new CheckError('Couldn’t find that video. It may be private or deleted.', 404);
  const live = v.liveStreamingDetails || null;
  return {
    ok: true,
    id: v.id,
    title: v.snippet.title,
    thumb: bestThumb(v.snippet.thumbnails),
    likes: num(v.statistics.likeCount), // null when the creator hides likes
    likesEstimate: v.statistics.likeCount == null ? Math.round((num(v.statistics.viewCount) || 0) * TYPICAL_LIKE_RATE) : null,
    views: num(v.statistics.viewCount),
    comments: num(v.statistics.commentCount),
    isLive: v.snippet.liveBroadcastContent === 'live',
    watching: live?.concurrentViewers != null ? num(live.concurrentViewers) : null,
    at: new Date().toISOString(),
  };
}

// Is this one video earning money? A video can only earn if its channel is paid by YouTube,
// and then only if ads actually run on it (or, for Shorts, through the shared Shorts ad pool).
export function videoMonetization({ isShort, duration, madeForKids, licensed, ads, channel }) {
  const ch = channel.verdict;
  const chLabel = { monetized: 'yes', likely: 'probably', unknown: 'can’t tell', unlikely: 'probably not', not_monetized: 'no' }[ch];
  const evidence = [];
  const add = (label, value, weight) => evidence.push({ label, value, weight });
  add('Channel is monetized', `${chLabel}${channel.monetization.confidence ? ` (how sure: ${channel.monetization.confidence.toLowerCase()})` : ''}`,
    ch === 'monetized' ? 'proof' : ch === 'not_monetized' ? 'against' : ch === 'likely' ? 'strong' : 'info');
  const adsKnown = !!ads && !isShort;
  if (!isShort) {
    add('Ads scheduled on this video', !ads ? 'couldn’t check, YouTube was busy' : ads.ads ? 'yes' : 'no', ads?.ads ? 'strong' : 'info');
    if (ads?.midrolls) add('Mid-roll ad breaks', String(ads.midrolls), 'strong');
  }
  add('Managed by a YouTube content partner', licensed ? 'yes' : 'no', licensed ? 'strong' : 'info');
  if (madeForKids) add('Made for kids', 'yes (fewer, simpler ads)', 'info');
  if (isShort) add('Format', 'Short (earns from the shared Shorts ad pool)', 'info');
  else if (duration >= 480) add('Long enough for mid-roll ads (8+ minutes)', 'yes', 'info');

  let verdict, detail, confidence;
  const notes = [];
  if (ch === 'not_monetized') {
    verdict = 'not_monetized'; confidence = channel.monetization.confidence;
    detail = 'This video can’t earn money because its channel isn’t monetized.';
    if (ads?.ads) notes.push('Ads may still show on it, but YouTube keeps that money, not the creator.');
  } else if (isShort) {
    verdict = ch === 'monetized' ? 'monetized' : ch === 'likely' ? 'likely' : ch === 'unlikely' ? 'unlikely' : 'unknown';
    confidence = ch === 'monetized' ? 'High' : ch === 'likely' ? 'Medium' : 'Low';
    detail = ch === 'monetized' ? 'Shorts on monetized channels earn a share of YouTube’s Shorts ad money, based on their views.'
      : ch === 'likely' ? 'The channel is probably monetized, so this Short probably earns from the Shorts ad pool.'
      : 'Whether this Short earns depends on its channel, and we can’t confirm the channel is monetized.';
  } else if (adsKnown && ads.ads) {
    if (ch === 'monetized') { verdict = 'monetized'; confidence = 'Very high'; detail = 'The channel is monetized and YouTube is running ads on this video.'; }
    else if (ch === 'likely') { verdict = 'likely'; confidence = 'High'; detail = 'YouTube is running ads on this video and its channel is probably monetized.'; }
    else { verdict = 'likely'; confidence = 'Medium'; detail = 'YouTube is running ads on this video, but we couldn’t confirm its channel gets paid.'; }
  } else if (adsKnown && !ads.ads) {
    // Seeing no ads is weak evidence: YouTube often serves automated checks a page without ads even when
    // real viewers get them (country, consent, who is asking). So on a monetized channel it doesn't flip the answer.
    if (ch === 'monetized' || ch === 'likely') {
      verdict = 'likely'; confidence = ch === 'monetized' ? 'Medium' : 'Low';
      detail = ch === 'monetized' ? 'Its channel is monetized, so this video most likely earns too. We didn’t see ads scheduled when we checked, which often happens with automated checks.' : 'Its channel is probably monetized. We didn’t see ads scheduled on this video when we checked.';
      notes.push('If ads really are off, the creator may have turned them off for this video or YouTube may have limited them (for example for its content). Viewers in other countries can still see ads.');
    } else {
      verdict = 'unlikely'; confidence = 'Low';
      detail = 'We didn’t see ads scheduled on this video, and we can’t confirm its channel is monetized.';
      notes.push('Some viewers and countries may still see ads.');
    }
  } else {
    if (ch === 'monetized') { verdict = 'likely'; confidence = licensed ? 'High' : 'Medium'; detail = 'Its channel is monetized, but we couldn’t check this video’s ads right now, so try again in a few minutes.'; }
    else if (ch === 'likely') { verdict = 'likely'; confidence = 'Medium'; detail = 'Its channel is probably monetized. We couldn’t check this video’s ads right now.'; }
    else { verdict = ch === 'unlikely' ? 'unlikely' : 'unknown'; confidence = 'Low'; detail = 'We couldn’t check this video’s ads, and its channel’s status is unclear.'; }
  }
  if (madeForKids && verdict !== 'not_monetized') notes.push('Made-for-kids videos show fewer ads, so they earn less per view.');
  return { verdict, detail, confidence, evidence, notes };
}
