// ---------------------------------------------------------------------------
// art.js — the "AI" image generator.
//
// There is no real AI model here (on purpose: no API keys, no cost, works
// offline during the live demo). We hash the prompt into a seed, feed it to a
// small deterministic PRNG, and pick a scene + palette based on keywords.
// Same prompt + same seed  =>  same picture, so images can be re-rendered from
// the database row instead of being stored as files.
// ---------------------------------------------------------------------------

// FNV-1a string hash -> 32-bit unsigned int
function hash32(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

// mulberry32: tiny, fast, deterministic PRNG
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const THEMES = {
  space:  { words: ['space', 'galaxy', 'star', 'planet', 'cosmic', 'night', 'moon', 'astronaut', 'nebula'],
            sky: ['#05010f', '#1b0b3a', '#3a1466'], accents: ['#ff6ad5', '#8c6bff', '#5ee7ff', '#ffd36e'] },
  ocean:  { words: ['ocean', 'sea', 'beach', 'wave', 'water', 'island', 'surf', 'underwater', 'fish'],
            sky: ['#ffd9a8', '#7fd3e8', '#1f7fb6'], accents: ['#0b4f7c', '#11799e', '#2bb3c9', '#bff0f5'] },
  forest: { words: ['forest', 'tree', 'mountain', 'nature', 'hike', 'jungle', 'camp', 'lake', 'valley'],
            sky: ['#f6e7c1', '#bfe3c8', '#7cb7a6'], accents: ['#1e3d2f', '#2f5d44', '#4c8b5c', '#9fc97a'] },
  city:   { words: ['city', 'cyberpunk', 'neon', 'tokyo', 'street', 'skyline', 'future', 'robot', 'tech'],
            sky: ['#0a0322', '#2a0845', '#6441a5'], accents: ['#ff2e88', '#00f0ff', '#f9f871', '#7b2ff7'] },
  sunset: { words: ['sunset', 'desert', 'fire', 'dragon', 'sun', 'autumn', 'warm', 'gold', 'lava'],
            sky: ['#2b1055', '#d53369', '#ffb347'], accents: ['#3d0c45', '#7a1f5c', '#c33764', '#ffcc70'] },
};

function pickTheme(prompt, r) {
  const p = prompt.toLowerCase();
  for (const [name, t] of Object.entries(THEMES)) {
    if (t.words.some((w) => p.includes(w))) return [name, t];
  }
  const names = Object.keys(THEMES);
  const name = names[Math.floor(r() * names.length)];
  return [name, THEMES[name]];
}

// A jagged ridge line across the canvas, used for mountains / skylines / waves
function ridge(r, baseY, amp, steps, W, H) {
  let d = `M0 ${H} L0 ${baseY}`;
  for (let i = 1; i <= steps; i++) {
    const x = (W / steps) * i;
    const y = baseY - r() * amp + amp / 2;
    d += ` L${x.toFixed(1)} ${y.toFixed(1)}`;
  }
  return d + ` L${W} ${H} Z`;
}

function skyline(r, baseY, W, H) {
  let d = `M0 ${H}`;
  let x = 0;
  while (x < W) {
    const w = 18 + r() * 40;
    const h = 40 + r() * 170;
    d += ` L${x.toFixed(1)} ${baseY - h} L${(x + w).toFixed(1)} ${baseY - h}`;
    x += w;
  }
  return d + ` L${W} ${H} Z`;
}

function wave(r, baseY, amp, W, H) {
  let d = `M0 ${H} L0 ${baseY}`;
  const n = 6;
  for (let i = 0; i < n; i++) {
    const x1 = (W / n) * (i + 0.5), x2 = (W / n) * (i + 1);
    d += ` Q${x1.toFixed(1)} ${(baseY - amp * (0.5 + r())).toFixed(1)} ${x2.toFixed(1)} ${baseY.toFixed(1)}`;
  }
  return d + ` L${W} ${H} Z`;
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function renderSVG(prompt, seed, { watermark = true } = {}) {
  const W = 512, H = 512;
  const r = rng(hash32(prompt) ^ seed);
  const [theme, t] = pickTheme(prompt, r);
  const a = t.accents;
  const parts = [];

  parts.push(`<defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${t.sky[0]}"/><stop offset=".55" stop-color="${t.sky[1]}"/><stop offset="1" stop-color="${t.sky[2]}"/>
    </linearGradient>
    <radialGradient id="glow"><stop offset="0" stop-color="#fff" stop-opacity=".95"/><stop offset=".35" stop-color="${a[3]}" stop-opacity=".8"/><stop offset="1" stop-color="${a[3]}" stop-opacity="0"/></radialGradient>
    <filter id="blur"><feGaussianBlur stdDeviation="18"/></filter>
  </defs>`);
  parts.push(`<rect width="${W}" height="${H}" fill="url(#sky)"/>`);

  // soft colour blobs for depth
  for (let i = 0; i < 4; i++) {
    parts.push(`<circle cx="${(r() * W).toFixed(0)}" cy="${(r() * H * 0.6).toFixed(0)}" r="${(60 + r() * 120).toFixed(0)}" fill="${a[i % a.length]}" opacity=".25" filter="url(#blur)"/>`);
  }

  if (theme === 'space' || theme === 'city') {
    for (let i = 0; i < 120; i++) {
      parts.push(`<circle cx="${(r() * W).toFixed(1)}" cy="${(r() * H * 0.75).toFixed(1)}" r="${(r() * 1.6 + 0.2).toFixed(2)}" fill="#fff" opacity="${(0.3 + r() * 0.7).toFixed(2)}"/>`);
    }
  }

  // sun / moon / planet
  const cx = 120 + r() * 270, cy = 110 + r() * 120, cr = 40 + r() * 50;
  parts.push(`<circle cx="${cx}" cy="${cy}" r="${cr * 2.4}" fill="url(#glow)" opacity=".7"/>`);
  parts.push(`<circle cx="${cx}" cy="${cy}" r="${cr}" fill="${a[3]}"/>`);
  if (theme === 'space') {
    parts.push(`<ellipse cx="${cx}" cy="${cy}" rx="${cr * 1.8}" ry="${cr * 0.35}" fill="none" stroke="${a[1]}" stroke-width="6" opacity=".8" transform="rotate(-18 ${cx} ${cy})"/>`);
  }

  // foreground layers
  if (theme === 'city') {
    parts.push(`<path d="${skyline(r, 400, W, H)}" fill="${a[3]}" opacity=".35"/>`);
    parts.push(`<path d="${skyline(r, 460, W, H)}" fill="#07021a"/>`);
    for (let i = 0; i < 70; i++) {
      parts.push(`<rect x="${(r() * W).toFixed(0)}" y="${(300 + r() * 190).toFixed(0)}" width="3" height="5" fill="${a[Math.floor(r() * 3)]}" opacity=".9"/>`);
    }
  } else if (theme === 'ocean') {
    for (let i = 0; i < 4; i++) parts.push(`<path d="${wave(r, 330 + i * 45, 30, W, H)}" fill="${a[i]}" opacity="${0.75 + i * 0.08}"/>`);
  } else {
    for (let i = 0; i < 4; i++) parts.push(`<path d="${ridge(r, 300 + i * 55, 120 - i * 20, 9 + i * 3, W, H)}" fill="${a[i]}" opacity="${0.7 + i * 0.1}"/>`);
    if (theme === 'forest') {
      for (let i = 0; i < 26; i++) {
        const x = r() * W, y = 430 + r() * 80, h = 30 + r() * 50;
        parts.push(`<path d="M${x.toFixed(0)} ${(y - h).toFixed(0)} L${(x - h / 3).toFixed(0)} ${y.toFixed(0)} L${(x + h / 3).toFixed(0)} ${y.toFixed(0)} Z" fill="#12261c"/>`);
      }
    }
  }

  if (watermark) {
    parts.push(`<rect x="12" y="${H - 38}" width="168" height="26" rx="13" fill="#000" opacity=".45"/>`);
    parts.push(`<text x="96" y="${H - 20}" text-anchor="middle" font-family="system-ui,sans-serif" font-size="12" font-weight="700" fill="#fff">✨ GlimmerGen · FREE</text>`);
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(prompt)}">${parts.join('')}</svg>`;
}

module.exports = { renderSVG, hash32 };
