// ---------------------------------------------------------------------------
// fingerprint.js — how the shady app recognises you WITHOUT cookies or login.
//
// Our brainstorm said "track the MAC address". Reality check for Q&A:
//   * Web pages cannot read a MAC address. No browser API exposes it.
//   * MACs never leave your local network segment anyway (routers replace them).
//   * Phones randomise their Wi-Fi MAC per network (iOS 14+, Android 10+).
// What shady sites ACTUALLY do is browser fingerprinting: combine many small,
// harmless-looking attributes into one ID that survives incognito, cleared
// cookies and new accounts. That is what this file does, for real.
// ---------------------------------------------------------------------------

// Small FNV-1a hash so we can summarise the canvas image without SubtleCrypto
function fnv(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(16).padStart(8, '0');
}

// Canvas fingerprint: the same drawing renders with tiny pixel differences
// depending on GPU, driver, OS font smoothing, and installed fonts.
function canvasHash() {
  try {
    const c = document.createElement('canvas');
    c.width = 240; c.height = 60;
    const ctx = c.getContext('2d');
    ctx.textBaseline = 'top';
    ctx.font = "16px 'Arial'";
    ctx.fillStyle = '#f60'; ctx.fillRect(100, 1, 62, 20);
    ctx.fillStyle = '#069'; ctx.fillText('GlimmerGen ✨ fp 0.1', 2, 15);
    ctx.fillStyle = 'rgba(102, 204, 0, 0.7)'; ctx.fillText('GlimmerGen ✨ fp 0.1', 4, 17);
    return fnv(c.toDataURL());
  } catch { return 'blocked'; }
}

function webgl() {
  try {
    const gl = document.createElement('canvas').getContext('webgl');
    if (!gl) return { vendor: 'none', renderer: 'none' };
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return {
      vendor: ext ? gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR),
      renderer: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
    };
  } catch { return { vendor: 'blocked', renderer: 'blocked' }; }
}

export function collectFingerprint() {
  const gl = webgl();
  const stable = {
    userAgent: navigator.userAgent,
    platform: navigator.platform || 'unknown',
    languages: (navigator.languages || [navigator.language]).join(','),
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    cpuCores: navigator.hardwareConcurrency || 0,
    memoryGB: navigator.deviceMemory || 0,
    touchPoints: navigator.maxTouchPoints || 0,
    gpuVendor: gl.vendor,
    gpuRenderer: gl.renderer,
    canvas: canvasHash(),
  };
  // Collected (and shown in the operator console) but NOT part of the hash.
  const extra = {
    screen: `${screen.width}x${screen.height}`,
    colorDepth: screen.colorDepth,
    pixelRatio: window.devicePixelRatio,
    doNotTrack: navigator.doNotTrack ?? 'unset', // ironic: we read it and ignore it
  };
  return { stable, extra };
}

// Human-friendly labels for the Behind-the-Scenes panel
export const FP_LABELS = {
  userAgent: 'Browser / OS', platform: 'Platform', languages: 'Languages', timezone: 'Time zone',
  cpuCores: 'CPU cores', memoryGB: 'RAM (GB)', touchPoints: 'Touch points', gpuVendor: 'GPU vendor',
  gpuRenderer: 'GPU model', canvas: 'Canvas hash', screen: 'Screen', colorDepth: 'Color depth',
  pixelRatio: 'Pixel ratio', doNotTrack: 'Do-Not-Track',
};
