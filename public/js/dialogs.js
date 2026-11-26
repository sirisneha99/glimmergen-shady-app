// ---------------------------------------------------------------------------
// dialogs.js — one reusable modal used for every permission prompt.
//
// The SAME component renders both the shady V1 prompts and the redesigned V2
// prompts. Only the data passed in changes (button sizes, wording, defaults).
// That is the core HCI point of the project: dark patterns are design choices,
// not technical necessities.
// ---------------------------------------------------------------------------

const host = () => document.getElementById('device-overlay');

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Build audit attributes: color is red|yellow|purple|blue|green (lecture 9 labels)
export const AUDIT_LABELS = {
  red: '🔴 UNNECESSARY PERMISSION',
  yellow: '🟡 CONSENT PROBLEM',
  purple: '🟣 DARK PATTERN',
  blue: '🔵 CONFUSING LANGUAGE',
  green: '🟢 REASONABLE REQUEST',
};
export function audit(color, note) {
  if (!color) return '';
  return ` data-audit="${color}" data-audit-note="${esc(`${AUDIT_LABELS[color]}: ${note}`)}"`;
}

/**
 * showDialog(opts) -> Promise<{ action, checked, value }>
 *  opts.theme     'os' (system-style) | 'app' (GlimmerGen-branded) | 'warn'
 *  opts.icon, opts.title, opts.body (trusted HTML written by us)
 *  opts.actions   [{ id, label, variant: primary|secondary|equal|tiny|disabled, audit:[color,note] }]
 *  opts.checkbox  { label, checked, audit }
 *  opts.input     { label, placeholder, validate(value) -> error|null }
 *  opts.timer     seconds for a fake urgency countdown
 *  opts.fine      fine print (HTML)
 *  opts.audits    [[color, note], ...] badges attached to the whole dialog
 */
export function showDialog(opts) {
  return new Promise((resolve) => {
    const wrap = document.createElement('div');
    wrap.className = 'dlg-backdrop';
    const actions = opts.actions.map((a) =>
      `<button type="button" class="dlg-btn dlg-${a.variant || 'secondary'}" data-id="${a.id}" ${a.variant === 'disabled' ? 'disabled' : ''}${a.audit ? audit(...a.audit) : ''}>${a.label}</button>`
    ).join('');

    wrap.innerHTML = `
      <div class="dlg dlg-theme-${opts.theme || 'os'}" role="dialog" aria-modal="true" aria-labelledby="dlg-title"${opts.audit ? audit(...opts.audit) : ''}>
        ${opts.icon ? `<div class="dlg-icon">${opts.icon}</div>` : ''}
        <h3 id="dlg-title">${opts.title}</h3>
        ${opts.timer ? `<div class="dlg-timer"${audit('purple', 'Fake urgency: countdown resets every visit')}>⏳ Offer expires in <b>00:${String(opts.timer).padStart(2, '0')}</b></div>` : ''}
        <div class="dlg-body">${opts.body || ''}</div>
        ${opts.input ? `<label class="dlg-input"><span>${opts.input.label}</span><input type="text" maxlength="24" autocomplete="off" placeholder="${esc(opts.input.placeholder || '')}"><em class="dlg-err"></em></label>` : ''}
        ${opts.checkbox ? `<label class="dlg-check"${opts.checkbox.audit ? audit(...opts.checkbox.audit) : ''}><input type="checkbox" ${opts.checkbox.checked ? 'checked' : ''}> <span>${opts.checkbox.label}</span></label>` : ''}
        <div class="dlg-actions">${actions}</div>
        ${opts.fine ? `<p class="dlg-fine"${opts.fineAudit ? audit(...opts.fineAudit) : ''}>${opts.fine}</p>` : ''}
      </div>`;

    host().appendChild(wrap);
    host().classList.add('active');
    const input = wrap.querySelector('.dlg-input input');
    (input || wrap.querySelector('.dlg-btn:not([disabled])'))?.focus();

    let timerId;
    if (opts.timer) {
      let t = opts.timer;
      const b = wrap.querySelector('.dlg-timer b');
      timerId = setInterval(() => { t = t <= 1 ? opts.timer : t - 1; b.textContent = `00:${String(t).padStart(2, '0')}`; }, 1000);
    }

    const close = (action) => {
      clearInterval(timerId);
      const checked = wrap.querySelector('.dlg-check input')?.checked ?? null;
      wrap.remove();
      if (!host().children.length) host().classList.remove('active');
      resolve({ action, checked, value: input ? input.value.trim() : null });
    };

    wrap.addEventListener('click', (e) => {
      const btn = e.target.closest('.dlg-btn');
      if (!btn) return;
      const id = btn.dataset.id;
      const spec = opts.actions.find((a) => a.id === id);
      if (input && spec?.needsInput) {
        const err = opts.input.validate?.(input.value.trim());
        if (err) { wrap.querySelector('.dlg-err').textContent = err; input.focus(); return; }
      }
      close(id);
    });
    if (input) input.addEventListener('keydown', (e) => {
      const submit = opts.actions.find((a) => a.needsInput);
      if (e.key === 'Enter' && submit) wrap.querySelector(`.dlg-btn[data-id="${submit.id}"]`)?.click();
    });
  });
}

// Fake installer progress screen (nothing is downloaded)
export function showInstaller(name, steps) {
  return new Promise((resolve) => {
    const wrap = document.createElement('div');
    wrap.className = 'dlg-backdrop';
    wrap.innerHTML = `
      <div class="dlg dlg-theme-os installer">
        <div class="dlg-icon">📦</div>
        <h3>Installing ${esc(name)}</h3>
        <div class="bar"><i></i></div>
        <p class="installer-step">Preparing…</p>
        <p class="dlg-fine">Simulation: no file is downloaded or installed.</p>
      </div>`;
    host().appendChild(wrap);
    host().classList.add('active');
    const bar = wrap.querySelector('.bar i');
    const label = wrap.querySelector('.installer-step');
    let i = 0;
    const tick = () => {
      if (i >= steps.length) {
        setTimeout(() => { wrap.remove(); if (!host().children.length) host().classList.remove('active'); resolve(); }, 350);
        return;
      }
      label.textContent = steps[i];
      bar.style.width = `${((i + 1) / steps.length) * 100}%`;
      i++;
      setTimeout(tick, 650);
    };
    tick();
  });
}

export function toast(msg, kind = 'info') {
  const t = document.createElement('div');
  t.className = `toast toast-${kind}`;
  t.textContent = msg;
  document.getElementById('device').appendChild(t);
  requestAnimationFrame(() => t.classList.add('show'));
  setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 400); }, 3200);
}
