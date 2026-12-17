// Cloudflare Workers entry point. Static files in /public are served by Workers Assets.
import { handle } from './handler.js';
export default {
  async fetch(request, env) {
    return (await handle(request, env)) || env.ASSETS.fetch(request);
  },
};
