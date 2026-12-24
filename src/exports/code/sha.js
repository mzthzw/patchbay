// SHA-256 as Node's createHash gives it, for places that have no crypto of their own.
function createHash(kind) {
  if (kind !== "sha256") throw new Error(`there is no ${kind} here`);
  let all = [];
  const bytes = (s) => { const out = []; for (const ch of String(s)) { const c = ch.codePointAt(0); if (c < 128) out.push(c); else if (c < 2048) out.push(192 | (c >> 6), 128 | (c & 63)); else if (c < 65536) { if (c >= 0xd800 && c < 0xe000) out.push(239, 191, 189); else out.push(224 | (c >> 12), 128 | ((c >> 6) & 63), 128 | (c & 63)); } else out.push(240 | (c >> 18), 128 | ((c >> 12) & 63), 128 | ((c >> 6) & 63), 128 | (c & 63)); } return out; };
  const it = { update(s) { all = all.concat(bytes(s)); return it; }, digest() {
    const k = [], h = [], part = (x) => ((x - Math.floor(x)) * 4294967296) | 0, turn = (x, n) => (x >>> n) | (x << (32 - n));
    for (let n = 2; k.length < 64; n++) { let prime = true; for (let d = 2; d * d <= n; d++) if (n % d === 0) { prime = false; break; } if (prime) { if (h.length < 8) h.push(part(n ** 0.5)); k.push(part(n ** (1 / 3))); } }
    const m = [...all, 128], bits = all.length * 8;
    while (m.length % 64 !== 56) m.push(0);
    for (let i = 7; i >= 0; i--) m.push(Math.floor(bits / 2 ** (i * 8)) & 255);
    for (let at = 0; at < m.length; at += 64) {
      const w = []; for (let i = 0; i < 16; i++) w.push((m[at + i * 4] << 24) | (m[at + i * 4 + 1] << 16) | (m[at + i * 4 + 2] << 8) | m[at + i * 4 + 3]);
      for (let i = 16; i < 64; i++) { const a = w[i - 15], b = w[i - 2]; w.push((w[i - 16] + (turn(a, 7) ^ turn(a, 18) ^ (a >>> 3)) + w[i - 7] + (turn(b, 17) ^ turn(b, 19) ^ (b >>> 10))) | 0); }
      let [a, b, c, d, e, f, g, x] = h;
      for (let i = 0; i < 64; i++) { const one = (x + (turn(e, 6) ^ turn(e, 11) ^ turn(e, 25)) + ((e & f) ^ (~e & g)) + k[i] + w[i]) | 0, two = ((turn(a, 2) ^ turn(a, 13) ^ turn(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0; x = g; g = f; f = e; e = (d + one) | 0; d = c; c = b; b = a; a = (one + two) | 0; }
      [a, b, c, d, e, f, g, x].forEach((v, i) => { h[i] = (h[i] + v) | 0; });
    }
    return h.map((v) => (v >>> 0).toString(16).padStart(8, "0")).join("");
  } };
  return it;
}
