// ---------------------------------------------------------------------------
// operator.js — the attacker's dashboard. Polls GET /api/operator/overview
// every 2 seconds and re-renders. Open it on a second screen during the demo:
// the audience watches the victim's clicks turn into rows here in real time.
//
// All untrusted strings (prompts, usernames, user agents) are escaped before
// they touch innerHTML, otherwise a prompt like <img onerror=…> would be XSS.
// ---------------------------------------------------------------------------
import { api } from './api.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const EVENT_TEXT = {
  device_new: () => 'New device fingerprinted',
  device_returned: (d) => `Device returned (session ${d.sessions})${d.knownAccounts?.length ? `, known as ${d.knownAccounts.map((a) => '@' + a).join(', ')}` : ''}`,
  search_click: () => 'Clicked the sponsored search ad',
  generate: (d) => `Generated #${d.n}: "${d.prompt}"${d.as ? ` as @${d.as}` : ''}`,
  perm_granted: (d) => `GRANTED ${d.permission} (${d.version}${d.prompts > 1 ? `, after ${d.prompts} prompts` : ''})`,
  perm_denied: (d) => `denied ${d.permission} (${d.version}, prompt ${d.prompts})`,
  perm_limited: (d) => `limited ${d.permission} (${d.version})`,
  perm_revoked: (d) => `revoked ${d.permission} via Privacy Center`,
  account_wall: (d) => `Hit the account wall at ${d.generations}`,
  account_created: (d) => `Account @${d.username} created (${d.accountsOnDevice} on this device)`,
  incognito_attempt: () => 'User tried to "reset" with incognito / cleared storage',
  reidentified: (d) => `Re-identified by fingerprint${d.incognito ? ' in incognito' : ''} → ${d.accounts?.map((a) => '@' + a).join(', ') || 'no accounts'}`,
  file_selected: (d) => `File chosen (${d.type}, ${d.sizeKB} KB) — stays in browser`,
  demo_fastforward: (d) => `[demo] counter set to ${d.to}`,
  device_deleted: (d) => `Device ${d.shortId} deleted its data (V2)`,
};

const PERM_ICON = { photos: '🖼️', files: '💽', camera: '📸', screen: '🖥️', helper: '🚀', tracking: '🎯', notifications: '🔔' };

function kpi(label, value, hot = false) {
  return `<div class="kpi ${hot ? 'hot' : ''}"><b>${value}</b><span>${label}</span></div>`;
}

function render({ stats, devices, events }) {
  const perDevice = stats.devices ? (stats.accounts / stats.devices).toFixed(1) : '0';
  $('#kpis').innerHTML = [
    kpi('Devices tracked', stats.devices),
    kpi('Accounts', stats.accounts),
    kpi('Accounts per device', perDevice, stats.accounts > stats.devices),
    kpi('Images generated', stats.images),
    kpi('Permissions granted', stats.granted, stats.granted > 0),
    kpi('Permissions denied', stats.denied),
  ].join('');

  $('#devices').innerHTML = devices.length ? devices.map((d) => {
    const latest = {};
    d.permissions.forEach((p) => { latest[`${p.version}:${p.permission}`] = p; });
    const perms = Object.values(latest).map((p) =>
      `<span class="perm ${p.decision}">${PERM_ICON[p.permission] || ''} ${esc(p.permission)} · ${esc(p.decision)} <i>${esc(p.version)}</i></span>`).join('') || '<span class="muted">none yet</span>';
    const accounts = d.accounts.map((a) => `<span class="acct">@${esc(a.username)}</span>`).join('') || '<span class="muted">no account (still tracked)</span>';
    const fp = Object.entries(d.components.stable || d.components).map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(String(v).slice(0, 90))}</td></tr>`).join('');
    return `
      <article class="device">
        <div class="dev-head">
          <div><code class="mac">${esc(d.shortId)}</code><small>pseudo-MAC (fingerprint hash)</small></div>
          <div class="dev-meta"><b>${d.generations}</b> images · <b>${d.sessions}</b> sessions · last seen ${esc(d.lastSeen)} UTC</div>
        </div>
        <div class="row"><label>Accounts</label><div>${accounts}</div></div>
        <div class="row"><label>Access</label><div>${perms}</div></div>
        ${d.images.length ? `<div class="row"><label>Recent</label><div class="thumbs">${d.images.slice(0, 8).map((i) => `<img src="${i.url}" title="${esc(i.prompt)}" alt="">`).join('')}</div></div>` : ''}
        <details><summary>Fingerprint components</summary><table>${fp}</table></details>
      </article>`;
  }).join('') : '<p class="empty">No devices yet. Open the app in another tab.</p>';

  $('#events').innerHTML = events.map((e) => {
    const fn = EVENT_TEXT[e.type];
    const cls = (e.type === 'perm_granted' && e.detail.version === 'v1') || (e.type === 'reidentified' && e.detail.version === 'v1') ? 'bad' : '';
    return `<li class="${cls}"><time>${esc(e.created_at.slice(11))}</time><code>${esc(e.short_id || '—')}</code><span>${esc(fn ? fn(e.detail) : e.type)}</span></li>`;
  }).join('');
}

async function poll() {
  const { ok, data } = await api.overview().catch(() => ({ ok: false }));
  $('#live').classList.toggle('off', !ok);
  if (ok) render(data);
}

$('#reset').addEventListener('click', async (e) => {
  const b = e.currentTarget;
  if (!b.dataset.armed) { b.dataset.armed = '1'; b.textContent = 'Click again to confirm'; setTimeout(() => { delete b.dataset.armed; b.textContent = 'Wipe database'; }, 3000); return; }
  await api.reset();
  delete b.dataset.armed; b.textContent = 'Wipe database';
  poll();
});

poll();
setInterval(poll, 2000);
