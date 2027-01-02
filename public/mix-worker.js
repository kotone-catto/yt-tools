// Mix maker: turns the mixed audio into MP3 (LAME, lame.sourceforge.net, LGPL) and/or WAV, off the main thread.
let mp3 = null, wav = null, rate = 44100, bits = 24, mp3Parts = [], wavParts = [], wavBytes = 0, pending = [], pendingBytes = 0;
const flushPending = () => { if (pending.length) { wavParts.push(new Blob(pending)); pending = []; pendingBytes = 0; } };
self.onmessage = (e) => {
  const m = e.data;
  if (m.type === 'init') {
    rate = m.rate; bits = m.bits || 24;
    if (m.kbps) { importScripts('/vendor/lame.min.js'); mp3 = new lamejs.Mp3Encoder(2, rate, m.kbps); }
    wav = !!m.wav; return;
  }
  if (m.type === 'pcm') {
    const L = m.L, R = m.R, n = L.length;
    if (mp3) {
      const l16 = new Int16Array(n), r16 = new Int16Array(n);
      for (let i = 0; i < n; i++) { const a = Math.max(-1, Math.min(1, L[i])), b = Math.max(-1, Math.min(1, R[i])); l16[i] = a < 0 ? a * 32768 : a * 32767; r16[i] = b < 0 ? b * 32768 : b * 32767; }
      for (let i = 0; i < n; i += 1152 * 20) { const out = mp3.encodeBuffer(l16.subarray(i, i + 1152 * 20), r16.subarray(i, i + 1152 * 20)); if (out.length) mp3Parts.push(new Uint8Array(out)); }
    }
    if (wav) {
      const bps = bits / 8, buf = new Uint8Array(n * 2 * bps); let o = 0;
      for (let i = 0; i < n; i++) for (const ch of [L, R]) {
        const x = Math.max(-1, Math.min(1, ch[i]));
        if (bits === 16) { const v = x < 0 ? x * 32768 : x * 32767; buf[o++] = v & 255; buf[o++] = (v >> 8) & 255; }
        else { const v = Math.round(x < 0 ? x * 8388608 : x * 8388607); buf[o++] = v & 255; buf[o++] = (v >> 8) & 255; buf[o++] = (v >> 16) & 255; }
      }
      pending.push(buf); pendingBytes += buf.length; wavBytes += buf.length;
      if (pendingBytes > 64e6) flushPending(); // large mixes: keep memory in check
    }
    self.postMessage({ type: 'done', id: m.id });
    return;
  }
  if (m.type === 'end') {
    const res = { type: 'result' };
    if (mp3) { const out = mp3.flush(); if (out.length) mp3Parts.push(new Uint8Array(out)); res.mp3 = new Blob(mp3Parts, { type: 'audio/mpeg' }); }
    if (wav) {
      flushPending();
      const h = new DataView(new ArrayBuffer(44)), bps = bits / 8, str = (o, s) => [...s].forEach((c, i) => h.setUint8(o + i, c.charCodeAt(0)));
      str(0, 'RIFF'); h.setUint32(4, 36 + wavBytes, true); str(8, 'WAVE'); str(12, 'fmt '); h.setUint32(16, 16, true); h.setUint16(20, 1, true); h.setUint16(22, 2, true);
      h.setUint32(24, rate, true); h.setUint32(28, rate * 2 * bps, true); h.setUint16(32, 2 * bps, true); h.setUint16(34, bits, true); str(36, 'data'); h.setUint32(40, wavBytes, true);
      res.wav = new Blob([h.buffer, ...wavParts], { type: 'audio/wav' });
    }
    self.postMessage(res);
  }
};
