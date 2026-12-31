// Execute this expression in a fresh, signed-out Vite + synthetic-fixture browser tab.
(async () => {
  const assert = (ok, message) => { if (!ok) throw new Error(message); };
  const wait = async predicate => { for (let index = 0; index < 160; index++) { if (predicate()) return; await new Promise(resolve => setTimeout(resolve, 25)); } throw new Error('Browser state did not settle.'); };
  const click = selector => { const element = document.querySelector(selector); assert(element, 'Missing ' + selector); element.click(); };
  const fill = (selector, value) => { const input = document.querySelector(selector); assert(input, 'Missing ' + selector); input.value = value; input.dispatchEvent(new Event('input', { bubbles: true })); };
  const fetcher = window.fetch.bind(window);
  const fixture = await (await fetcher('/api/config')).json();
  assert(fixture.siteName.includes('local fixture'), 'Use synthetic data only.');
  assert(!fixture.admin, 'Sign out and reload before this check.');
  let loggedOut = false, searches = 0;
  const query = 'audit-cache-' + Date.now();
  window.fetch = async (input, init) => {
    const url = new URL(typeof input === 'string' ? input : input.url, location.href);
    if (loggedOut && /^\/api\/(config|files|search|quota)/.test(url.pathname)) return Response.json({ error: 'Viewer sign-in required.' }, { status: 401 });
    if (url.pathname === '/api/search' && url.searchParams.get('q') === query) searches++;
    const response = await fetcher(input, init);
    if (url.pathname === '/api/auth/logout' && response.ok) loggedOut = true;
    // Emulate the already-tested private server gate without changing the shared fixture.
    if (url.pathname === '/api/config' && response.ok) return Response.json({ ...await response.json(), public: false });
    return response;
  };
  try {
    click('nav[aria-label="Application"] a[href="/login"]');
    await wait(() => document.querySelector('input[autocomplete="username"]'));
    fill('input[autocomplete="username"]', 'admin'); fill('input[autocomplete="current-password"]', 'test-password');
    document.querySelector('.login-card form').requestSubmit();
    await wait(() => location.pathname === '/' && document.querySelector('.file-row'));
    fill('#file-search', query); document.querySelector('#file-search').focus();
    await wait(() => document.querySelector('.suggestion-heading [role="status"]')?.textContent.includes('found'));
    assert(searches === 1 && !document.querySelector('[role="option"]'), 'Seed an empty cached search.');
    click('nav[aria-label="Application"] a[href^="/uploads?"]');
    await wait(() => document.querySelector('input[type="file"]'));
    const files = new DataTransfer(); files.items.add(new File(['audit'], query + '.txt', { type: 'text/plain' }));
    const input = document.querySelector('input[type="file"]'); input.files = files.files; input.dispatchEvent(new Event('change', { bubbles: true }));
    await wait(() => document.querySelector('.upload-job .pill')?.textContent.includes('Complete'));
    fill('#file-search', query); document.querySelector('#file-search').focus();
    await wait(() => !!document.querySelector('[role="option"]'));
    assert(searches === 2, 'Upload completion must invalidate the old search result.');
    document.querySelector('#file-search').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    click('nav[aria-label="Application"] a[href^="/?path="]');
    await wait(() => !!document.querySelector('.file-row'));
    click('.session-card button');
    await wait(() => location.pathname === '/login');
    assert(!document.querySelector('.file-row'), 'Private file rows must disappear on sign-out.');
    fill('#file-search', query); document.querySelector('#file-search').focus();
    await wait(() => !!document.querySelector('.suggestion-error'));
    assert(!document.querySelector('[role="option"]'), 'Private cached suggestions must be cleared.');
    click('nav[aria-label="Application"] a[href^="/?path="]');
    await wait(() => location.pathname === '/' && !!document.querySelector('.file-panel [role="alert"]'));
    assert(!document.querySelector('.file-row'), 'Denied private listings must not reappear.');
    history.pushState(null, '', '/uploads'); window.dispatchEvent(new PopStateEvent('popstate'));
    await wait(() => document.querySelector('main h1')?.textContent === 'Uploads');
    assert(!document.querySelector('.upload-job'), 'Signed-out visitors must not see the administrator upload queue.');
    return { passed: true, checks: ['upload search invalidation', 'private sign-out rows/cache', 'private server denial'] };
  } finally { window.fetch = fetcher; }
})()
