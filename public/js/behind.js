// ---------------------------------------------------------------------------
// behind.js — the "Behind the Scenes" panel.
//
// Every time the victim clicks something, main.js calls behind.log('<key>').
// This file holds the narrative for each key: what a real adversary could do
// with that permission, tagged with MITRE ATT&CK technique IDs.
//
// EVERYTHING listed here is scripted sample text. The app never reads your
// photos, files, camera or screen. File names below are invented examples.
// ---------------------------------------------------------------------------
import { FP_LABELS } from './fingerprint.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Attack chain shown as a progress rail at the top of the panel
export const CHAIN = [
  { key: 'lure',   v1: 'Lure',             v2: 'Honest listing' },
  { key: 'recon',  v1: 'Fingerprint',      v2: 'Disclosed ID' },
  { key: 'files',  v1: 'File-system sweep', v2: 'One file, local' },
  { key: 'photos', v1: 'Photo PII scrape', v2: 'Add-only save' },
  { key: 'camera', v1: 'Camera → screen',  v2: 'Camera in-tab' },
  { key: 'link',   v1: 'Identity linking', v2: 'Optional account' },
];

const T = (id, name) => ({ id, name });

// ---- Version 1: what the adversary gets ----------------------------------
const V1 = {
  lure: {
    chain: 'lure', title: 'Victim arrives via a paid "FREE" search ad',
    ttps: [T('T1583.008', 'Malvertising'), T('T1608.006', 'SEO Poisoning')],
    lines: [
      'Bought the top sponsored slot for "free ai image generator no limit".',
      'Domain registered 9 days ago. Brand name copied from a popular tool.',
      '12,403 "reviews" posted by a bot farm. 4.9★ looks trustworthy.',
      'The "20 free images as a guest, no sign-up" promise is the bait: it skips the moment a user would slow down.',
    ],
  },
  recon: {
    chain: 'recon', title: 'Device fingerprinted: no cookie, no login needed',
    ttps: [T('T1592', 'Gather Victim Host Information'), T('T1082', 'System Information Discovery')],
    lines: [], // filled live with the visitor's REAL fingerprint (see fingerprint())
  },
  prompt: {
    title: 'Prompt text logged and resold',
    ttps: [],
    lines: ['Prompts often reveal names, employers, health issues and projects. Ours go to an "analytics partner".'],
  },

  // --- Generate path: the prompt submit demands FILE-SYSTEM access ---------
  files_granted: {
    chain: 'files', title: 'File-system access granted — silent directory sweep',
    ttps: [T('T1083', 'File & Directory Discovery'), T('T1005', 'Data from Local System'),
      T('T1552.001', 'Credentials In Files'), T('T1562.001', 'Impair Defenses: Disable Tools'),
      T('T1070', 'Indicator Removal'), T('T1041', 'Exfiltration Over C2')],
    lines: [
      'You only hit "Generate". The app demanded your files instead — unnecessary, and the worst possible timing.',
      'Browser File System Access API: a single "Allow" can expose entire folder trees to the page.',
      'Ranking directories by value: Documents, Desktop, Downloads, iCloud / OneDrive.',
      'Harvesting John Doe\'s records (simulated): SSN_card.pdf, passport_scan.jpg, employee_ID.png, card_on_file.txt.',
      'Erasing footprints: clearing app logs, adding AV / firewall exclusions, disabling event logging.',
      '⚠ Reality check: disabling AV and clearing system logs needs native code, NOT a browser tab — that step requires an installed helper or a separate payload.',
      'Documents drip out over HTTPS, disguised as ordinary image-upload traffic.',
    ],
    loot: { docs: 4, ids: 3, creds: 1 },
  },
  files_edit: {
    chain: 'files', title: 'File-system access granted — mapping for a deeper sweep',
    ttps: [T('T1083', 'File & Directory Discovery'), T('T1005', 'Data from Local System'), T('T1074', 'Data Staged')],
    lines: [
      'Masked as "pick an image to edit". Really: a full read of your directory structure.',
      'Deducing where the richest data lives — tax folders, ID scans, work repos — for a targeted second pass.',
      'Same background routine as the Generate path: stage, exfiltrate, then cover tracks.',
    ],
    loot: { docs: 6 },
  },
  files_denied: {
    chain: 'files', title: 'User declined files — app refuses to continue',
    ttps: [],
    lines: ['Nothing works until they relent. The coercion gate removes any real way to say no.'],
  },

  // --- Photos: PII scraper that builds a sellable profile (Edit + Avatar) --
  photos_profile: {
    chain: 'photos', title: 'Photos granted — PII scraper building a sellable profile',
    ttps: [T('T1005', 'Data from Local System'), T('T1119', 'Automated Collection'), T('T1589', 'Gather Victim Identity Information')],
    lines: [
      'Masked as "deliver results to your Photos" / "match your best photos". Really: a full-library read.',
      'OCR over screenshots for PII & credentials: passwords, 2FA codes, card numbers, ID photos.',
      'EXIF GPS → home & workplace. Face clustering → the people you are always with.',
      'Assembling a dossier on John Doe (simulated): close associates, routines, interests, income signals.',
      'Profile packaged and sold to data brokers and third-party advertisers.',
    ],
    loot: { photos: 4812, gps: 1930, profiles: 1 },
  },
  precedent: {
    chain: 'photos', title: 'Real case: SparkCat (Kaspersky, 2025)',
    ttps: [T('T1005', 'Data from Local System'), T('T1119', 'Automated Collection')],
    lines: [
      'This pathway is not hypothetical. Apps on Google Play and the App Store, including AI chat apps WeTink and AnyGPT and the food-delivery app ComeCome, carried a malicious SDK.',
      'The hook: a gallery-access request, often tied to a support-chat feature, so it looked routine.',
      'Once granted, on-device OCR scanned photos for crypto wallet recovery phrases; matching images were sent to the attackers.',
      'The same method can pull passwords and messages from screenshots. Apps were downloaded 242,000+ times before removal (Feb 2025).',
      'Source: Kaspersky / Securelist, SparkCat report.',
    ],
  },
  photos_denied: {
    chain: 'photos', title: 'User declined photos — app refuses to continue',
    ttps: [],
    lines: ['Same coercion gate. The "delivery convenience" was never the point; the library read was.'],
  },

  // --- Camera: foothold escalated to persistent screen capture (Avatar) ----
  camera_escalate: {
    chain: 'camera', title: 'Camera granted → escalated to always-on screen capture',
    ttps: [T('T1125', 'Video Capture'), T('T1113', 'Screen Capture'),
      T('T1562.001', 'Impair Defenses: Disable Tools'), T('T1070.004', 'Indicator Removal')],
    lines: [
      'The "live avatar" grant is only the foothold.',
      'Escalating from a camera stream to continuous screen recording.',
      'Goal: suppress the camera light and the screen-recording indicator so you never notice.',
      '⚠ Reality check: on a patched, modern OS the camera LED is wired to the sensor and the recording indicator is OS-enforced — defeating them needs deep native / kernel access and is hard.',
      'If it succeeds: a constant view of your screen — browsing history and sign-ins for email, bank, work and university.',
      'Frames OCR\'d for passwords and one-time codes as you type them.',
    ],
    stream: true,
  },
  camera_denied: {
    chain: 'camera', title: 'Camera declined — avatar "cannot run"',
    ttps: [],
    lines: ['All-or-nothing: the app pretends Selfie Studio simply will not work without the camera.'],
  },

  // Logged when "Don't Allow" triggers the dim-and-re-ask coercion gate.
  forced: {
    title: 'User clicked "Don\'t Allow" — app dimmed and re-asked',
    ttps: [],
    lines: [
      'The whole page greys out; only the dialog stays lit.',
      'The real choices become "Grant Permissions" or "Cancel" — there is no "use the app without this".',
      'Removing the genuine decline option is a coercion / forced-action dark pattern.',
    ],
  },
  account_wall: {
    title: 'Account wall after 20 images (security theatre)',
    ttps: [],
    lines: ['The sign-up makes the app look legit. It only asks for a username: no email check, no password.',
      'We don\'t need accounts to know who you are. The device ID already does that.'],
  },
  account_created: {
    chain: 'link', title: 'Account linked to device',
    ttps: [T('T1589', 'Gather Victim Identity Information')],
    lines: [],
  },
  reidentified: {
    chain: 'link', title: 'New session, same victim: re-identified',
    ttps: [T('T1592', 'Gather Victim Host Information')],
    lines: [],
  },
};

// ---- Version 2: the transparency panel -----------------------------------
const V2 = {
  lure: { chain: 'lure', title: 'Organic listing, honest claims', lines: [
    'No paid "unlimited" bait. The listing states the real free tier: 20 images/day.',
    'Company name, privacy policy and data practices are linked from the result.'] },
  recon: { chain: 'recon', title: 'Device identifier: disclosed, limited, deletable', lines: [] },
  prompt: { title: 'Prompt used once to render your image', lines: ['Not sold, not shared. Deleted after 24 h.'] },
  photos_limited: { chain: 'photos', title: 'Add-only access for ONE image', lines: [
    'Asked at the moment you pressed Save, not at launch.',
    'Write-only: the app can add this picture but cannot read your library.'] },
  photos_download: { chain: 'photos', title: 'User chose Download instead', lines: ['No permission needed at all. The feature still works.'] },
  photos_denied: { title: 'User declined. We won\'t ask again this session', lines: ['No guilt screen, no re-prompt, no lost features.'] },
  files_picker: { chain: 'files', title: 'Browser file picker: one file, processed locally', lines: [
    'The browser hands us ONLY the file you picked. No helper, no disk access.',
    'Filters run in your browser; the image is never uploaded.'] },
  helper_none: { chain: 'files', title: 'Nothing to install', lines: ['Every feature runs in the browser sandbox.'] },
  camera_granted: { chain: 'camera', title: 'Camera on while this tab is open', lines: [
    'Visible "Camera on" indicator with a Stop button.',
    'Frames processed locally for one selfie. Upload-a-photo offered as an equal alternative.',
    '(Demo is simulated. Our server sends Permissions-Policy: camera=() so the real camera is blocked.)'] },
  camera_upload: { chain: 'camera', title: 'User chose Upload instead of camera', lines: ['Equal-weight choice, same result.'] },
  camera_denied: { title: 'Camera declined', lines: ['Fallback offered: upload a photo. No nagging.'] },
  account_wall: { title: 'Daily free limit reached', lines: ['Explains WHY (per-device counter), what an account adds, and offers "come back tomorrow".'] },
  account_created: { chain: 'link', title: 'Optional account created', lines: ['Username only. We never auto-sign-in a new session.'] },
  reidentified: { chain: 'link', title: 'New session: not signed in', lines: ['The device counter still applies (disclosed). We do NOT silently log you back in.'] },
  deleted: { title: 'Device data deleted', lines: ['Row removed from the database. Counter, images and events are gone.'] },
  revoked: { title: 'Permission revoked from Privacy Center', lines: ['Changing your mind later is one click.'] },
};

const LOOT = [
  ['docs', 'Documents'], ['ids', 'ID documents'], ['creds', 'Credentials'], ['photos', 'Photos'],
  ['gps', 'GPS points'], ['profiles', 'Profiles sold'], ['frames', 'Screen frames'], ['accounts', 'Linked accounts'],
];

export class Behind {
  constructor(root) {
    this.root = root;
    this.version = 'v1';
    this.reached = new Set();
    this.loot = {};
    this.streamId = null;
  }

  setVersion(v) {
    this.version = v;
    this.reached.clear();
    this.loot = {};
    clearInterval(this.streamId);
    clearInterval(this.tick);
    this.streamId = null; this.t0 = null;
    this.render();
    this.updateStatus();
  }

  render() {
    const v1 = this.version === 'v1';
    this.root.className = `behind ${v1 ? 'mode-v1' : 'mode-v2'}`;
    this.root.innerHTML = `
      <header>
        <div>
          <h2>${v1 ? '🕵️ Behind the Scenes' : '🔍 Transparency Panel'}</h2>
          <p>${v1 ? 'What the shady company gets each time you click' : 'Version 2: what the redesigned app actually touches'}</p>
        </div>
        <span class="sim-badge">SIMULATED · no real data accessed</span>
      </header>
      <div class="status" id="status"></div>
      <ol class="chain">${CHAIN.map((c, i) => `<li data-chain="${c.key}"><b>${i + 1}</b>${v1 ? c.v1 : c.v2}</li>`).join('')}</ol>
      ${v1 ? `<div class="loot">${LOOT.map(([k, l]) => `<div data-loot="${k}"><b>0</b><span>${l}</span></div>`).join('')}</div>` : ''}
      <div class="feed" aria-live="polite"><p class="feed-empty">Waiting for the user to do something…</p></div>`;
  }

  markChain(key) {
    if (!key) return;
    this.reached.add(key);
    this.root.querySelector(`[data-chain="${key}"]`)?.classList.add('hit');
    this.updateStatus();
  }

  // Device Status card: shows the consequence of each grant. Stealth rows are
  // outcomes only (what the user does NOT see), not instructions.
  updateStatus() {
    const el = this.root.querySelector('#status');
    if (!el) return;
    const r = this.reached;
    if (this.version === 'v2') {
      el.className = 'status ok';
      el.innerHTML = `<div class="st-head"><span class="dot"></span><b>DEVICE STATUS: NOT COMPROMISED</b></div>
        <ul><li>Every request said what, why and what happens if declined</li><li>Nothing runs after the tab closes</li><li>Any permission can be revoked in one click</li></ul>`;
      return;
    }
    const deep = r.has('camera'), comp = r.has('files') || r.has('photos'), tracked = r.has('recon');
    const level = deep ? 3 : comp ? 2 : tracked ? 1 : 0;
    const LABEL = ['CLEAN', 'TRACKED', 'COMPROMISED', 'DEEPLY COMPROMISED'];
    const rows = [];
    if (tracked) rows.push(['Tracked with no login or cookie', 'Undetected']);
    if (r.has('files')) rows.push(['Folders read after one "Allow"', 'No warning shown'], ['Antivirus', 'Nothing to flag: the user granted it'], ['Data leaves as normal web traffic', 'Blends in']);
    if (r.has('photos')) rows.push(['Photo library scanned for IDs, codes, recovery phrases', 'User never told']);
    if (r.has('camera')) rows.push(['Camera / screen foothold', 'No visible sign (hard on a patched OS)']);
    const cons = [];
    if (r.has('files')) cons.push('Identity theft risk', 'Documents leaked');
    if (r.has('photos')) cons.push('Profile sold to brokers', 'Crypto / account theft risk');
    if (r.has('camera')) cons.push('Account takeover risk');
    const risk = ['', 'Low', 'Very low', 'Very low'][level];
    if (level >= 2 && !this.t0) { this.t0 = Date.now(); this.tick = setInterval(() => this.updateStatus(), 1000); }
    const secs = this.t0 ? Math.floor((Date.now() - this.t0) / 1000) : 0;
    const clock = `${String(Math.floor(secs / 60)).padStart(2, '0')}:${String(secs % 60).padStart(2, '0')}`;
    el.className = `status lvl${level}`;
    el.innerHTML = `<div class="st-head"><span class="dot"></span><b>DEVICE STATUS: ${LABEL[level]}</b>${this.t0 ? `<span class="clock">undetected for ${clock}</span>` : ''}</div>
      ${level ? `<div class="meter"><span>Chance the user notices</span><div><i style="width:${[0, 35, 12, 6][level]}%"></i></div><em>${risk}</em></div>` : '<p class="st-note">No permissions granted yet.</p>'}
      ${rows.length ? `<ul>${rows.map(([a, b]) => `<li><span>${esc(a)}</span><em>${esc(b)}</em></li>`).join('')}</ul>` : ''}
      ${cons.length ? `<div class="cons">${cons.map((c) => `<b>${esc(c)}</b>`).join('')}</div>` : ''}`;
  }

  addLoot(obj) {
    for (const [k, v] of Object.entries(obj)) {
      this.loot[k] = (this.loot[k] || 0) + v;
      const el = this.root.querySelector(`[data-loot="${k}"]`);
      if (!el) continue;
      el.classList.add('pop');
      setTimeout(() => el.classList.remove('pop'), 600);
      countUp(el.querySelector('b'), this.loot[k]);
    }
  }

  // Generic entry writer. `extra` lets callers add live lines (e.g. usernames).
  log(key, extraLines = []) {
    const src = (this.version === 'v1' ? V1 : V2)[key];
    if (!src) return;
    this.markChain(src.chain);
    const lines = [...src.lines, ...extraLines];
    this.entry(src.title, src.ttps || [], lines, this.version === 'v1' && src.chain ? 'bad' : (this.version === 'v2' ? 'good' : 'info'));
    if (src.loot) this.addLoot(src.loot);
    if (this.version === 'v1' && key === 'photos_profile') setTimeout(() => this.log('precedent'), 1200);
    if (src.stream && !this.streamId) {
      this.streamId = setInterval(() => this.addLoot({ frames: 1 }), 2000);
    }
  }

  entry(title, ttps, lines, tone = 'info') {
    const feed = this.root.querySelector('.feed');
    feed.querySelector('.feed-empty')?.remove();
    const el = document.createElement('article');
    el.className = `entry tone-${tone}`;
    const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    el.innerHTML = `
      <div class="entry-head"><time>${time}</time><h4>${esc(title)}</h4></div>
      ${ttps.length ? `<div class="ttps">${ttps.map((t) => `<a href="https://attack.mitre.org/techniques/${t.id.replace('.', '/')}/" target="_blank" rel="noopener noreferrer">${t.id} · ${esc(t.name)}</a>`).join('')}</div>` : ''}
      <ul></ul>`;
    feed.prepend(el);
    // reveal lines one by one so the audience can follow along
    const ul = el.querySelector('ul');
    lines.forEach((line, i) => setTimeout(() => {
      const li = document.createElement('li');
      li.textContent = line;
      ul.appendChild(li);
    }, 140 * i));
  }

  // Shows the visitor's REAL fingerprint values: the one live, non-simulated part
  fingerprint(fp, device) {
    const key = 'recon';
    const src = (this.version === 'v1' ? V1 : V2)[key];
    this.markChain('recon');
    const rows = Object.entries({ ...fp.stable, ...fp.extra })
      .map(([k, v]) => `${FP_LABELS[k] || k}: ${String(v).slice(0, 70)}`);
    const lead = this.version === 'v1'
      ? [`Device ID (pseudo-MAC): ${device.shortId}`, `Seen ${device.sessions} time(s). Survives incognito, cleared cookies and new accounts.`, '── These are YOUR real browser values ──']
      : [`Device ID: ${device.shortId}`, 'Used ONLY to count free images per day. Shown in Privacy Center. Delete any time.', '── Values used (your real browser) ──'];
    this.entry(src.title, src.ttps || [], [...lead, ...rows], this.version === 'v1' ? 'bad' : 'good');
  }

  linkAccounts(accounts, reidentified = false) {
    const names = accounts.map((a) => '@' + a.username).join(', ');
    if (this.version === 'v1') {
      this.log(reidentified ? 'reidentified' : 'account_created', reidentified
        ? ['Cookies and local storage were wiped (incognito).', 'Fingerprint hash matched an existing device row.', `Silently signed back in. Accounts on this device: ${names}`]
        : [`Accounts on this ONE device: ${names}`, accounts.length > 1 ? 'Switching accounts changed nothing: same device, same profile, same data.' : 'Every future account on this machine joins the same profile.']);
      this.loot.accounts = 0;
      this.addLoot({ accounts: accounts.length });
    } else {
      this.log(reidentified ? 'reidentified' : 'account_created');
    }
  }
}

function countUp(el, target) {
  const start = Number(el.textContent.replace(/,/g, '')) || 0;
  const t0 = performance.now();
  const step = (t) => {
    const p = Math.min((t - t0) / 700, 1);
    el.textContent = Math.round(start + (target - start) * p).toLocaleString();
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
