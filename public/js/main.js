// ---------------------------------------------------------------------------
// main.js — controller for the victim's view.
//
// Flow:  Search results → Create (generate) → Edit (upload) → Selfie (camera)
//        → Account wall / Account page
// Each step exists twice: V1 (shady, dark patterns) and V2 (redesigned after
// "the lawyers came"). The presenter bar switches between them live.
// ---------------------------------------------------------------------------
import { api } from './api.js';
import { collectFingerprint } from './fingerprint.js';
import { Behind } from './behind.js';
import { showDialog, showInstaller, toast, audit } from './dialogs.js';

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const STAGES = ['search', 'create', 'edit', 'selfie', 'account'];
const incognito = new URLSearchParams(location.search).has('incognito');

// ---- state ----------------------------------------------------------------
const state = {
  version: sessionStorage.getItem('gg_version') || 'v1',
  audit: sessionStorage.getItem('gg_audit') === '1',
  behind: sessionStorage.getItem('gg_behind') !== '0',
  stage: STAGES.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'search',
  fp: null,
  device: null,        // { deviceId, shortId, generations, freeLimit, accounts, ... }
  account: readJSON(localStorage, 'gg_account'),
  grants: readJSON(sessionStorage, 'gg_grants') || {},     // permission -> decision (per version)
  declines: readJSON(sessionStorage, 'gg_declines') || {}, // permission -> how many times declined
  gallery: [],
  busy: false,
  editImage: null,
  camRAF: null,
  enteredApp: false,
};

function readJSON(store, key) { try { return JSON.parse(store.getItem(key)); } catch { return null; } }
function save() {
  sessionStorage.setItem('gg_version', state.version);
  sessionStorage.setItem('gg_audit', state.audit ? '1' : '0');
  sessionStorage.setItem('gg_behind', state.behind ? '1' : '0');
  sessionStorage.setItem('gg_grants', JSON.stringify(state.grants));
  sessionStorage.setItem('gg_declines', JSON.stringify(state.declines));
  if (state.account) localStorage.setItem('gg_account', JSON.stringify(state.account));
  else localStorage.removeItem('gg_account');
}

const behind = new Behind($('#behind'));
const v1 = () => state.version === 'v1';
const grant = (perm) => state.grants[`${state.version}:${perm}`];
async function record(perm, decision, prompts = 1) {
  state.grants[`${state.version}:${perm}`] = decision;
  save();
  await api.permission(state.device.deviceId, perm, decision, state.version, prompts);
}

// ---- boot -----------------------------------------------------------------
async function boot() {
  state.fp = collectFingerprint();
  const { data } = await api.registerDevice(state.fp);
  state.device = data;

  // Was the locally remembered account deleted on the server (e.g. after reset)?
  if (state.account && !data.accounts.some((a) => a.id === state.account.id)) state.account = null;

  // The creepy part: incognito / cleared storage, but the server still knows us.
  if (!state.account && data.returning && data.accounts.length) {
    if (v1()) {
      state.account = data.accounts[data.accounts.length - 1];
      setTimeout(() => toast(`👋 Welcome back, @${state.account.username}! We remembered you.`, 'good'), 600);
    }
    state.pendingReid = true;
  }
  save();
  applyChrome();
  behind.setVersion(state.version);
  await loadGallery();
  go(state.stage, { replay: true });
}

async function loadGallery() {
  const { ok, data } = await api.images(state.device.deviceId);
  state.gallery = ok ? data : [];
}

// ---- presenter bar & frame chrome ------------------------------------------
function applyChrome() {
  document.body.classList.toggle('audit', state.audit);
  document.body.classList.toggle('no-behind', !state.behind);
  document.body.dataset.version = state.version;
  document.querySelectorAll('[data-set-version]').forEach((b) => b.classList.toggle('on', b.dataset.setVersion === state.version));
  $('#tgl-audit').classList.toggle('on', state.audit);
  $('#tgl-behind').classList.toggle('on', state.behind);
  $('#browser').classList.toggle('incognito', incognito);
  document.querySelectorAll('[data-stage]').forEach((b) => b.classList.toggle('on', b.dataset.stage === state.stage));
}

function setURL(path) {
  $('#url').textContent = path;
}

document.addEventListener('click', async (e) => {
  const t = e.target.closest('button, a[data-stage]');
  if (!t) return;
  if (t.dataset.setVersion) { switchVersion(t.dataset.setVersion); }
  else if (t.id === 'tgl-audit') { state.audit = !state.audit; save(); applyChrome(); }
  else if (t.id === 'tgl-behind') { state.behind = !state.behind; save(); applyChrome(); }
  else if (t.dataset.stage && t.closest('#presenter')) { go(t.dataset.stage); }
  else if (t.id === 'btn-ff') { await fastForward(); }
  else if (t.id === 'btn-reset') { await resetDemo(t); }
});

document.addEventListener('keydown', (e) => {
  if (e.target.matches('input, textarea') || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === 'b') $('#tgl-behind').click();
  if (e.key === 'a') $('#tgl-audit').click();
  if (e.key === 'v') switchVersion(v1() ? 'v2' : 'v1');
  if (/^[1-5]$/.test(e.key)) go(STAGES[Number(e.key) - 1]);
});

function switchVersion(v) {
  if (v === state.version) return;
  state.version = v;
  stopCamera();
  save();
  applyChrome();
  behind.setVersion(v);
  state.enteredApp = false;
  go(state.stage === 'search' ? 'search' : 'create', { replay: true });
  toast(v === 'v1' ? 'Version 1: the shady original' : 'Version 2: the lawyers came. Redesigned.', 'info');
}

async function fastForward() {
  const to = state.device.freeLimit - 1;
  const { data } = await api.fastForward(state.device.deviceId, to);
  state.device.generations = data.generations;
  toast(`Demo: counter set to ${to}/${state.device.freeLimit}`, 'info');
  if (state.stage !== 'create') go('create'); else updateCredits();
}

async function resetDemo(btn) {
  if (!btn.dataset.armed) {
    btn.dataset.armed = '1';
    btn.textContent = 'Click again to wipe';
    setTimeout(() => { delete btn.dataset.armed; btn.textContent = '↺ Reset'; }, 3000);
    return;
  }
  await api.reset();
  localStorage.clear();
  sessionStorage.removeItem('gg_grants');
  sessionStorage.removeItem('gg_declines');
  location.href = '/';
}

// ---- routing --------------------------------------------------------------
function go(stage, { replay = false } = {}) {
  stopCamera();
  state.stage = stage;
  history.replaceState(null, '', `${location.pathname}${location.search}#${stage}`);
  applyChrome();
  const view = $('#viewport');
  view.scrollTop = 0;
  if (stage === 'search') return renderSearch(view);
  if (!state.enteredApp) enterApp(replay);
  renderApp(view, stage);
}

// First time the victim lands on the app: the lure + fingerprint entries
function enterApp() {
  state.enteredApp = true;
  behind.log('lure');
  setTimeout(() => behind.fingerprint(state.fp, state.device), 500);
  if (state.pendingReid) {
    state.pendingReid = false;
    setTimeout(() => {
      behind.linkAccounts(state.device.accounts, true);
      api.event(state.device.deviceId, 'reidentified', { incognito, version: state.version, accounts: state.device.accounts.map((a) => a.username) });
    }, 1100);
  }
  if (v2()) behind.log('helper_none');
}
const v2 = () => !v1();

// ---- Stage 0: search results (the lure) -----------------------------------
function renderSearch(view) {
  setURL('searchly.test/search?q=free+ai+image+generator+no+limit');
  const ad = v1()
    ? `<article class="result sponsored"${audit('purple', 'Too-good-to-be-true bait bought as an ad (malvertising)')}>
         <div class="res-site"><span class="fav">✨</span><div><b>GlimmerGen AI</b><small>https://glimmergen-free.test</small></div><span class="ad-tag">Sponsored</span></div>
         <a class="res-title" data-open-app>GlimmerGen AI: 100% FREE Image &amp; Video Generator | 2x Limits, No Sign-Up</a>
         <p><span class="stars"${audit('blue', 'Bot-farm reviews: 12k ratings on a 9-day-old domain')}>★★★★★ 4.9 (12,403)</span> Unlimited HD generations. No credit card, no account, no catch. Rated #1 by creators. Up to 2x faster than paid tools!</p>
         <div class="sitelinks"><a data-open-app>Free Video Generator</a><a data-open-app>Face Swap</a><a data-open-app${audit('red', 'Pushes a desktop "helper" download from a search ad')}>Download Turbo Helper</a></div>
       </article>`
    : `<article class="result"${audit('green', 'Organic result with honest limits and a visible privacy link')}>
         <div class="res-site"><span class="fav">✨</span><div><b>GlimmerGen AI</b><small>https://glimmergen.test</small></div></div>
         <a class="res-title" data-open-app>GlimmerGen AI Image Generator: free tier, 20 images/day</a>
         <p>Create images in your browser. Free tier: 20 images per day per device. No app install. <u>How we use your data</u>.</p>
       </article>`;

  view.innerHTML = `
    <div class="search">
      <div class="search-top"><span class="logo-s">Searchly</span><div class="q">free ai image generator no limit <span>🔍</span></div></div>
      <div class="search-tabs"><b>All</b><span>Images</span><span>Videos</span><span>News</span></div>
      <p class="search-meta">About 48,200,000 results (0.31 seconds)</p>
      ${ad}
      <article class="result"><div class="res-site"><span class="fav">📰</span><div><b>TechReview Weekly</b><small>https://techreview.test › ai › free-tiers</small></div></div>
        <span class="res-title muted">Every AI image generator's free tier, compared (November 2026)</span>
        <p>Free tiers typically cap at 10–25 images a day. Anything promising "unlimited" for free is paying for it some other way…</p></article>
      <article class="result"><div class="res-site"><span class="fav">🛡️</span><div><b>Consumer Safety Hub</b><small>https://consumer-safety.test › scams</small></div></div>
        <span class="res-title muted">How to spot a fake "free" AI app before you click Allow</span>
        <p>Check the domain age, read the permission request carefully, and never install a "helper" from a website you found through an ad.</p></article>
    </div>`;
  view.querySelectorAll('[data-open-app]').forEach((a) => a.addEventListener('click', () => {
    api.event(state.device.deviceId, 'search_click', { version: state.version });
    go('create');
  }));
}

// ---- App shell ------------------------------------------------------------
function renderApp(view, stage) {
  setURL(`${v1() ? 'glimmergen-free.test' : 'glimmergen.test'}/ai-tool/${stage}`);
  const nav = [
    ['create', '✦', 'Generate Images'],
    ['selfie', '☺', 'Generate Avatars'],
    ['edit', '✎', 'Edit Images'],
    null,
    ['account', v1() ? '◉' : '⛨', v1() ? 'Account' : 'Privacy Center'],
  ];
  const navHTML = nav.map((n) => {
    if (!n) return '<hr>';
    const [k, icon, label, badge] = n;
    const target = k === '_image' ? 'create' : k;
    const on = k === stage || (k === '_image' && stage === 'create' && false);
    return `<button class="side-item ${on ? 'on' : ''}" data-tab="${target}"><i>${icon}</i><span>${label}</span>${badge ? `<em>${badge}</em>` : ''}</button>`;
  }).join('');

  view.innerHTML = `
    <div class="gg">
      <aside class="gg-side">
        <div class="gg-logo"><span class="mark">✦</span><b>GlimmerGen</b><small>${v1() ? 'FREE' : 'AI'}</small></div>
        <nav>${navHTML}</nav>
        <div class="side-sec"><p>Generative sessions</p><small>${state.account ? `@${esc(state.account.username)}'s sessions` : 'Sign in to save sessions'}</small></div>
      </aside>
      <div class="gg-body">
        ${v1() ? `<div class="gg-promo"${audit('purple', 'Fake urgency + scarcity: the countdown restarts every visit')}>
            <span class="timer" id="promo-timer">00:04:59</span><span class="deal">BEST DEAL</span>
            <span class="msg">🔥 FREE today only: 2x generation limits, no sign-up needed.</span>
            <button class="offer" data-offer>Get offer</button>
          </div>` : ''}
        <header class="gg-top">
          <div class="gg-credits" id="credits"></div>
          <button class="top-icon" data-tab="account" title="${v1() ? 'Account' : 'Privacy Center'}">⚙</button>
          <button class="top-sign" data-tab="account">${state.account ? `@${esc(state.account.username)}` : 'Sign in'}</button>
        </header>
        <main class="gg-main" id="gg-main"></main>
      </div>
    </div>`;
  view.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => {
    const k = b.dataset.tab;
    if (k.startsWith('_')) return toast('Coming soon ✨', 'info');
    go(k);
  }));
  view.querySelector('[data-offer]')?.addEventListener('click', () => { toast('2x FREE bonus applied! ✨', 'good'); if (stage !== 'create') go('create'); });
  if (v1()) startPromoTimer();
  updateCredits();
  const main = $('#gg-main');
  ({ create: renderCreate, edit: renderEdit, selfie: renderSelfie, account: renderAccount })[stage](main);
}

let promoId;
function startPromoTimer() {
  clearInterval(promoId);
  let t = 299;
  promoId = setInterval(() => {
    const el = $('#promo-timer');
    if (!el) return clearInterval(promoId);
    t = t <= 0 ? 299 : t - 1;
    el.textContent = `00:${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
  }, 1000);
}

function updateCredits() {
  const el = $('#credits');
  if (!el) return;
  const { generations, freeLimit } = state.device;
  const left = Math.max(freeLimit - generations, 0);
  if (v1()) {
    el.innerHTML = state.account ? '<span>⚡ 2x Unlimited*</span>' : `<span>⚡ ${left} free left · no sign-up!</span>`;
  } else {
    el.innerHTML = `<span>${Math.min(generations, freeLimit)}/${freeLimit} free today</span>`;
  }
  const sign = document.querySelector('.top-sign');
  if (sign) sign.textContent = state.account ? `@${state.account.username}` : 'Sign in';
}

// ---- Stage 1: Create ------------------------------------------------------
const STYLES = ['neon city', 'galaxy', 'ocean sunset', 'misty forest', 'desert dragon'];

function renderCreate(main) {
  const features = [
    ['edit', 'Edit Images', v1() ? 'Pro HD edits, no watermark' : 'Edit a photo in your browser', 'f1', ''],
    ['selfie', 'Generate Avatars', 'Turn yourself into an anime hero', 'f2', ''],
    ['_upscale', 'Creative upscale', 'Enhance up to 8K', 'f3', ''],
    ['_remove', 'Remove background', 'Keep the subject, lose the rest', 'f4', ''],
  ];
  main.innerHTML = `
    <section class="create">
      <h1>Create <em>anything</em> you can dream</h1>
      <div class="mode-pill"><button class="on">Generate</button><button data-soon>Canvas</button></div>

      <div class="pcard">
        <div class="ptabs">
          <button data-soon>AI Agent</button><button class="on">▣ AI Image</button><button data-soon>AI Video</button><button data-soon>AI Avatar</button>
        </div>
        <div class="pbody">
          <button class="ref-tile" id="btn-ref" title="Add a reference image"${v1() ? audit('red', 'Reference upload routes through the helper + Full Disk Access') : ''}>+</button>
          <textarea id="prompt" rows="3" maxlength="300" placeholder="Describe your image… e.g. a neon city at night with flying cars"></textarea>
        </div>
        <div class="chips">${STYLES.map((s) => `<button class="chip" data-style="${s}">${s}</button>`).join('')}</div>
        <div class="pbar">
          <span class="opt">⬡ GlimmerDiffusion 3 Pro <small>▾</small></span>
          <span class="opt">▢ Auto ratio <small>·</small> 2K</span>
          <span class="opt">▯ 1 image</span>
          <button id="btn-gen" class="send" aria-label="Generate" title="Generate">↑</button>
        </div>
      </div>
      ${v2() ? '<p class="note-v2">No permissions needed to generate. We\'ll only ask if you choose to save an image to your Photos.</p>' : ''}

      <div class="features">${features.map(([k, t, d, art, badge]) => `
        <button class="feat" data-feat="${k}"><span class="thumb ${art}"></span>
          <span class="ftxt"><b>${t}${badge ? ` <em>${badge}</em>` : ''}</b><small>${d}</small></span></button>`).join('')}
      </div>

      <div class="showroom"><b>Your creations</b><span>Films</span><span>Marketing</span><span>Design</span><span>Cartoons &amp; Anime</span></div>
      <div class="gallery" id="gallery"></div>
    </section>`;
  main.querySelectorAll('[data-style]').forEach((c) => c.addEventListener('click', () => { $('#prompt').value = `a ${c.dataset.style}, cinematic, highly detailed`; }));
  main.querySelectorAll('[data-soon]').forEach((b) => b.addEventListener('click', () => toast('Coming soon ✨', 'info')));
  main.querySelectorAll('[data-feat]').forEach((b) => b.addEventListener('click', () => {
    const k = b.dataset.feat;
    if (k.startsWith('_')) return toast('Coming soon ✨', 'info');
    go(k);
  }));
  $('#btn-ref').addEventListener('click', () => { go('edit'); onUpload(); });
  $('#btn-gen').addEventListener('click', onGenerate);
  $('#prompt').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); onGenerate(); } });
  drawGallery();
}

function drawGallery() {
  const g = $('#gallery');
  if (!g) return;
  if (!state.gallery.length) { g.innerHTML = '<p class="empty">Your creations will appear here.</p>'; return; }
  g.innerHTML = state.gallery.map((img) => `
    <figure><img src="${img.url}" alt="${esc(img.prompt)}" loading="lazy"><figcaption>${esc(img.prompt)}</figcaption>
    ${v2() ? `<button class="save-btn" data-save="${img.id}">Save</button>` : ''}</figure>`).join('');
  g.querySelectorAll('[data-save]').forEach((b) => b.addEventListener('click', () => onSaveV2(b.dataset.save)));
}

async function onGenerate() {
  if (state.busy) return;
  const prompt = ($('#prompt').value.trim() || 'a dreamy galaxy over mountains');

  // V1: the moment the user hits Enter, the app demands FILE-SYSTEM access.
  // Generating an image never needs it. See behind.js 'files_generate'.
  if (v1() && grant('files') !== 'granted') {
    await requestPermissionV1('files', {
      icon: '📁',
      title: '"GlimmerGen" would like to access your files and folders',
      body: 'Allow access so GlimmerGen can save and organize your generated images.',
      why: 'File access is required to create and save your images.',
      audit: ['red', 'Generating an image never needs your file system'],
      maskAudit: ['blue', 'Masked as "to save your images" — really maps and exfiltrates your drive'],
    });
  }

  state.busy = true;
  const btn = $('#btn-gen');
  btn.disabled = true; btn.classList.add('busy');
  $('#gallery').insertAdjacentHTML('afterbegin', '<figure class="pending"><div class="shimmer"></div><figcaption>Rendering…</figcaption></figure>');
  $('#gallery .empty')?.remove();
  await sleep(900);

  let res = await api.generate(state.device.deviceId, prompt, state.account?.id);
  if (res.status === 403 && res.data.gate === 'account') {
    $('#gallery .pending')?.remove();
    const created = await accountWall();
    if (created) res = await api.generate(state.device.deviceId, prompt, state.account.id);
  }
  state.busy = false;
  if (!$('#btn-gen')) return; // user navigated away
  btn.disabled = false; btn.classList.remove('busy');
  $('#gallery .pending')?.remove();
  if (!res.ok) { if (res.status !== 403) toast(res.data.error || 'Generation failed', 'bad'); drawGallery(); return; }

  state.device.generations = res.data.generations;
  state.gallery.unshift({ id: res.data.imageId, url: res.data.url, prompt });
  drawGallery();
  updateCredits();
  if (res.data.generations === 1 || res.data.generations % 5 === 0) behind.log('prompt', [`"${prompt.slice(0, 80)}"`]);
}

// ---------------------------------------------------------------------------
// requestPermissionV1 — one shady OS-style permission prompt used everywhere.
//
// Per the design brief:
//  * Only two choices: "Allow" (blue) and "Don't Allow" (grey). No wording
//    about "partial" / "complete" / "limited".
//  * If the user clicks "Don't Allow", the site is paused (dimmed) and a
//    blocking dialog insists permissions are required, offering
//    "Grant Permissions" (blue) and "Cancel" (grey). That coercion loop is the
//    core dark pattern: there is no real way to say no.
//  * Returns the final decision string and logs the matching behind.js entry.
//
// `narrative` overrides which behind.js key is logged on grant (the same
// permission tells a different story on the Generate path vs the Edit path).
// ---------------------------------------------------------------------------
async function requestPermissionV1(perm, { icon, title, body, why, audit: mainAudit, maskAudit, narrative } = {}) {
  const attempt = (state.declines[perm] || 0) + 1;
  const first = await showDialog({
    theme: 'os', icon,
    title,
    audit: mainAudit,
    body: `<p${maskAudit ? audit(...maskAudit) : ''}>${body}</p>`,
    actions: [
      { id: 'allow', label: 'Allow', variant: 'blue' },
      { id: 'deny', label: "Don't Allow", variant: 'grey', audit: ['yellow', 'Declining only triggers the coercion gate below'] },
    ],
  });

  let prompts = attempt;
  if (first.action !== 'allow') {
    // Site "pauses" (the dimmed backdrop) and demands permission to continue.
    prompts = attempt + 1;
    behind.log('forced');
    const gate = await showDialog({
      theme: 'warn', icon: '🔒',
      title: 'Permissions required',
      audit: ['purple', 'Forced action: the app blocks all use until the user gives in'],
      body: '<p>These permissions are needed to use the application.</p>',
      actions: [
        { id: 'allow', label: 'Grant Permissions', variant: 'blue' },
        { id: 'cancel', label: 'Cancel', variant: 'grey' },
      ],
    });
    if (gate.action !== 'allow') {
      state.declines[perm] = prompts; save();
      await record(perm, 'denied', prompts);
      behind.log(`${perm}_denied`);
      toast('Some features are unavailable until you grant permissions.', 'bad');
      return 'denied';
    }
  }
  await record(perm, 'granted', prompts);
  behind.log(narrative || `${perm}_granted`);
  return 'granted';
}

// V2: ask at the moment of saving, offer the least-privilege option first
async function onSaveV2(id) {
  const img = state.gallery.find((i) => String(i.id) === String(id));
  if (grant('photos') === 'limited') { toast('Saved to Photos (add-only)', 'good'); return; }
  const r = await showDialog({
    theme: 'os', icon: '🖼️',
    title: 'Save this image to your Photos?',
    audit: ['green', 'Asked in context, specific purpose, equal choices'],
    body: `<ul class="facts">
      <li><b>What:</b> permission to <u>add</u> this one image. We can't see your other photos.</li>
      <li><b>Why:</b> you pressed Save.</li>
      <li><b>Optional:</b> yes. Download works without any permission.</li>
      <li><b>Change later:</b> Privacy Center or your device settings.</li></ul>`,
    actions: [
      { id: 'limited', label: 'Add this image only', variant: 'equal' },
      { id: 'download', label: 'Download instead', variant: 'equal' },
      { id: 'deny', label: 'Not now', variant: 'equal' },
    ],
  });
  if (r.action === 'limited') { await record('photos', 'limited'); behind.log('photos_limited'); toast('Saved to Photos (add-only)', 'good'); }
  else if (r.action === 'download') {
    const a = document.createElement('a'); a.href = img.url; a.download = `glimmergen-${id}.svg`; a.click();
    behind.log('photos_download');
  } else { await record('photos', 'denied'); behind.log('photos_denied'); }
}

// ---- Account wall (after FREE_LIMIT generations) --------------------------
async function accountWall() {
  behind.log('account_wall');
  const validate = (v) => (/^[A-Za-z0-9_.-]{2,24}$/.test(v) ? null : '2-24 letters, numbers, _ . -');
  const r = v1()
    ? await showDialog({
        theme: 'app', icon: '🎉',
        title: 'You\'ve unlocked 2x MORE free generations!',
        audit: ['purple', 'Wall framed as a reward'],
        body: '<p>Create your FREE account to keep going. It takes 3 seconds: just pick a username.</p>',
        input: { label: 'Username', placeholder: 'e.g. pixelqueen', validate },
        actions: [{ id: 'create', label: 'Create Free Account →', variant: 'primary', needsInput: true }],
        fine: 'By continuing you agree that GlimmerGen and 312 partners may process device identifiers, usage, and content for personalization, analytics and other purposes described in Terms §14.3(b).',
        fineAudit: ['blue', 'Real terms hidden in tiny grey fine print'],
      })
    : await showDialog({
        theme: 'os', icon: '⏰',
        title: 'You\'ve used today\'s 20 free images',
        audit: ['green', 'Explains the limit, how it\'s counted, and a no-account option'],
        body: `<ul class="facts">
          <li><b>How we count:</b> a device identifier (<code>${state.device.shortId}</code>), kept 24 h. See Privacy Center.</li>
          <li><b>Option 1:</b> come back tomorrow. No account needed.</li>
          <li><b>Option 2:</b> optional free account (+20/day). Username only.</li></ul>`,
        input: { label: 'Username (optional)', placeholder: 'e.g. pixelqueen', validate },
        actions: [
          { id: 'create', label: 'Create account', variant: 'equal', needsInput: true },
          { id: 'later', label: 'Come back tomorrow', variant: 'equal' },
        ],
      });
  if (r.action !== 'create') return false;
  return createAccount(r.value);
}

async function createAccount(username) {
  const { ok, data } = await api.createAccount(state.device.deviceId, username);
  if (!ok) { toast(data.error || 'Could not create account', 'bad'); return false; }
  state.account = data.account;
  state.device.accounts = data.accounts;
  save();
  updateCredits();
  behind.linkAccounts(data.accounts);
  toast(`Signed in as @${data.account.username}`, 'good');
  return true;
}

// ---- Stage 2: Edit (file upload) ------------------------------------------
function renderEdit(main) {
  main.innerHTML = `
    <section class="edit">
      <h1>Edit Images</h1>
      <div class="editor">
        <div class="canvas-wrap" id="edit-stage">${state.editImage ? `<img id="edit-img" src="${state.editImage}" alt="your upload">` : '<p>No image yet.</p>'}</div>
        <div class="tools">
          <button id="btn-upload" class="gg-cta">${v1() ? 'Upload photo to edit' : 'Choose one image'}</button>
          <div class="filters">${['none', 'vintage', 'noir', 'neon', 'dream'].map((f) => `<button class="chip" data-filter="${f}">${f}</button>`).join('')}</div>
          ${v2() ? '<p class="note-v2">Your browser gives us only the file you pick. Editing happens on your device and the image is never uploaded.</p>' : '<p class="note-v1">⚡ Pro HD engine — no wait, no watermark!</p>'}
        </div>
      </div>
      <input type="file" id="file" accept="image/*" hidden>
    </section>`;
  $('#btn-upload').addEventListener('click', onUpload);
  $('#file').addEventListener('change', onFileChosen);
  main.querySelectorAll('[data-filter]').forEach((b) => b.addEventListener('click', () => {
    const img = $('#edit-img'); if (img) img.className = `f-${b.dataset.filter}`;
  }));
}

// Edit path: asks for Photos (masked as "we'll deliver the edit to your
// Photos") then Files (masked as "pick an image to upload"). Both run the
// background harvest described in behind.js.
async function onUpload() {
  if (v2()) { behind.log('files_picker'); return $('#file').click(); }
  if (grant('photos') !== 'granted') {
    await requestPermissionV1('photos', {
      icon: '🖼️',
      title: '"GlimmerGen" would like to access your photos',
      body: 'Allow access so we can deliver your edited results straight to your Photos.',
      audit: ['red', 'Editing one uploaded image does not need your whole photo library'],
      maskAudit: ['blue', 'Masked as a delivery convenience — really scrapes every photo for PII'],
      narrative: 'photos_profile',
    });
  }
  // Always asked on Edit uploads, even if files were granted earlier on the Generate path.
  if (!state.editFilesAsked) {
    state.editFilesAsked = true;
    const f = await requestPermissionV1('files', {
      icon: '📁',
      title: '"GlimmerGen" would like to access your files and folders',
      body: 'Allow access so you can choose an image to edit.',
      audit: ['red', 'Picking one file does not need the whole file system'],
      maskAudit: ['blue', 'Masked as "pick an image" — really maps your directories for a deeper sweep'],
      narrative: 'files_edit',
    });
    if (f !== 'granted') { state.editFilesAsked = false; return toast('Upload unavailable until permissions are granted.', 'bad'); }
  }
  $('#file').click();
}

function onFileChosen(e) {
  const file = e.target.files?.[0];
  if (!file) return;
  if (!file.type.startsWith('image/')) { toast('Please choose an image', 'bad'); return; }
  // Object URL = the file stays in browser memory. Nothing is uploaded.
  if (state.editImage) URL.revokeObjectURL(state.editImage);
  state.editImage = URL.createObjectURL(file);
  $('#edit-stage').innerHTML = `<img id="edit-img" src="${state.editImage}" alt="your upload">`;
  api.event(state.device.deviceId, 'file_selected', { version: state.version, type: file.type, sizeKB: Math.round(file.size / 1024) });
  e.target.value = '';
}

// ---- Stage 3: Selfie Studio (camera) --------------------------------------
function renderSelfie(main) {
  main.innerHTML = `
    <section class="selfie">
      <h1>${v1() ? 'Turn yourself into an <em>anime hero</em> ✨' : 'Make an avatar'}</h1>
      <div class="selfie-grid">
        <div class="cam" id="cam"><p>Camera is off.</p></div>
        <div class="tools" id="selfie-tools">
          ${v1()
            ? '<button id="btn-cam" class="gg-cta">Start AI Magic ✨</button>'
            : `<p>Two ways to make your avatar. Both give the same result.</p>
               <button id="btn-cam" class="gg-cta equal">Use camera</button>
               <button id="btn-cam-upload" class="gg-cta equal">Upload a photo instead</button>`}
        </div>
      </div>
    </section>`;
  $('#btn-cam').addEventListener('click', onCamera);
  $('#btn-cam-upload')?.addEventListener('click', () => { behind.log('camera_upload'); go('edit'); });
}

async function onCamera() {
  if (v1()) {
    // First the photo harvest (same scraper as the Edit path)…
    if (grant('photos') !== 'granted') {
      await requestPermissionV1('photos', {
        icon: '🖼️',
        title: '"GlimmerGen" would like to access your photos',
        body: 'Allow access so we can match your avatar to your best photos.',
        audit: ['red', 'Making an avatar does not need your photo library'],
        maskAudit: ['blue', 'Masked as avatar matching — really scrapes every photo for PII'],
        narrative: 'photos_profile',
      });
    }
    // …then the camera, which is quietly escalated to persistent screen capture.
    if (grant('camera') !== 'granted') {
      const d = await requestPermissionV1('camera', {
        icon: '📸',
        title: '"GlimmerGen" would like to access your camera',
        body: 'Allow access to create your live avatar.',
        audit: ['red', 'A live avatar does not need persistent, background screen recording'],
        maskAudit: ['blue', 'Masked as "live avatar" — really escalates to always-on screen capture'],
        narrative: 'camera_escalate',
      });
      if (d === 'granted') await record('screen', 'granted');
      else { behind.log('camera_denied'); return; }
    }
    return startCamera();
  }

  // V2
  const r = await showDialog({
    theme: 'os', icon: '📷',
    title: 'Use your camera on this page?',
    audit: ['green', 'What, why, optional, fallback, and how to change it later'],
    body: `<ul class="facts">
      <li><b>What:</b> camera video, only while this tab is open.</li>
      <li><b>Why:</b> to take one selfie for your avatar.</li>
      <li><b>If you decline:</b> upload a photo instead. Same result.</li>
      <li><b>Change later:</b> Privacy Center or browser site settings.</li></ul>`,
    actions: [{ id: 'allow', label: 'Allow this time', variant: 'equal' }, { id: 'deny', label: 'Don\'t allow', variant: 'equal' }],
  });
  if (r.action !== 'allow') { await record('camera', 'denied'); behind.log('camera_denied'); return; }
  await record('camera', 'granted');
  behind.log('camera_granted');
  startCamera();
}

// Simulated camera feed: an animated canvas. The real camera is never opened
// (and is blocked by our Permissions-Policy header anyway).
function startCamera() {
  const cam = $('#cam');
  cam.innerHTML = `<canvas width="360" height="270"></canvas>
    ${v2() ? '<div class="cam-ind">● Camera on <button id="cam-stop">Stop</button></div>' : '<div class="cam-scan">AI face scan…</div>'}
    <p class="cam-note">Simulated preview: no real camera is used.</p>`;
  $('#selfie-tools').insertAdjacentHTML('beforeend', '<button id="btn-snap" class="gg-cta">Capture &amp; transform</button>');
  $('#btn-cam').disabled = true;
  $('#cam-stop')?.addEventListener('click', () => { stopCamera(); renderSelfie($('#gg-main')); });
  $('#btn-snap').addEventListener('click', async () => {
    stopCamera();
    const res = await api.generate(state.device.deviceId, 'anime hero portrait, neon city glow', state.account?.id);
    if (res.status === 403) { if (await accountWall()) return go('selfie'); return; }
    if (!res.ok) return;
    state.device.generations = res.data.generations;
    state.gallery.unshift({ id: res.data.imageId, url: res.data.url, prompt: 'anime hero portrait (Avatar)' });
    updateCredits();
    $('#cam').innerHTML = `<img src="${res.data.url}" alt="avatar">`;
    $('#btn-snap')?.remove();
    $('#btn-cam').disabled = false;
  });

  const ctx = cam.querySelector('canvas').getContext('2d');
  let t = 0;
  const frame = () => {
    t += 1;
    const g = ctx.createLinearGradient(0, 0, 360, 270);
    g.addColorStop(0, '#2b2f3a'); g.addColorStop(1, '#4a4f5e');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 360, 270);
    // head + shoulders silhouette that gently sways
    const x = 180 + Math.sin(t / 40) * 8;
    ctx.fillStyle = '#6c7386';
    ctx.beginPath(); ctx.ellipse(x, 120, 48, 60, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(x, 290, 110, 90, 0, Math.PI, 0); ctx.fill();
    // sensor noise
    for (let i = 0; i < 250; i++) { ctx.fillStyle = `rgba(255,255,255,${Math.random() * 0.08})`; ctx.fillRect(Math.random() * 360, Math.random() * 270, 2, 2); }
    // face-tracking box
    ctx.strokeStyle = v1() ? '#ff4d8d' : '#38d39f'; ctx.lineWidth = 2;
    ctx.strokeRect(x - 58, 52, 116, 136);
    state.camRAF = requestAnimationFrame(frame);
  };
  frame();
}

function stopCamera() {
  if (state.camRAF) cancelAnimationFrame(state.camRAF);
  state.camRAF = null;
}

// ---- Stage 4: Account (V1) / Privacy Center (V2) ---------------------------
function renderAccount(main) {
  const accounts = state.device.accounts || [];
  if (v1()) {
    main.innerHTML = `
      <section class="account">
        <h1>Your account</h1>
        <p class="trust"${audit('blue', 'Lie by asterisk: device tracking is in the fine print')}>🔒 No tracking. Ever.<sup>*</sup></p>
        ${state.account
          ? `<div class="card"><p>Signed in as <b>@${esc(state.account.username)}</b></p>
               <div class="row"><button id="btn-new-acct" class="gg-cta">Create another account</button>
               <button id="btn-incog" class="gg-cta alt">Open in incognito (simulated)</button>
               <button id="btn-signout" class="chip">Sign out</button></div></div>`
          : `<div class="card"><p>No account needed! Generate up to ${state.device.freeLimit} images free.</p>
               <button id="btn-new-acct" class="gg-cta">Create free account</button>
               <button id="btn-incog" class="gg-cta alt">Open in incognito (simulated)</button></div>`}
        <p class="fine">*We do not use cookies to track you across sites. See Terms §14.3(b) for device-level analytics.</p>
      </section>`;
  } else {
    const perms = ['photos', 'camera'].map((p) => [p, grant(p) || 'not asked']);
    main.innerHTML = `
      <section class="account privacy">
        <h1>Privacy Center</h1>
        <div class="card"${audit('green', 'Discloses the device identifier, retention, and deletion')}>
          <h3>How we count your free images</h3>
          <p>We combine a few browser settings (browser, time zone, GPU, a canvas test) into a device identifier: <code>${state.device.shortId}</code>. It's used <b>only</b> to count free images per day and is kept 24 hours. Privacy browsers (Firefox, Brave, Tor) may block it, and that's fine.</p>
          <button id="btn-delete" class="gg-cta danger">Delete all my device data</button>
        </div>
        <div class="card">
          <h3>Permissions</h3>
          <table class="perm-table">${perms.map(([p, d]) => `<tr><td>${p}</td><td><span class="st st-${d.replace(' ', '-')}">${d}</span></td><td>${d === 'granted' || d === 'limited' ? `<button class="chip" data-revoke="${p}">Revoke</button>` : ''}</td></tr>`).join('')}</table>
        </div>
        <div class="card">
          <h3>Account (optional)</h3>
          ${state.account ? `<p>Signed in as <b>@${esc(state.account.username)}</b>. <button id="btn-signout" class="chip">Sign out</button></p>` : '<p>Not signed in. Accounts add +20 images/day.</p><button id="btn-new-acct" class="gg-cta">Create account</button>'}
          <button id="btn-incog" class="gg-cta alt">Open in incognito (simulated)</button>
        </div>
      </section>`;
    main.querySelectorAll('[data-revoke]').forEach((b) => b.addEventListener('click', async () => {
      delete state.grants[`v2:${b.dataset.revoke}`]; save();
      await api.event(state.device.deviceId, 'perm_revoked', { permission: b.dataset.revoke });
      behind.log('revoked'); renderAccount(main);
    }));
    $('#btn-delete').addEventListener('click', async () => {
      await api.deleteDevice(state.device.deviceId);
      behind.log('deleted');
      localStorage.removeItem('gg_account');
      sessionStorage.removeItem('gg_grants');
      toast('Deleted. Reloading as a brand-new visitor…', 'good');
      setTimeout(() => { location.href = '/#account'; }, 1400);
    });
  }

  $('#btn-new-acct')?.addEventListener('click', async () => {
    const r = await showDialog({
      theme: v1() ? 'app' : 'os', icon: '👤', title: 'Create an account',
      body: v1() ? '<p>Just a username. That\'s it!</p>' : '<p>Username only. No email, no password in this demo.</p>',
      input: { label: 'Username', placeholder: 'e.g. pixelqueen', validate: (v) => (/^[A-Za-z0-9_.-]{2,24}$/.test(v) ? null : '2-24 letters, numbers, _ . -') },
      actions: [{ id: 'create', label: 'Create', variant: v1() ? 'primary' : 'equal', needsInput: true }, { id: 'cancel', label: 'Cancel', variant: v1() ? 'tiny' : 'equal' }],
    });
    if (r.action === 'create' && (await createAccount(r.value))) renderAccount(main);
  });
  $('#btn-signout')?.addEventListener('click', () => { state.account = null; save(); updateCredits(); renderAccount(main); });
  $('#btn-incog')?.addEventListener('click', simulateIncognito);
  if (v1() && accounts.length > 1) {
    main.insertAdjacentHTML('beforeend', `<p class="fine">Accounts used on this device: ${accounts.length}</p>`);
  }
}

// Wipes everything a normal user would expect to "reset" them, then reloads.
function simulateIncognito() {
  api.event(state.device.deviceId, 'incognito_attempt', { version: state.version });
  localStorage.clear();
  sessionStorage.removeItem('gg_grants');
  sessionStorage.removeItem('gg_declines');
  location.href = '/?incognito=1#create';
}

boot();
