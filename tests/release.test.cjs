const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

async function run() {
  let count = 0;
  const check = async (name, fn) => { await fn(); count++; };
  const html = fs.readFileSync('index.html', 'utf8');
  const startup = html.match(/<script>\s*([\s\S]*?)<\/script>/)[1];

  await check('Both entry points honour the saved previous version', () => {
    const betaStartup = fs.readFileSync('beta/index.html', 'utf8').match(/<script>\s*([\s\S]*?)<\/script>/)[1];
    for (const [script, legacyUrl] of [[startup, 'legacy/'], [betaStartup, '../legacy/']]) {
      for (const [preference, expected] of [['legacy', legacyUrl], ['current', null], [null, null]]) {
        let destination = null;
        vm.runInNewContext(script, {
          localStorage: {getItem: () => preference},
          location: {replace: value => { destination = value; }},
          console
        });
        assert.equal(destination, expected);
      }
    }
  });

  const legacyScript = fs.readFileSync('static/script.js', 'utf8');
  const switchFunction = legacyScript.slice(0, legacyScript.indexOf('$(document).ready'));
  await check('Returning to the new version saves the preference before navigation', () => {
    const calls = [];
    const context = {
      localStorage: {setItem: (key, value) => calls.push([key, value])},
      window: {location: {assign: value => calls.push(value)}},
      console, alert: message => { throw new Error(message); }
    };
    vm.runInNewContext(switchFunction, context);
    context.useNewVersion({preventDefault: () => calls.push('prevented'), currentTarget: {href: 'https://example.test/'}});
    assert.deepEqual(calls, ['prevented', ['darts.version', 'current'], 'https://example.test/']);
  });
  await check('A failed preference write does not navigate away', () => {
    let navigated = false, message = '';
    const context = {
      localStorage: {setItem: () => { throw new Error('storage unavailable'); }},
      window: {location: {assign: () => { navigated = true; }}},
      console: {error: () => {}}, alert: value => { message = value; }
    };
    vm.runInNewContext(switchFunction, context);
    context.useNewVersion({preventDefault: () => {}, currentTarget: {href: '/'}});
    assert.equal(navigated, false);
    assert.match(message, /Не удалось сохранить выбор версии/);
  });

  const worker = fs.readFileSync('sw.js', 'utf8');
  function workerFixture(initialKeys) {
    const listeners = {}, calls = {added: [], deleted: [], matches: [], skipped: 0, claimed: 0};
    const cache = {
      addAll: async requests => { calls.added = requests.map(request => request.url); },
      match: async path => { calls.matches.push(path); return 'cached'; }
    };
    const self = {
      location: {origin: 'https://example.test'},
      addEventListener: (type, listener) => { listeners[type] = listener; },
      skipWaiting: async () => { calls.skipped++; },
      clients: {claim: async () => { calls.claimed++; }}
    };
    const caches = {
      keys: async () => initialKeys,
      open: async () => cache,
      delete: async key => { calls.deleted.push(key); }
    };
    const Request = function (url) { this.url = url; };
    vm.runInNewContext(worker, {self, caches, Request, URL, fetch: async () => 'network'});
    return {listeners, calls};
  }
  const dispatch = async (listener, extras = {}) => {
    let promise;
    listener({...extras, waitUntil: value => { promise = value; }, respondWith: value => { promise = value; }});
    return promise;
  };
  await check('An installed pre-release worker can be replaced without affecting beta caches', async () => {
    const {listeners, calls} = workerFixture(['darts-cache-old', 'darts-beta-cache-old', 'other']);
    await dispatch(listeners.install);
    assert.equal(calls.skipped, 1);
    assert.ok(calls.added.includes('/'));
    assert.ok(calls.added.includes('/legacy/'));
    assert.ok(calls.added.includes('/beta/static/script.js'));
    await dispatch(listeners.activate);
    assert.deepEqual(calls.deleted, ['darts-cache-old']);
    assert.equal(calls.claimed, 1);
  });
  await check('Ordinary updates wait for confirmation', async () => {
    const {listeners, calls} = workerFixture(['darts-release-cache-old']);
    await dispatch(listeners.install);
    assert.equal(calls.skipped, 0);
    await dispatch(listeners.activate);
    assert.deepEqual(calls.deleted, ['darts-release-cache-old']);
  });
  await check('Both entry points use their own cached page, including index.html aliases', async () => {
    const {listeners, calls} = workerFixture([]);
    for (const path of ['/index.html', '/legacy/index.html']) {
      const request = {method: 'GET', mode: 'navigate', url: 'https://example.test' + path};
      assert.equal(await dispatch(listeners.fetch, {request}), 'cached');
    }
    assert.deepEqual(calls.matches, ['/', '/legacy/']);
  });
  return `${count} release checks passed`;
}

run().then(result => console.log(result)).catch(error => { console.error(error); process.exitCode = 1; });
