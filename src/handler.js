import { CheckError, parseInput } from './checker.js';
import { analyzeChannel, analyzeVideo, findOutliers, channelCounts, videoCounts, channelUploads, searchChannel } from './yt.js';
import { recordSnapshot, channelHistory } from './history.js';
import { suggestKeywords, keywordCompetition, keywordPopularity, rankTracker, topChannels, searchYouTube } from './keywords.js';

// Bump when results change shape, so cached answers from an older version aren't reused.
const CACHE_VERSION = 'v21';
const CACHE_SECONDS = 60 * 60;
const VIDEO_CACHE_SECONDS = 10 * 60; // videos change fast: reuse for 10 minutes only // reuse a result for 1 hour, so numbers stay fresh but YouTube is asked less

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });

const ROUTES = {
  '/api/channel': analyzeChannel,
  '/api/uploads': true,
  '/api/chansearch': true,
  '/api/video': analyzeVideo,
  '/api/outliers': true,
  '/api/counts': true,
  '/api/likes': true,
  '/api/suggest': true,
  '/api/kwpop': true,
  '/api/rank': true,
  '/api/search': true,
  '/api/history': true,
  '/api/topchannels': true,
  '/api/img': true,
  '/api/competition': true,
};

async function cachedKey(name, run, ttl = CACHE_SECONDS) {
  const cache = typeof caches !== 'undefined' ? caches.default : null;
  if (!cache) return run();
  const key = new Request(`https://cache.internal/${CACHE_VERSION}/` + encodeURIComponent(name));
  const hit = await cache.match(key);
  if (hit) return hit.json();
  const result = await run();
  await cache.put(key, new Response(JSON.stringify(result), { headers: { 'cache-control': `public, max-age=${ttl}` } }));
  return result;
}

// "Right now" VPH: remember a video's view count, and on the next check measure views gained per hour since then.
async function liveVph(result) {
  const cache = typeof caches !== 'undefined' ? caches.default : null;
  if (!cache || !result?.video) return result;
  const key = new Request('https://cache.internal/snap/' + result.video.id);
  const now = Date.now();
  const views = result.stats.views;
  const prev = await cache.match(key).then((r) => r && r.json()).catch(() => null);
  const mins = prev ? (now - prev.at) / 60000 : 0;
  if (prev && mins >= 10 && views >= prev.views) {
    result.stats.liveVph = Math.round(((views - prev.views) / (mins / 60)) * 10) / 10;
    result.stats.liveMinutes = Math.round(mins);
  }
  if (!prev || mins >= 10) {
    await cache.put(key, new Response(JSON.stringify({ views, at: now }), { headers: { 'cache-control': 'public, max-age=172800' } }));
  }
  return result;
}

async function cached(name, raw, run) {
  const cache = typeof caches !== 'undefined' ? caches.default : null; // Cloudflare only
  if (!cache) return run();
  const p = parseInput(raw); // friendly error for bad links before anything is fetched
  const key = new Request(`https://cache.internal/${CACHE_VERSION}${name}/${p.kind}/${encodeURIComponent(p.id || p.url.toLowerCase())}`);
  const hit = await cache.match(key);
  if (hit) return hit.json();
  const result = await run();
  const ttl = name === '/api/video' ? VIDEO_CACHE_SECONDS : CACHE_SECONDS;
  await cache.put(key, new Response(JSON.stringify(result), { headers: { 'cache-control': `public, max-age=${ttl}` } }));
  return result;
}

// Lets the page read YouTube thumbnail pixels (for the thumbnail score). Only YouTube's image hosts.
async function imageRelay(u, dl = null) {
  let target;
  try { target = new URL(u); } catch { return new Response('Bad image link', { status: 400 }); }
  if (target.protocol !== 'https:' || !['i.ytimg.com', 'yt3.ggpht.com', 'i9.ytimg.com'].includes(target.hostname)) return new Response('Not allowed', { status: 403 });
  let r;
  try { r = await fetch(target.toString(), { cf: { cacheTtl: 86400, cacheEverything: true } }); } catch { return new Response('Couldn’t reach YouTube for this image. Try again.', { status: 502 }); }
  if (!r.ok) return new Response('Image not found', { status: 404 });
  const headers = { 'content-type': r.headers.get('content-type') || 'image/jpeg', 'cache-control': 'public, max-age=86400' };
  if (dl != null) {
    // Save as a file named after the video (only safe characters; the rest become dashes).
    const ext = /webp/.test(headers['content-type']) ? 'webp' : 'jpg';
    const name = (dl.normalize('NFKD').replace(/[^\w .()-]+/g, '-').replace(/-{2,}/g, '-').trim().slice(0, 80) || 'thumbnail') + '.' + ext;
    headers['content-disposition'] = `attachment; filename="${name.replace(/"/g, '')}"; filename*=UTF-8''${encodeURIComponent(name)}`;
  }
  return new Response(r.body, { headers });
}

// ---------- fair-use limits per visitor (off unless VISITOR_LIMITS=on in Cloudflare) ----------
// Counts per visitor per day: requests that use the YouTube allowance, and transcription minutes.
// A visitor is a daily-changing hash of their IP (the IP itself is never stored); counts live in the
// edge cache, so they cost nothing. Resets at midnight UTC.
const COSTLY = new Set(['/api/channel', '/api/video', '/api/outliers', '/api/uploads', '/api/competition', '/api/rank', '/api/search', '/api/topchannels', '/api/chansearch']);
async function visitorKey(request) {
  const ip = request.headers.get('cf-connecting-ip') || request.headers.get('x-forwarded-for') || 'unknown';
  const day = new Date().toISOString().slice(0, 10);
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(day + '|' + ip));
  return day + '/' + [...new Uint8Array(h)].slice(0, 10).map((b) => b.toString(16).padStart(2, '0')).join('');
}
async function useAllowance(request, env, kind, amount) {
  if (env.VISITOR_LIMITS !== 'on' || typeof caches === 'undefined') return null;
  const max = kind === 'lookups' ? Number(env.LIMIT_LOOKUPS) || 150 : (Number(env.LIMIT_TRANSCRIBE_MINUTES) || 20) * 60;
  const key = new Request(`https://limits.internal/${await visitorKey(request)}/${kind}`);
  const cache = caches.default, hit = await cache.match(key), used = hit ? Number(await hit.text()) || 0 : 0;
  if (used + amount > max) {
    const what = kind === 'lookups' ? `${max} checks` : `${Math.round(max / 60)} minutes of transcription`;
    return json({ ok: false, code: 'visitor-limit', error: `You’ve reached today’s fair-use limit on this site (${what} a day). It resets at midnight UTC.` }, 429);
  }
  const secsLeft = Math.max(60, Math.ceil((Date.parse(new Date().toISOString().slice(0, 10) + 'T24:00:00Z') - Date.now()) / 1000));
  await cache.put(key, new Response(String(used + amount), { headers: { 'cache-control': `public, max-age=${secsLeft}` } }));
  return null;
}

// Transcript tool: one short piece of audio (16 kHz mono WAV, cut up in the browser) in, timed text out.
// Uses Cloudflare Workers AI's Whisper. Pieces are capped at about 70 seconds, so each request stays small.
const WHISPER = '@cf/openai/whisper-large-v3-turbo';
async function transcribe(request, env) {
  if (request.method !== 'POST') return json({ ok: false, error: 'Send the audio with POST.' }, 405);
  if (!env.AI) return json({ ok: false, error: 'Transcription isn’t set up on this site yet.' }, 500);
  const len = Number(request.headers.get('content-length') || 0);
  if (len > 3_000_000) return json({ ok: false, error: 'That piece of audio is too long. Try again.' }, 413);
  const body = await request.arrayBuffer();
  if (body.byteLength < 1000 || body.byteLength > 3_000_000) return json({ ok: false, error: 'That piece of audio is empty or too long.' }, 400);
  const limited = await useAllowance(request, env, 'transcribe', Math.ceil((body.byteLength - 44) / 32000)); // 16 kHz mono 16-bit = 32,000 bytes a second
  if (limited) return limited;
  const u = new URL(request.url), lang = (u.searchParams.get('lang') || '').toLowerCase();
  // Context for accuracy: names/words to get right, plus the end of the previous piece (Whisper's initial_prompt).
  const prompt = (u.searchParams.get('prompt') || '').replace(/\s+/g, ' ').trim().slice(0, 400);
  const mode = u.searchParams.get('mode') || 'talk', song = mode === 'song', task = u.searchParams.get('task');
  // base64 the WAV in slices (large strings in one go are slow)
  const bytes = new Uint8Array(body); let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  try {
    const r = await env.AI.run(WHISPER, song
      // Songs: don't skip sung parts as "not speech", and tell Whisper it is lyrics; speech: skip silence and noise.
      ? { audio: btoa(bin), vad_filter: false, no_speech_threshold: 0.85, condition_on_previous_text: false, beam_size: 5, ...(prompt ? { initial_prompt: prompt } : {}) /* the lyrics themselves, in the song’s own language: an English lead-in pulled other languages toward English */, ...(/^[a-z]{2,3}$/.test(lang) ? { language: lang } : {}), ...(task === 'translate' ? { task } : {}) }
      // quiet voices and whispers: don't let the silence filter drop soft speech
      : { audio: btoa(bin), vad_filter: mode !== 'quiet', ...(mode === 'quiet' ? { no_speech_threshold: 0.8 } : {}), condition_on_previous_text: false, beam_size: 5, ...(prompt ? { initial_prompt: prompt } : {}), ...(/^[a-z]{2,3}$/.test(lang) ? { language: lang } : {}), ...(task === 'translate' ? { task } : {}) });
    return json({ ok: true, language: r.transcription_info?.language || null, languageProb: r.transcription_info?.language_probability ?? null, text: r.text || '', segments: (r.segments || []).map((x) => ({ start: x.start, end: x.end, text: x.text, ...(x.words?.length ? { words: x.words.map((w) => [w.word, w.start, w.end]) } : {}) })) });
  } catch (e) {
    const m = String(e?.message || e);
    if (/4006|neurons|daily free allocation|quota|limit/i.test(m)) return json({ ok: false, code: 'ai-quota', error: 'Today’s free transcription allowance is used up. It resets at midnight UTC.' }, 429);
    return json({ ok: false, error: 'The transcription service didn’t answer properly. Try again in a minute.' }, 502);
  }
}

export async function handle(request, env = {}, ctx = null) {
  const url = new URL(request.url);
  // Site name and credit line, editable in Cloudflare → Settings → Variables (SITE_NAME, CREDIT).
  if (url.pathname === '/api/config') {
    // TIME_BADGES: 'all' (default) puts the video-length badge on every thumbnail; 'search' keeps it only in channel search (and Outliers).
    return json({ ok: true, name: env.SITE_NAME || 'YT Tools', credit: env.CREDIT ?? 'Made with love by catto', timeBadges: env.TIME_BADGES === 'search' ? 'search' : 'all' });
  }
  if (url.pathname === '/api/transcribe') return transcribe(request, env);
  const route = ROUTES[url.pathname];
  if (!route) return null; // not an API call: static files are served elsewhere
  if (COSTLY.has(url.pathname)) { const limited = await useAllowance(request, env, 'lookups', 1); if (limited) return limited; }
  const raw = url.searchParams.get('url');
  try {
    if (url.pathname === '/api/suggest') {
      const o = Object.fromEntries(url.searchParams);
      return json(await cachedKey(`/api/suggest/${o.gl}/${o.hl}/${(o.q || '').toLowerCase()}`, () => suggestKeywords(o.q, o), 6 * 3600));
    }
    if (url.pathname === '/api/kwpop') {
      const o = Object.fromEntries(url.searchParams);
      return json(await cachedKey(`/api/kwpop/${o.gl}/${o.hl}/${(o.q || '').toLowerCase()}`, () => keywordPopularity(o.q, o), 6 * 3600));
    }
    if (url.pathname === '/api/chansearch') {
      const p = parseInput(raw), q = (url.searchParams.get('q') || '').trim().toLowerCase();
      return json(await cachedKey(`/api/chansearch/${String(p.url || p.id || raw).toLowerCase()}/${q}`, () => searchChannel(raw, q, env.YT_API_KEY), 6 * 3600));
    }
    if (url.pathname === '/api/uploads') {
      const p = parseInput(raw); // friendly error for bad links first
      return json(await cachedKey(`/api/uploads/${p.kind}/${String(p.url || p.id || raw).toLowerCase()}`, () => channelUploads(raw, env.YT_API_KEY), 3600));
    }
    if (url.pathname === '/api/img') return imageRelay(url.searchParams.get('u'), url.searchParams.get('dl'));
    if (url.pathname === '/api/search') {
      const o = Object.fromEntries(url.searchParams);
      return json(await cachedKey(`/api/search/${o.region}/${o.type}/${(o.q || '').toLowerCase()}`, () => searchYouTube(o.q, o, env.YT_API_KEY), 6 * 3600));
    }
    if (url.pathname === '/api/history') return json(await channelHistory(raw, env));
    if (url.pathname === '/api/rank') {
      const o = Object.fromEntries(url.searchParams);
      return json(await cachedKey(`/api/rank/${o.region}/${(o.q || '').toLowerCase()}/${o.target}`, () => rankTracker(o.q, o.target, o, env.YT_API_KEY), 3 * 3600));
    }
    if (url.pathname === '/api/topchannels') {
      const o = Object.fromEntries(url.searchParams);
      return json(await cachedKey(`/api/topchannels/${o.region}/${(o.q || '').toLowerCase()}`, () => topChannels(o.q, o, env.YT_API_KEY), 6 * 3600));
    }
    if (url.pathname === '/api/competition') {
      const o = Object.fromEntries(url.searchParams);
      return json(await cachedKey(`/api/competition/${o.region}/${(o.q || '').toLowerCase()}`, () => keywordCompetition(o.q, o, env.YT_API_KEY), 6 * 3600));
    }
    if (url.pathname === '/api/likes') {
      const p = parseInput(raw);
      return json(await cachedKey('/api/likes/' + (p.id || p.url), () => videoCounts(raw, env.YT_API_KEY), 30));
    }
    if (url.pathname === '/api/counts') {
      // Shared 60-second cache: many viewers of one overlay cost one API call a minute.
      const p = parseInput(raw);
      return json(await cachedKey('/api/counts/' + (p.id || p.url.toLowerCase()), () => channelCounts(raw, env.YT_API_KEY), 60));
    }
    if (url.pathname === '/api/outliers') {
      const o = Object.fromEntries(url.searchParams);
      return json(await cachedKey('/api/outliers?' + new URLSearchParams(Object.entries(o).sort()).toString().toLowerCase(), () => findOutliers(o, env.YT_API_KEY)));
    }
    const run = url.pathname === '/api/video' ? async () => liveVph(await route(raw, env.YT_API_KEY)) : () => route(raw, env.YT_API_KEY);
    const result = await cached(url.pathname, raw, run);
    // Every channel someone checks gets a daily growth snapshot (in the background, so the page isn't slowed).
    if (url.pathname === '/api/channel' && env.HISTORY && result?.channel?.id) {
      const job = recordSnapshot(env.HISTORY, { id: result.channel.id, subscribers: result.stats.hidden ? null : result.stats.subscribers, views: result.stats.views, videos: result.stats.videos }).catch(() => {});
      ctx?.waitUntil ? ctx.waitUntil(job) : await job;
    }
    return json(result);
  } catch (e) {
    const known = e instanceof CheckError;
    return json({ ok: false, error: known ? e.message : 'Unexpected error: ' + e.message, code: known ? e.code || undefined : undefined }, known ? e.status : 500);
  }
}
