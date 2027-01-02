# YT Tools

A website for creators:

- **Monetization**: paste any video or channel link and get Monetized / Not monetized / Unknown with the proof, plus exact public stats and an earnings estimate.
- **Compare**: up to four channels side by side (size, typical views, upload pace, estimated earnings).
- **Video**: exact views, likes and comments, and how the video compares with the channel's typical video.
- **Outliers**: videos far above their channel's average views, from trending, a topic, or a video you paste.
- **Thumbnail lab**: up to three thumbnails (A/B/C) previewed in YouTube's home, search, phone and Up next layouts, in dark and light mode. Images never leave your browser.

No history is kept. API results are cached for up to an hour.

## How the monetization verdict works

From strongest proof down:

1. YouTube's own `is_monetization_enabled` flag, if a channel page still includes it.
2. A memberships "Join" button: only Partner Program channels can offer memberships → **Monetized**.
3. Under 500 subscribers (can't join the Partner Program) or under 1,000 (can't earn ad revenue) → **Not monetized**.
4. Otherwise → **Unknown**. It never guesses.

## Setup

It runs on Cloudflare Workers' free plan and needs a free YouTube Data API v3 key.

1. Get a key: Google Cloud Console → enable **YouTube Data API v3** → Credentials → API key (restrict it to that API).
2. Add it to the Worker as a secret named `YT_API_KEY` (Cloudflare dashboard → Workers & Pages → yt-monetization-checker → Settings → Variables and Secrets → Add → Secret).
3. Deploy:

```bash
npm install
```

```bash
npx wrangler deploy
```

### Optional settings

Add these as plain-text variables in the same place (Settings → Variables and Secrets → Add → Text). They are kept when you deploy.

| Variable | What it does |
|---|---|
| `SITE_NAME` | The name at the top of the panel (default “YT Tools”). |
| `CREDIT` | The credit line (default “Made with love by catto”). Set it to empty to hide it. |
| `TIME_BADGES` | `search` shows the video-length badge only in channel search and Outliers. Leave it unset for a badge on every thumbnail. |
| `VISITOR_LIMITS` | `on` turns on fair-use limits per visitor per day, so one person can't use up the shared free allowances. Off unless set. Counts are kept in the edge cache under a daily-changing hash of the visitor's IP (no IPs stored), and reset at midnight UTC. |
| `LIMIT_LOOKUPS` | With limits on: YouTube checks (channel, video, outliers, searches, keyword checks) per visitor per day. Default 150. |
| `LIMIT_TRANSCRIBE_MINUTES` | With limits on: minutes of transcription per visitor per day. Default 20. |

The free API quota is 10,000 units a day: a channel check uses about 4, a video about 5, an outlier topic search about 102.

## Run locally

```bash
YT_API_KEY=your-key npm start
```

## Tests

```bash
npm test
```

## Third-party

The Mix maker encodes MP3s in the browser with [LAME](https://lame.sourceforge.net/) via lamejs (`public/vendor/lame.min.js`, LGPL-3.0, unmodified).
