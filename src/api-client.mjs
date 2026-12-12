export function restWorkspace(notify) {
  const call = async (path, options) => {
    const response = await fetch('/api' + path, options);
    if (!response.ok) {
      const message = await response.json().catch(() => ({}));
      throw new Error(message.error ?? 'Request failed.');
    }
    return response;
  };
  const change = async (url, options) => { await call(url, options); notify(); };
  return {
    mode: 'api',
    progress: async () => (await call('/progress')).json(),
    list: async (options = {}) => (await call('/documents?' + new URLSearchParams(options))).json(),
    get: async id => (await call('/documents/' + id)).json(),
    upload: async (files, demo) => {
      const body = new FormData();
      body.append('demo', String(Boolean(demo)));
      files.forEach(file => body.append('documents', file));
      await change('/documents', { method: 'POST', body });
    },
    correct: (id, index, changes, revision) => change('/documents/' + id + '/invoices/' + index, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ changes, revision }),
    }),
    retry: id => change('/documents/' + id + '/retry', { method: 'POST' }),
    file: async id => (await call('/documents/' + id + '/source')).blob(),
  };
}
