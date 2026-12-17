// Core logic: turn a pasted YouTube link into a monetization verdict.
// Works in Cloudflare Workers and Node 18+ (both have global fetch).

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const HEADERS = {
  'User-Agent': UA,
  'Accept-Language': 'en-US,en;q=0.9',
  Accept: 'text/html,application/xhtml+xml',
  // Skips the EU cookie-consent interstitial so we get the real page.
  Cookie: 'SOCS=CAI; CONSENT=YES+cb',
};

const VIDEO_ID = /^[\w-]{11}$/;
const CHANNEL_ID = /^UC[\w-]{22}$/;

export class CheckError extends Error {
  constructor(message, status = 400, code = null) {
    super(message);
    this.status = status;
    this.code = code; // e.g. 'quota' when the daily YouTube allowance is used up
  }
}

// ---- Input parsing ---------------------------------------------------------

export function parseInput(raw) {
  const s = String(raw || '').trim();
  if (!s) throw new CheckError('Paste a YouTube link first.');
  if (CHANNEL_ID.test(s)) return { kind: 'channel', url: `https://www.youtube.com/channel/${s}` };
  if (/^@[\w.\-·]{3,}$/u.test(s)) return { kind: 'channel', url: `https://www.youtube.com/${encodeURI(s)}` };
  if (VIDEO_ID.test(s) && !/^@/.test(s)) return { kind: 'video', id: s };

  let u;
  try {
    u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
  } catch {
    throw new CheckError("That doesn't look like a YouTube link. Try copying it again from YouTube.");
  }
  const host = u.hostname.toLowerCase().replace(/^(www|m|music)\./, '');
  const parts = u.pathname.split('/').filter(Boolean);

  if (host === 'youtu.be') {
    if (parts[0] && VIDEO_ID.test(parts[0])) return { kind: 'video', id: parts[0] };
    throw new CheckError('That youtu.be link looks incomplete. Try copying it again.');
  }
  if (host !== 'youtube.com' && host !== 'youtube-nocookie.com') {
    throw new CheckError('That isn’t a YouTube link. Paste a link from youtube.com or youtu.be.');
  }

  const v = u.searchParams.get('v');
  if (parts[0] === 'watch' && v && VIDEO_ID.test(v)) return { kind: 'video', id: v };
  if (['shorts', 'live', 'embed', 'v', 'e'].includes(parts[0]) && parts[1] && VIDEO_ID.test(parts[1])) {
    return { kind: 'video', id: parts[1] };
  }
  if (parts[0] === 'channel' && parts[1] && CHANNEL_ID.test(parts[1])) {
    return { kind: 'channel', url: `https://www.youtube.com/channel/${parts[1]}` };
  }
  if (parts[0] && parts[0].startsWith('@')) {
    return { kind: 'channel', url: `https://www.youtube.com/${parts[0]}` };
  }
  if ((parts[0] === 'c' || parts[0] === 'user') && parts[1]) {
    return { kind: 'channel', url: `https://www.youtube.com/${parts[0]}/${parts[1]}` };
  }
  // Legacy vanity URL: youtube.com/SomeName
  if (parts.length === 1 && /^[\w-]+$/.test(parts[0]) && !['feed', 'results', 'playlist', 'watch'].includes(parts[0])) {
    return { kind: 'channel', url: `https://www.youtube.com/${parts[0]}` };
  }
  throw new CheckError('Paste a link to a video, a Short or a channel, for example youtube.com/@name.');
}

// ---- Fetching ---------------------------------------------------------------

const RATE_LIMITED =
  'YouTube is busy right now. Wait a few minutes and try again.';

async function fetchWithRetry(url, fetchFn, headers) {
  let res;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      res = await fetchFn(url, { headers, redirect: 'follow' });
    } catch (e) {
      throw new CheckError('Couldn’t reach YouTube. Check your internet connection and try again.', 502);
    }
    if (res.status !== 429 && !/google\.com\/sorry/.test(res.url || '')) return res;
    if (attempt === 0) await new Promise((r) => setTimeout(r, 1500));
  }
  throw new CheckError(RATE_LIMITED, 429);
}

async function getPage(url, fetchFn) {
  const res = await fetchWithRetry(url, fetchFn, HEADERS);
  if (res.status === 404) throw new CheckError('YouTube can’t find that page. Check the link and try again.', 404);
  if (!res.ok) throw new CheckError('YouTube didn’t answer properly. Try again in a minute.', 502);
  const html = await res.text();
  if (/consent\.youtube\.com/.test(res.url || '')) {
    throw new CheckError('YouTube didn’t show the channel page this time. Try again.', 502);
  }
  if (/Sign in to confirm you(?:’|')re not a bot/.test(html) || /"status":"LOGIN_REQUIRED".{0,200}bot/.test(html)) {
    throw new CheckError('YouTube is busy right now. Wait a few minutes and try again.', 503);
  }
  return html;
}

// ---- Extraction -------------------------------------------------------------

const decode = (s) =>
  s
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\\u0026/g, '&');

const meta = (html, prop) => {
  const m =
    html.match(new RegExp(`<meta\\s+(?:property|name|itemprop)="${prop}"\\s+content="([^"]*)"`, 'i')) ||
    html.match(new RegExp(`<meta\\s+content="([^"]*)"\\s+(?:property|name|itemprop)="${prop}"`, 'i'));
  return m ? decode(m[1]) : null;
};

// The flag YouTube itself embeds in its page data. Returns 'true' | 'false' | null.
export function monetizationFlag(html) {
  const values = new Set();
  for (const m of html.matchAll(/"key"\s*:\s*"is_monetization_enabled"\s*,\s*"value"\s*:\s*"(true|false)"/g)) {
    values.add(m[1]);
  }
  if (values.size === 0) return null;
  if (values.size > 1) return 'conflict';
  return [...values][0];
}

function channelInfo(html, fallbackUrl) {
  const id =
    html.match(/"externalId"\s*:\s*"(UC[\w-]{22})"/)?.[1] ||
    html.match(/<link rel="canonical" href="https:\/\/www\.youtube\.com\/channel\/(UC[\w-]{22})"/)?.[1] ||
    html.match(/<meta itemprop="identifier" content="(UC[\w-]{22})"/)?.[1] ||
    null;
  // The header's own count comes first; subscriberCountText also appears for featured channels.
  const subs =
    html.match(/"accessibilityLabel"\s*:\s*"([\d.,]+\s*(?:thousand|million|billion)?\s*subscribers?)/i)?.[1] ||
    html.match(/"subscriberCountText"\s*:\s*\{[^{}]*?"simpleText"\s*:\s*"([^"]+)"/)?.[1] ||
    html.match(/"content"\s*:\s*"([\d.,]+\s?[KMB]?\s+subscribers?)"/i)?.[1] ||
    null;
  const handle = html.match(/"canonicalBaseUrl"\s*:\s*"\/(@[^"]+)"/)?.[1] || html.match(/"vanityChannelUrl"\s*:\s*"https?:\/\/www\.youtube\.com\/(@[^"]+)"/)?.[1] || null;
  const joinButton =
    /"sponsorButton"\s*:/.test(html) ||
    /"buttonViewModel"\s*:\s*\{[^{}]*"title"\s*:\s*"Join"/.test(html) ||
    /"targetId"\s*:\s*"sponsorships-button"/.test(html) ||
    /FLOW_TYPE_SPONSORSHIPS_PURCHASE/.test(html);
  // A "Store" tab (YouTube Shopping) is only available to Partner Program channels.
  // Its tab link carries params that decode to "store"; checking both avoids matching other text.
  const store =
    /"params"\s*:\s*"EgVzdG9yZ[^"]*"[^{}]*\}\}\s*,\s*"title"\s*:\s*"Store"/.test(html) ||
    /"tabRenderer"\s*:\s*\{[^{}]*"title"\s*:\s*"Store"/.test(html);
  return {
    id,
    store,
    name: meta(html, 'og:title'),
    avatar: meta(html, 'og:image'),
    subscribers: subs ? decode(subs) : null,
    handle: handle ? decode(handle) : null,
    url: id ? `https://www.youtube.com/channel/${id}` : fallbackUrl,
    joinButton,
  };
}

// ---- Public-page proof -------------------------------------------------------

// Reads the channel page for monetization proof the API does not expose.
export async function scrapeChannel(url, fetchFn = fetch) {
  const sep = url.includes('?') ? '&' : '?';
  const html = await getPage(`${url}${sep}hl=en&gl=US`, fetchFn);
  const info = channelInfo(html, url);
  const flag = monetizationFlag(html);
  return { ...info, flag: flag === 'conflict' ? null : flag };
}

// Ads scheduled on one video, read from its watch page. Ads alone are not proof of
// monetization (YouTube can run ads on channels it doesn't pay), but mid-roll breaks
// are normally only placed on monetized videos.
export async function scrapeVideoAds(id, fetchFn = fetch) {
  const html = await getPage(`https://www.youtube.com/watch?v=${id}&hl=en&gl=US`, fetchFn);
  if (!/"videoDetails"\s*:/.test(html)) throw new CheckError('YouTube didn’t show the video page this time.', 502);
  const kinds = [...html.matchAll(/"kind"\s*:\s*"AD_PLACEMENT_KIND_(START|MILLISECONDS|END)"/g)].map((m) => m[1]);
  const offsets = [...html.matchAll(/"offsetStartMilliseconds"\s*:\s*"(\d+)"/g)].map((m) => Number(m[1])).filter((n) => n > 0);
  const placements = /"adPlacements"\s*:\s*\[\s*\{/.test(html);
  const playerAds = /"playerAds"\s*:\s*\[\s*\{/.test(html);
  const slots = /"adSlots"\s*:\s*\[\s*\{/.test(html);
  const midrolls = new Set(offsets).size || kinds.filter((k) => k === 'MILLISECONDS').length;
  return {
    id,
    ads: placements || playerAds || slots,
    preroll: kinds.includes('START') || (placements && !kinds.length),
    midrolls,
    postroll: kinds.includes('END'),
    midrollTimes: [...new Set(offsets)].sort((a, b) => a - b).slice(0, 20).map((ms) => Math.round(ms / 1000)),
  };
}
