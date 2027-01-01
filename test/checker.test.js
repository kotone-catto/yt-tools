import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseInput, monetizationFlag } from '../src/checker.js';
import { analyzeChannel, analyzeVideo } from '../src/yt.js';

const CH = 'UCX6OQ3DkcsbYNE6H8uQQuVA';
const day = (n) => new Date(Date.now() - n * 86400000).toISOString();

test('parses link formats', () => {
  const v = { kind: 'video', id: 'dQw4w9WgXcQ' };
  for (const s of ['https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10', 'youtu.be/dQw4w9WgXcQ?si=x', 'https://m.youtube.com/shorts/dQw4w9WgXcQ',
    'youtube.com/live/dQw4w9WgXcQ', 'https://www.youtube.com/embed/dQw4w9WgXcQ', 'dQw4w9WgXcQ',
    'https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=RDx&start_radio=1'])
    assert.deepEqual(parseInput(s), v, s);
  assert.equal(parseInput('https://www.youtube.com/@MrBeast/videos').url, 'https://www.youtube.com/@MrBeast');
  assert.equal(parseInput(CH).url, `https://www.youtube.com/channel/${CH}`);
  assert.throws(() => parseInput('https://vimeo.com/123'));
  assert.throws(() => parseInput(''));
});

test('reads the old flag', () => {
  assert.equal(monetizationFlag('{"key":"is_monetization_enabled","value":"true"}'), 'true');
  assert.equal(monetizationFlag('nothing'), null);
});

// A fake YouTube: API answers plus a channel page.
function fakeYouTube({ subs = 50000, hidden = false, join = false, store = false, flag = null, pageStatus = 200, ads = null, licensed = false } = {}) {
  const vids = [
    { id: 'aaaaaaaaaaa', age: 1, views: 5000, dur: 'PT10M', short: false },
    { id: 'bbbbbbbbbbb', age: 5, views: 20000, dur: 'PT12M', short: false },
    { id: 'ccccccccccc', age: 9, views: 10000, dur: 'PT8M', short: false },
    { id: 'ddddddddddd', age: 12, views: 90000, dur: 'PT40S', short: true },
    { id: 'eeeeeeeeeee', age: 40, views: 30000, dur: 'PT11M', short: false },
  ];
  const ok = (body) => ({ ok: true, status: 200, url: '', json: async () => body, text: async () => JSON.stringify(body) });
  return async (url) => {
    const u = new URL(url);
    const p = u.searchParams;
    if (u.hostname === 'www.youtube.com' && u.pathname === '/watch') {
      if (!ads) return { ok: false, status: 429, url, text: async () => '' };
      const page = '"videoDetails":{}' + (ads === 'none' ? '' : '"adPlacements":[{"adPlacementRenderer":{"config":{"adPlacementConfig":{"kind":"AD_PLACEMENT_KIND_START","adTimeOffset":{"offsetStartMilliseconds":"0"}}}}}' +
        (ads === 'mid' ? ',{"adPlacementRenderer":{"config":{"adPlacementConfig":{"kind":"AD_PLACEMENT_KIND_MILLISECONDS","adTimeOffset":{"offsetStartMilliseconds":"240000"}}}}}' : '') + ']');
      return { ok: true, status: 200, url, text: async () => page };
    }
    if (u.hostname === 'www.youtube.com') {
      const page = `<link rel="canonical" href="https://www.youtube.com/channel/${CH}">"externalId":"${CH}"` +
        (flag ? `{"key":"is_monetization_enabled","value":"${flag}"}` : '') + (join ? '"sponsorButton":{}' : '') +
        (store ? '"tabRenderer":{"endpoint":{"browseEndpoint":{"browseId":"UCx","params":"EgVzdG9yZfIGBAoCGgA%3D","canonicalBaseUrl":"/@test"}},"title":"Store","trackingParams":"x"}' : '');
      return { ok: pageStatus === 200, status: pageStatus, url, text: async () => page };
    }
    const path = u.pathname.split('/').pop();
    if (path === 'channels') {
      if (p.get('forHandle') === '@nobody') return ok({ items: [] });
      return ok({ items: [{ id: CH, snippet: { title: 'Test', customUrl: '@test', publishedAt: '2015-01-01T00:00:00Z', thumbnails: { high: { url: 'https://yt3.ggpht.com/a' } } },
        statistics: { subscriberCount: String(subs), hiddenSubscriberCount: hidden, viewCount: '1000000', videoCount: '5' },
        contentDetails: { relatedPlaylists: { uploads: 'UU' + CH.slice(2) } }, status: {} }] });
    }
    if (path === 'playlistItems') {
      const list = p.get('playlistId').startsWith('UUSH') ? vids.filter((v) => v.short) : vids;
      return ok({ items: list.map((v) => ({ contentDetails: { videoId: v.id } })) });
    }
    if (path === 'videos') {
      const ids = p.get('id').split(',');
      return ok({ items: vids.filter((v) => ids.includes(v.id)).map((v) => ({ id: v.id,
        snippet: { title: 'Video ' + v.id, channelId: CH, publishedAt: day(v.age), thumbnails: {} },
        statistics: { viewCount: String(v.views), likeCount: String(v.views / 20), commentCount: '10' },
        contentDetails: { duration: v.dur, licensedContent: licensed }, status: {} })) });
    }
    if (path === 'commentThreads') return ok({ items: [
      { snippet: { totalReplyCount: 2, topLevelComment: { snippet: { textDisplay: 'Can you review the Sony one next?', likeCount: 40 } } } },
      { snippet: { totalReplyCount: 0, topLevelComment: { snippet: { textDisplay: 'Great video', likeCount: 90 } } } },
    ] });
    throw new Error('unexpected ' + url);
  };
}

test('big channel with Join button is monetized', async () => {
  const r = await analyzeChannel('@test', 'k', fakeYouTube({ join: true }));
  assert.equal(r.verdict, 'monetized');
  assert.equal(r.stats.subscribers, 50000);
  assert.equal(r.summary.shortCount, 1);
  assert.equal(r.shortsMethod, 'exact');
  // median of settled long videos: 10000, 20000, 30000
  assert.equal(r.summary.medianViewsLong, 20000);
  assert.equal(r.summary.last30.uploads, 4);
  assert.equal(r.summary.last30.longViews, 35000);
  assert.deepEqual(r.earnings.recent30, { low: 35 + 3, mid: 105 + 5, high: 210 + 9 });
});

test('big channel without proof is unknown', async () => {
  const r = await analyzeChannel('@test', 'k', fakeYouTube());
  assert.equal(r.verdict, 'unknown');
});

test('mid-roll ads and partner-managed videos make it very likely', async () => {
  const r = await analyzeChannel('@test', 'k', fakeYouTube({ ads: 'mid', licensed: true }));
  assert.equal(r.verdict, 'likely');
  assert.equal(r.monetization.confidence, 'High');
  assert.ok(r.adChecks.length >= 2 && r.adChecks.every((a) => a.midrolls === 1 && a.preroll));
  assert.ok(r.monetization.evidence.some((e) => /mid-roll/.test(e.label)));
});

test('ads on recent videos alone mean probably monetized', async () => {
  const r = await analyzeChannel('@test', 'k', fakeYouTube({ ads: 'pre' }));
  assert.equal(r.verdict, 'likely');
  assert.equal(r.monetization.confidence, 'Medium');
  assert.ok(!r.monetization.evidence.some((e) => /mid-roll/.test(e.label)), 'no mid-roll claim when none were seen');
});

test('no ads anywhere and no other signs means probably not', async () => {
  const r = await analyzeChannel('@test', 'k', fakeYouTube({ ads: 'none' }));
  assert.equal(r.verdict, 'unlikely');
});

test('proof beats everything else', async () => {
  const r = await analyzeChannel('@test', 'k', fakeYouTube({ store: true, ads: 'none' }));
  assert.equal(r.verdict, 'monetized');
  assert.match(r.monetization.detail, /Store/);
});

test('under 500 subscribers is not monetized', async () => {
  const r = await analyzeChannel('@test', 'k', fakeYouTube({ subs: 320 }));
  assert.equal(r.verdict, 'not_monetized');
  assert.equal(r.earnings.applies, false);
});

test('hidden subscriber count never claims not monetized', async () => {
  const r = await analyzeChannel('@test', 'k', fakeYouTube({ subs: 0, hidden: true }));
  assert.equal(r.verdict, 'unknown');
});

test('old flag wins when present', async () => {
  const r = await analyzeChannel('@test', 'k', fakeYouTube({ flag: 'false', join: false }));
  assert.equal(r.verdict, 'not_monetized');
});

test('blocked channel page still returns stats', async () => {
  const r = await analyzeChannel('@test', 'k', fakeYouTube({ pageStatus: 429 }));
  assert.equal(r.verdict, 'unknown');
  assert.equal(r.stats.views, 1000000);
  assert.match(r.monetization.evidence[1].value, /couldn’t load/);
});

test('unknown handle gives a clear error', async () => {
  await assert.rejects(analyzeChannel('@nobody', 'k', fakeYouTube({ pageStatus: 404 })), /find that channel/);
});

test('video performance against the channel median', async () => {
  const r = await analyzeVideo('https://youtu.be/bbbbbbbbbbb', 'k', fakeYouTube({ join: true }));
  assert.equal(r.stats.views, 20000);
  assert.equal(r.performance.multiple, 1);
  assert.equal(r.performance.rank, 2);
  assert.equal(r.video.isShort, false);
  assert.equal(r.earnings.mid, 60);
});

test('missing key gives a setup message', async () => {
  await assert.rejects(analyzeChannel('@test', undefined, fakeYouTube()), /isn’t fully set up/);
});

test('outliers rank videos by views over channel average', async () => {
  const ok = (body) => ({ ok: true, status: 200, json: async () => body });
  const calls = [];
  const f = async (url) => {
    const u = new URL(url); const p = u.searchParams; const path = u.pathname.split('/').pop(); calls.push(path);
    if (path === 'search') return ok({ items: [{ id: { videoId: 'v1v1v1v1v1v' } }, { id: { videoId: 'v2v2v2v2v2v' } }] });
    if (path === 'videos') return ok({ items: [
      { id: 'v1v1v1v1v1v', snippet: { title: 'One', channelId: 'UCa', channelTitle: 'A', publishedAt: day(10), thumbnails: {} }, statistics: { viewCount: '50000' }, contentDetails: { duration: 'PT10M' } },
      { id: 'v2v2v2v2v2v', snippet: { title: 'Two', channelId: 'UCb', channelTitle: 'B', publishedAt: day(10), thumbnails: {} }, statistics: { viewCount: '900000' }, contentDetails: { duration: 'PT10M' } },
    ] });
    if (path === 'channels') return ok({ items: [
      { id: 'UCa', snippet: {}, statistics: { viewCount: '1000000', videoCount: '100', subscriberCount: '5000' } },
      { id: 'UCb', snippet: {}, statistics: { viewCount: '100000000', videoCount: '100', subscriberCount: '2000000' } },
    ] });
    throw new Error(url);
  };
  const { findOutliers } = await import('../src/yt.js');
  const r = await findOutliers({ mode: 'topic', q: 'budget cameras', period: '30d' }, 'k', f);
  assert.equal(r.results[0].id, 'v1v1v1v1v1v'); // 50000 / 10000 = 5x beats 900000 / 1000000 = 0.9x
  assert.equal(r.results[0].score, 5);
  assert.equal(r.results[1].score, 0.9);
  await assert.rejects(findOutliers({ mode: 'topic', q: '' }, 'k', f), /Type a topic/);
});

test('VPH for a video and the channel typical VPH', async () => {
  const r = await analyzeVideo('https://youtu.be/bbbbbbbbbbb', 'k', fakeYouTube({ join: true }));
  // 20000 views over 5 days = 166.7 views per hour
  assert.ok(Math.abs(r.stats.vph - 166.7) < 0.2, String(r.stats.vph));
  // only one long video of a similar age (2.5–15 days), so VPH is not compared
  assert.equal(r.performance.vphMultiple, null);
  const c = await analyzeChannel('@test', 'k', fakeYouTube());
  assert.ok(c.summary.recentVph > 0);
});

test('video details include tags, hashtags and the full description', async () => {
  const r = await analyzeVideo('https://youtu.be/bbbbbbbbbbb', 'k', fakeYouTube());
  assert.deepEqual(r.video.tags, []);
  assert.equal(typeof r.video.description.text, 'string');
  assert.equal(r.comments, undefined);
});

test('live counts', async () => {
  const { channelCounts } = await import('../src/yt.js');
  const r = await channelCounts('@test', 'k', fakeYouTube({ subs: 640 }));
  assert.equal(r.subscribers, 640);
  assert.equal(r.exact, true);
  assert.equal(r.views, 1000000);
});

test('like counts for a video', async () => {
  const { videoCounts } = await import('../src/yt.js');
  const r = await videoCounts('https://youtu.be/bbbbbbbbbbb', 'k', fakeYouTube());
  assert.equal(r.likes, 1000);
  assert.equal(r.views, 20000);
  await assert.rejects(videoCounts('@test', 'k', fakeYouTube()), /not your channel/);
});

test('hidden likes are estimated from the channel like rate', async () => {
  const { estimateLikes } = await import('../src/yt.js');
  const e = estimateLikes(10000, [{ views: 1000, likes: 50 }, { views: 2000, likes: 100 }, { views: 1000, likes: 50 }]);
  assert.equal(e.likes, 500);
  assert.equal(e.rate, 5);
  const t = estimateLikes(10000, []);
  assert.equal(t.likes, 350);
  assert.match(t.basis, /typical/);
});

test('used-up daily allowance is reported with a code', async () => {
  const f = async () => ({ ok: false, status: 403, json: async () => ({ error: { errors: [{ reason: 'quotaExceeded' }] } }) });
  await assert.rejects(analyzeChannel('@test', 'k', f), (e) => e.code === 'quota' && /used up/.test(e.message));
});

test('video-level verdicts', async () => {
  const { videoMonetization } = await import('../src/yt.js');
  const ch = (verdict, confidence = 'Proven') => ({ verdict, monetization: { confidence } });
  const base = { isShort: false, duration: 600, madeForKids: false, licensed: true };
  assert.equal(videoMonetization({ ...base, ads: { ads: true }, channel: ch('monetized') }).verdict, 'monetized');
  // seeing no ads doesn't overrule a monetized channel (automated checks often get pages without ads)
  assert.equal(videoMonetization({ ...base, ads: { ads: false }, channel: ch('monetized') }).verdict, 'likely');
  assert.equal(videoMonetization({ ...base, ads: { ads: false }, channel: ch('unknown') }).verdict, 'unlikely');
  assert.equal(videoMonetization({ ...base, ads: null, channel: ch('monetized') }).verdict, 'likely');
  const nm = videoMonetization({ ...base, ads: { ads: true }, channel: ch('not_monetized') });
  assert.equal(nm.verdict, 'not_monetized'); assert.match(nm.notes[0], /YouTube keeps/);
  assert.equal(videoMonetization({ ...base, isShort: true, ads: null, channel: ch('monetized') }).verdict, 'monetized');
});

test('keyword suggestions are merged and ranked', async () => {
  const { suggestKeywords } = await import('../src/keywords.js');
  const f = async (url) => { const q = new URL(url).searchParams.get('q');
    const list = q === 'budget camera' ? ['budget camera', 'budget camera for youtube', 'budget camera 4k'] : [q + ' a', 'budget camera for youtube'];
    return { ok: true, text: async () => JSON.stringify([q, list]) }; };
  const r = await suggestKeywords('Budget  Camera', {}, f);
  assert.equal(r.keywords[0].keyword, 'budget camera for youtube');
  assert.equal(r.keywords[0].level, 'high');
  assert.ok(!r.keywords.some((k) => k.keyword === 'budget camera'));
  await assert.rejects(suggestKeywords('a', {}, f), /Type a topic/);
});

test('keyword competition levels', async () => {
  const { keywordCompetition } = await import('../src/keywords.js');
  const mk = (subs) => async (url) => { const p = new URL(url).pathname.split('/').pop();
    const ok = (b) => ({ ok: true, json: async () => b });
    if (p === 'search') return ok({ pageInfo: { totalResults: 5000 }, items: Array.from({ length: 10 }, (_, i) => ({ id: { videoId: 'v' + i } })) });
    if (p === 'videos') return ok({ items: Array.from({ length: 10 }, (_, i) => ({ id: 'v' + i, snippet: { title: 'Budget camera ' + i, channelId: 'c' + i, channelTitle: 'C', publishedAt: new Date().toISOString(), thumbnails: {} }, statistics: { viewCount: '1000' } })) });
    return ok({ items: Array.from({ length: 10 }, (_, i) => ({ id: 'c' + i, statistics: { subscriberCount: String(subs) } })) }); };
  assert.equal((await keywordCompetition('budget camera', {}, 'k', mk(5e6))).level, 'high');
  assert.equal((await keywordCompetition('budget camera', {}, 'k', mk(2000))).level, 'low');
});

test('keyword popularity from how early YouTube suggests it', async () => {
  const { keywordPopularity } = await import('../src/keywords.js');
  const f = (needs) => async (url) => { const q = new URL(url).searchParams.get('q');
    const list = q.length >= needs ? ['budget camera for youtube', 'other'] : ['other'];
    return { ok: true, text: async () => JSON.stringify([q, list]) }; };
  const early = await keywordPopularity('budget camera for youtube', {}, f(3));
  const late = await keywordPopularity('budget camera for youtube', {}, f(20));
  const never = await keywordPopularity('budget camera for youtube', {}, f(99));
  assert.ok(early.popularity > late.popularity, `${early.popularity} > ${late.popularity}`);
  assert.equal(never.popularity, 0); assert.equal(never.level, 'rare');
});

test('rank tracker finds a video and lists tags it is missing', async () => {
  const { rankTracker } = await import('../src/keywords.js');
  const f = async (url) => { const u = new URL(url); const p = u.pathname.split('/').pop(); const ok = (b) => ({ ok: true, json: async () => b });
    if (p === 'search') return ok({ items: Array.from({ length: 20 }, (_, i) => ({ id: { videoId: ('vid' + i).padEnd(11, 'x') }, snippet: { title: 'Budget camera ' + i, channelTitle: 'C', channelId: 'UC' + i, thumbnails: {} } })) });
    if (p === 'videos') return ok({ items: u.searchParams.get('id').split(',').map((id) => ({ id, snippet: { title: 'Budget camera review', description: 'budget camera stuff', tags: id === 'vid7xxxxxxx' ? ['cam'] : ['budget camera', 'camera review', 'cheap camera'] } })) });
    throw new Error(url); };
  const r = await rankTracker('budget camera', 'https://youtu.be/vid7xxxxxxx', {}, 'k', f);
  assert.equal(r.position, 8);
  assert.equal(r.gap.keywordAsTag, false);
  assert.ok(r.gap.missingTags.some((t) => t.tag === 'budget camera'));
});

test('top channels are sorted by subscribers', async () => {
  const { topChannels } = await import('../src/keywords.js');
  const f = async (url) => { const p = new URL(url).pathname.split('/').pop(); const ok = (b) => ({ ok: true, json: async () => b });
    if (p === 'search') return ok({ items: [{ id: { channelId: 'a' } }, { id: { channelId: 'b' } }] });
    return ok({ items: [{ id: 'a', snippet: { title: 'A', publishedAt: '2020-01-01T00:00:00Z', thumbnails: {} }, statistics: { subscriberCount: '100', viewCount: '1000', videoCount: '10' } }, { id: 'b', snippet: { title: 'B', publishedAt: '2020-01-01T00:00:00Z', thumbnails: {} }, statistics: { subscriberCount: '900', viewCount: '9000', videoCount: '10' } }] }); };
  const r = await topChannels('camera', {}, 'k', f);
  assert.equal(r.channels[0].name, 'B'); assert.equal(r.channels[0].avgViews, 900);
});

// A tiny in-memory stand-in for Cloudflare KV.
const memKV = () => { const m = new Map(); return { get: async (k, t) => (m.has(k) ? (t === 'json' ? JSON.parse(m.get(k)) : m.get(k)) : null), put: async (k, v) => { m.set(k, v); }, delete: async (k) => { m.delete(k); }, m }; };

test('growth history: one snapshot a day, capped tracking, gains', async () => {
  const { recordSnapshot, channelHistory } = await import('../src/history.js');
  const kv = memKV();
  await recordSnapshot(kv, { id: CH, subscribers: 100, views: 1000, videos: 5 });
  await recordSnapshot(kv, { id: CH, subscribers: 120, views: 1100, videos: 5 }); // same day: ignored
  const pts = JSON.parse(kv.m.get('h:' + CH));
  assert.equal(pts.length, 1); assert.equal(pts[0].s, 100);
  // pretend yesterday and a week ago exist
  const d = (n) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
  kv.m.set('h:' + CH, JSON.stringify([{ d: d(8), s: 50, v: 500, n: 3 }, { d: d(1), s: 90, v: 900, n: 4 }, { d: d(0), s: 100, v: 1000, n: 5 }]));
  const h = await channelHistory(CH, { HISTORY: kv, YT_API_KEY: 'k' });
  assert.equal(h.gains.day.subs, 10); assert.equal(h.gains.week.views, 500); assert.equal(h.tracking, true);
});

test('growth history frees up room by itself', async () => {
  const { recordSnapshot, snapshotAll, compact } = await import('../src/history.js');
  const d = (n) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
  // channels nobody checked for 90+ days are forgotten by the daily job
  const kv = memKV();
  kv.m.set('tracked', JSON.stringify([{ id: 'UCold', seen: d(120) }, { id: 'UCnew', seen: d(2) }])); kv.m.set('h:UCold', '[]');
  await snapshotAll({ HISTORY: kv, YT_API_KEY: 'k' }, async () => ({ ok: true, json: async () => ({ items: [] }) }));
  assert.deepEqual(JSON.parse(kv.m.get('tracked')).map((x) => x.id), ['UCnew']); assert.equal(kv.m.has('h:UCold'), false);
  // when full, the least recently viewed channel makes room
  const full = memKV();
  full.m.set('tracked', JSON.stringify(Array.from({ length: 400 }, (_, i) => ({ id: 'UC' + i, seen: i === 7 ? d(40) : d(1) })))); full.m.set('h:UC7', '[]');
  const r = await recordSnapshot(full, { id: 'UCbrandnew', subscribers: 1, views: 1, videos: 1 });
  assert.equal(r.tracked, true); const ids = JSON.parse(full.m.get('tracked')).map((x) => x.id);
  assert.equal(ids.length, 400); assert.ok(!ids.includes('UC7')); assert.ok(ids.includes('UCbrandnew')); assert.equal(full.m.has('h:UC7'), false);
  // old history is thinned to one point a week, recent stays daily
  const pts = Array.from({ length: 400 }, (_, i) => ({ d: d(400 - i), s: i, v: i, n: i }));
  const c = compact(pts);
  assert.ok(c.length < 300 && c.length > 200, String(c.length));
  const recent = (p) => (Date.now() - Date.parse(p.d)) / 864e5 <= 170;
  assert.equal(c.filter(recent).length, pts.filter(recent).length, 'every recent daily point is kept');
});

test('plain search returns channels first, then videos', async () => {
  const { searchYouTube } = await import('../src/keywords.js');
  const f = async (url) => { const u = new URL(url); const p = u.pathname.split('/').pop(); const ok = (b) => ({ ok: true, json: async () => b });
    if (p === 'search') return ok({ items: [{ id: { kind: 'youtube#video', videoId: 'v1' }, snippet: { title: 'A video', channelTitle: 'MKBHD', thumbnails: {} } }, { id: { kind: 'youtube#channel', channelId: 'UC1' }, snippet: { title: 'Marques Brownlee', channelTitle: 'Marques Brownlee', thumbnails: {} } }] });
    if (p === 'channels') return ok({ items: [{ id: 'UC1', snippet: { customUrl: '@mkbhd' }, statistics: { subscriberCount: '21500000', videoCount: '1874' } }] });
    return ok({ items: [{ id: 'v1', statistics: { viewCount: '5000' } }] }); };
  const r = await searchYouTube('mkbhd', {}, 'k', f);
  assert.equal(r.results[0].kind, 'channel'); assert.equal(r.results[0].subscribers, 21500000); assert.equal(r.results[0].handle, '@mkbhd');
  assert.equal(r.results[1].url, 'https://www.youtube.com/watch?v=v1');
});

test('thumbnail download: only YouTube images, saved as a file named after the video', async () => {
  const { handle } = await import('../src/handler.js');
  const real = globalThis.fetch;
  globalThis.fetch = async () => new Response('img', { headers: { 'content-type': 'image/jpeg' } });
  try {
    const u = encodeURIComponent('https://i.ytimg.com/vi/abc/maxresdefault.jpg');
    const r = await handle(new Request(`https://x/api/img?u=${u}&dl=${encodeURIComponent('My "best" video / 2026')}`));
    assert.equal(r.status, 200);
    const cd = r.headers.get('content-disposition');
    assert.match(cd, /^attachment; filename="My -best- video - 2026\.jpg"/);
    const plain = await handle(new Request(`https://x/api/img?u=${u}`));
    assert.equal(plain.headers.get('content-disposition'), null);
    const bad = await handle(new Request(`https://x/api/img?u=${encodeURIComponent('https://evil.example/x.jpg')}&dl=x`));
    assert.equal(bad.status, 403);
  } finally { globalThis.fetch = real; }
});

test('worldwide: trending merges big countries, search drops the country filter', async () => {
  const { findOutliers } = await import('../src/yt.js');
  const seen = [];
  const vid = (id, sec) => ({ id, snippet: { title: 't ' + id, channelId: 'C1', channelTitle: 'Ch', publishedAt: new Date(Date.now() - 2 * 864e5).toISOString(), thumbnails: {} }, statistics: { viewCount: '1000' }, contentDetails: { duration: `PT${sec}S` } });
  const f = async (url) => {
    const u = new URL(url); seen.push(u.pathname.split('/').pop() + ':' + (u.searchParams.get('regionCode') || '-') + ':' + (u.searchParams.get('relevanceLanguage') || '-'));
    const r = u.searchParams.get('regionCode');
    if (u.searchParams.get('chart')) return new Response(JSON.stringify({ items: r === 'US' || r === 'IN' ? [{ id: 'b' }, { id: 'a' }] : r === 'JP' ? [{ id: 'a' }] : [] }));
    if (u.pathname.endsWith('/search')) return new Response(JSON.stringify({ items: [{ id: { videoId: 'a' } }] }));
    if (u.pathname.endsWith('/videos')) return new Response(JSON.stringify({ items: u.searchParams.get('id').split(',').map((id) => vid(id, id === 'a' ? 600 : 40)) }));
    return new Response(JSON.stringify({ items: [{ id: 'C1', snippet: { thumbnails: {} }, statistics: { viewCount: '10000', videoCount: '10', subscriberCount: '50' } }] }));
  };
  const t = await findOutliers({ mode: 'trending', region: 'WW', min: '0' }, 'k', f);
  assert.equal(t.region, 'WW');
  assert.equal(seen.filter((x) => x.startsWith('videos:') && x !== 'videos:-:-').length, 12);
  const a = t.results.find((r) => r.id === 'a'), b = t.results.find((r) => r.id === 'b');
  assert.equal(a.countries, 3); assert.equal(b.countries, 2);
  assert.equal(a.isShort, false); assert.equal(b.isShort, true);
  seen.length = 0;
  await findOutliers({ mode: 'topic', q: 'cats', region: 'WW', min: '0' }, 'k', f);
  assert.ok(seen.includes('search:-:-'));
});

test('worldwide keywords: suggestions and searches leave the country out', async () => {
  const { suggestKeywords, topChannels } = await import('../src/keywords.js');
  const urls = [];
  const f = async (url) => { urls.push(String(url)); if (String(url).includes('suggestqueries')) return new Response(JSON.stringify(['q', ['cat toys']])); return new Response(JSON.stringify({ items: [] })); };
  await suggestKeywords('cat', { gl: 'WW', hl: 'en' }, f);
  assert.ok(urls.length && urls.every((u) => !/[?&]gl=/.test(u)));
  urls.length = 0;
  await suggestKeywords('cat', { gl: 'BD', hl: 'en' }, f);
  assert.ok(urls.every((u) => /[?&]gl=bd/.test(u)));
  urls.length = 0;
  await topChannels('cats', { region: 'WW' }, 'k', f).catch(() => {});
  assert.ok(urls.some((u) => u.includes('/search')) && urls.every((u) => !u.includes('regionCode')));
});

test('a single YouTube server hiccup is retried once', async () => {
  const { fetchRetry } = await import('../src/yt.js');
  let n = 0;
  const flaky = async () => (++n === 1 ? new Response('{}', { status: 503 }) : new Response('{"ok":1}'));
  const r = await fetchRetry(flaky, 'https://x');
  assert.equal(r.status, 200); assert.equal(n, 2);
  n = 0; const quota = async () => { n++; return new Response('{}', { status: 403 }); };
  assert.equal((await fetchRetry(quota, 'https://x')).status, 403); assert.equal(n, 1); // not retried
});

test('channel uploads: pages through up to 500 uploads with exact Shorts', async () => {
  const { channelUploads } = await import('../src/yt.js');
  const N = 130, ids = Array.from({ length: N }, (_, i) => 'v' + String(i).padStart(10, '0'));
  let units = 0;
  const f = async (url) => {
    units++; const u = new URL(url), q = u.searchParams;
    if (u.pathname.endsWith('/channels')) return new Response(JSON.stringify({ items: [{ id: 'UC' + 'x'.repeat(22), contentDetails: { relatedPlaylists: { uploads: 'UUxx' } }, statistics: { videoCount: String(N) } }] }));
    if (u.pathname.endsWith('/playlistItems')) {
      const shorts = q.get('playlistId').startsWith('UUSH'), list = shorts ? ids.filter((_, i) => i % 3 === 0) : ids;
      const start = Number(q.get('pageToken') || 0), page = list.slice(start, start + 50);
      return new Response(JSON.stringify({ items: page.map((id) => ({ contentDetails: { videoId: id } })), nextPageToken: start + 50 < list.length ? String(start + 50) : undefined }));
    }
    if (u.pathname.endsWith('/videos')) return new Response(JSON.stringify({ items: q.get('id').split(',').map((id, i) => ({ id, snippet: { title: 't', publishedAt: new Date(Date.now() - (ids.indexOf(id) + 1) * 864e5).toISOString(), thumbnails: {} }, statistics: { viewCount: '100' }, contentDetails: { duration: 'PT10M' } })) }));
    return new Response('{}', { status: 404 });
  };
  const r = await channelUploads('https://www.youtube.com/channel/UC' + 'x'.repeat(22), 'k', f);
  assert.equal(r.videos.length, N); assert.equal(r.complete, true);
  assert.equal(r.videos.filter((v) => v.isShort).length, Math.ceil(N / 3));
  assert.ok(units <= 12, 'units ' + units);
});

test('transcribe: sends audio, language and hint words to Whisper; friendly errors', async () => {
  const { handle } = await import('../src/handler.js');
  let got = null;
  const env = { AI: { run: async (model, input) => { got = { model, input }; return { text: ' Hello there.', transcription_info: { language: 'en' }, segments: [{ start: 0, end: 1.2, text: ' Hello there.' }] }; } } };
  const body = new Uint8Array(5000).fill(7);
  const r = await handle(new Request('https://x/api/transcribe?lang=en&prompt=Gear%20Lab', { method: 'POST', body }), env);
  const j = await r.json();
  assert.equal(j.ok, true); assert.equal(j.segments[0].text, ' Hello there.'); assert.equal(j.language, 'en');
  assert.match(got.model, /whisper/); assert.equal(got.input.language, 'en'); assert.equal(got.input.initial_prompt, 'Gear Lab');
  assert.equal(typeof got.input.audio, 'string'); assert.equal(atob(got.input.audio).length, 5000);
  assert.equal((await handle(new Request('https://x/api/transcribe'), env)).status, 405);
  await handle(new Request('https://x/api/transcribe?mode=song', { method: 'POST', body }), env);
  assert.equal(got.input.vad_filter, false); assert.ok(!/Song lyrics/.test(got.input.initial_prompt || ''));
  await handle(new Request('https://x/api/transcribe?mode=quiet', { method: 'POST', body }), env);
  assert.equal(got.input.vad_filter, false); assert.equal(got.input.no_speech_threshold, 0.8);
  await handle(new Request('https://x/api/transcribe?mode=noisy', { method: 'POST', body }), env);
  assert.equal(got.input.vad_filter, true);
  const quota = { AI: { run: async () => { throw new Error('4006: you have used up your daily free allocation of 10,000 neurons'); } } };
  const q = await handle(new Request('https://x/api/transcribe', { method: 'POST', body }), quota);
  assert.equal(q.status, 429); assert.equal((await q.json()).code, 'ai-quota');
});

test('visitor limits: off by default; when on, counts checks per visitor and stops at the limit', async () => {
  const { handle } = await import('../src/handler.js');
  const store = new Map();
  globalThis.caches = { default: { match: async (r) => (store.has(r.url) ? new Response(store.get(r.url)) : undefined), put: async (r, res) => { store.set(r.url, await res.text()); } } };
  try {
    const req = (ip) => new Request('https://x/api/channel?url=@x', { headers: { 'cf-connecting-ip': ip } });
    // off: no counting at all (the request then fails for lack of an API key, which is fine here)
    await handle(req('1.1.1.1'), {}); assert.equal([...store.keys()].filter((k) => k.includes('limits.internal')).length, 0);
    const env = { VISITOR_LIMITS: 'on', LIMIT_LOOKUPS: '2' };
    const s1 = (await handle(req('1.1.1.1'), env)).status, s2 = (await handle(req('1.1.1.1'), env)).status, r3 = await handle(req('1.1.1.1'), env);
    assert.notEqual(s1, 429); assert.notEqual(s2, 429); assert.equal(r3.status, 429); assert.equal((await r3.json()).code, 'visitor-limit');
    assert.notEqual((await handle(req('2.2.2.2'), env)).status, 429, 'another visitor has their own count');
    assert.ok([...store.keys()].every((k) => !k.includes('1.1.1.1')), 'IP addresses are not stored');
    const free = await handle(new Request('https://x/api/config', { headers: { 'cf-connecting-ip': '1.1.1.1' } }), env);
    assert.equal(free.status, 200, 'free things are never limited');
  } finally { delete globalThis.caches; }
});

test('Shorts by length only count from when Shorts existed (60 s from Sept 2020, 3 minutes from Oct 2024)', async () => {
  const { shortByLength } = await import('../src/yt.js');
  assert.equal(shortByLength(19, '2005-04-24T03:31:52Z'), false, 'Me at the zoo is not a Short');
  assert.equal(shortByLength(45, '2021-06-01T00:00:00Z'), true);
  assert.equal(shortByLength(120, '2022-06-01T00:00:00Z'), false, '2 minutes was too long for a Short in 2022');
  assert.equal(shortByLength(120, '2025-03-01T00:00:00Z'), true);
  assert.equal(shortByLength(200, '2025-03-01T00:00:00Z'), false);
});
