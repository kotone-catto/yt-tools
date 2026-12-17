// Cloudflare Workers entry point. Static files in /public are served by Workers Assets.
import { handle } from './handler.js';
import { snapshotAll } from './history.js';
export default {
  async fetch(request, env, ctx) {
    return (await handle(request, env, ctx)) || env.ASSETS.fetch(request);
  },
  // Once a day: record growth snapshots for every tracked channel.
  async scheduled(event, env, ctx) {
    ctx.waitUntil(snapshotAll(env));
  },
};
