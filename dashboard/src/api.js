/** Client API mỏng cho dashboard. */
const base = '/api';

async function http(path, opts = {}) {
  const res = await fetch(base + path, {
    headers: { 'content-type': 'application/json' },
    ...opts,
  });
  if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
  return res.status === 204 ? null : res.json();
}

export const api = {
  health: () => http('/health'),
  scan: (body) => http('/scan', { method: 'POST', body: JSON.stringify(body) }),
  videos: (qs = '') => http(`/videos${qs}`),
  sources: () => http('/sources'),
  createSource: (body) => http('/sources', { method: 'POST', body: JSON.stringify(body) }),
  crawlSource: (id) => http(`/sources/${id}/crawl`, { method: 'POST' }),
  accounts: () => http('/accounts'),
  addAccount: (body) => http('/accounts', { method: 'POST', body: JSON.stringify(body) }),
  pauseAccount: (id) => http(`/accounts/${id}/pause`, { method: 'POST' }),
  resumeAccount: (id) => http(`/accounts/${id}/resume`, { method: 'POST' }),
  jobs: () => http('/jobs'),
  queueCounts: () => http('/jobs/queues'),
};
