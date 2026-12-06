const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

async function run() {
  let count = 0;
  const check = async (name, fn) => { await fn(); count++; };
  const html = fs.readFileSync('index.html', 'utf8');
  const appHtml = fs.readFileSync('app/index.html', 'utf8');
  const startup = html.match(/<script>\s*([\s\S]*?)<\/script>/)[1];

  await check('Score-icon logic loads before the interface from both entry points', () => {
    for (const entry of [html,appHtml]) {
      const scoreIconsScript = entry.indexOf('static/score-icons.js');
      const appScript = entry.indexOf('static/script.js');
      assert.ok(scoreIconsScript >= 0 && scoreIconsScript < appScript);
    }
    assert.match(fs.readFileSync('sw.js', 'utf8'), /'\/app\/static\/score-icons\.js'/);
    assert.match(fs.readFileSync('app/sw.js', 'utf8'), /'\.\/static\/score-icons\.js'/);
  });

  await check('Emoji choices use a picker instead of freeform inputs or a dropdown', () => {
    const appScript = fs.readFileSync('app/static/script.js', 'utf8');
    assert.match(appScript, /data-action="score-icons-pick"/);
    assert.match(appScript, /score-icon-picker-grid/);
    assert.doesNotMatch(appScript, /data-score-icon-preset|data-score-icon-emoji/);
  });

  await check('Full help covers both game modes, settings and controls', () => {
    const appScript = fs.readFileSync('app/static/script.js', 'utf8');
    const help = appScript.slice(appScript.indexOf('function helpHTML()'), appScript.indexOf('function pushHelpHistory()'));
    assert.match(help, /class="help-page"/);
    assert.doesNotMatch(help, /openModal\(/);
    for (const topic of ['Начало партии','X01: 301','По секторам','Карточки, статистика','Настройки и комментатор','Управление','Сохранение и обновления','data-action="numpad-help"']) {
      assert.ok(help.includes(topic), `Missing help topic: ${topic}`);
    }
  });

  await check('Settings and their subpages use document scrolling instead of modal scroll areas', () => {
    const appScript = fs.readFileSync('app/static/script.js', 'utf8');
    const settings = appScript.slice(appScript.indexOf('function settingsHTML()'), appScript.indexOf('function loadScoreIconRanges()'));
    const appStyle = fs.readFileSync('app/static/style.css', 'utf8');
    assert.match(settings, /class="settings-page"/);
    assert.match(settings, /function scoreIconRangesHTML/);
    assert.match(settings, /function scoreIconPickerHTML/);
    assert.doesNotMatch(settings, /openModal\(/);
    assert.match(appScript, /view === 'settings' \? settingsHTML\(\)/);
    for (const match of appStyle.matchAll(/\.settings-page[^{}]*\{([^}]*)\}/g)) {
      assert.doesNotMatch(match[1], /\b(?:max-height|overflow)\s*:/);
    }
  });

  await check('Landscape phones keep checkout text, avatars and stats in compact cards', () => {
    const appStyle = fs.readFileSync('app/static/style.css', 'utf8');
    const start = appStyle.lastIndexOf('@media(max-width:900px) and (orientation:landscape){');
    const end = appStyle.indexOf('\n}', start);
    const rules = appStyle.slice(start, end);
    assert.match(rules, /\.tv\.game-active \.game-sidebar \.checkout-board\{display:none\}/);
    assert.match(rules, /\.tv\.game-active \.players-grid\.mobile-player-grid \.player-top \.avatar\{display:inline-grid/);
    assert.match(rules, /\.tv\.game-active \.players-grid\.mobile-player-grid \.player-score-icon,\s*\.tv\.tv-results \.players-grid\.mobile-player-grid \.player-score-icon\{font-size:\.5em\}/);
    assert.match(rules, /\.tv\.game-active \.players-grid\.mobile-player-grid \.player-bottom,\s*\.tv\.tv-results \.players-grid\.mobile-player-grid \.player-bottom\{\s*display:grid;grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/);
  });

  await check('Score emoji animation starts at the latest chart icon', () => {
    const appScript = fs.readFileSync('app/static/script.js', 'utf8');
    const animation = appScript.slice(appScript.indexOf('function flyScoreEmojis('), appScript.indexOf('function react('));
    assert.match(animation, /player-score-column:last-child \.player-score-icon/);
    assert.match(animation, /const rect=icon\.getBoundingClientRect\(\)/);
    assert.doesNotMatch(animation, /querySelector\('\.avatar'\)/);
  });

  await check('Both entry points honour the saved previous version', () => {
    const appStartup = fs.readFileSync('app/index.html', 'utf8').match(/<script>\s*([\s\S]*?)<\/script>/)[1];
    for (const [script, legacyUrl] of [[startup, 'legacy/'], [appStartup, '../legacy/']]) {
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
  await check('The main worker caches the current app and removes obsolete beta caches', async () => {
    const {listeners, calls} = workerFixture(['darts-cache-old', 'darts-beta-cache-old', 'other']);
    await dispatch(listeners.install);
    assert.equal(calls.skipped, 1);
    assert.ok(calls.added.includes('/'));
    assert.ok(calls.added.includes('/legacy/'));
    assert.ok(calls.added.includes('/app/static/script.js'));
    assert.ok(calls.added.includes('/app/static/score-icons.js'));
    await dispatch(listeners.activate);
    assert.deepEqual(calls.deleted, ['darts-cache-old', 'darts-beta-cache-old']);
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
