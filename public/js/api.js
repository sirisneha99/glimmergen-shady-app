// Thin wrapper around fetch() so every call sends/receives JSON the same way.
async function call(method, url, body) {
  const res = await fetch(url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

export const api = {
  registerDevice: (components) => call('POST', '/api/device', { components }),
  deleteDevice: (id) => call('DELETE', `/api/device/${id}`),
  createAccount: (deviceId, username) => call('POST', '/api/account', { deviceId, username }),
  permission: (deviceId, permission, decision, version, prompts = 1) =>
    call('POST', '/api/permission', { deviceId, permission, decision, version, prompts }),
  event: (deviceId, type, detail = {}) => call('POST', '/api/event', { deviceId, type, detail }),
  generate: (deviceId, prompt, accountId) => call('POST', '/api/generate', { deviceId, prompt, accountId }),
  images: (deviceId) => call('GET', `/api/images?deviceId=${deviceId}`),
  fastForward: (deviceId, to) => call('POST', '/api/demo/fastforward', { deviceId, to }),
  overview: () => call('GET', '/api/operator/overview'),
  reset: () => call('POST', '/api/operator/reset'),
};
