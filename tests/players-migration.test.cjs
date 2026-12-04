const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const G = require('../beta/static/game.js');

const source = fs.readFileSync('beta/static/script.js', 'utf8');
const initialization = source.slice(source.indexOf("  const savedPlayersKey ="), source.indexOf("  let view = 'home'"));

function initialize(values, options = {}) {
  const data = new Map(Object.entries(values));
  const logs = [];
  const localStorage = {
    getItem: key => data.has(key) ? data.get(key) : null,
    setItem: (key, value) => {
      if ((options.failWrites || []).includes(key)) throw new Error('storage unavailable');
      data.set(key, String(value));
    }
  };
  const storage = {
    getItem: key => localStorage.getItem(key),
    setItem: (key, value) => {
      try { localStorage.setItem(key, value); return true; } catch (_) { return false; }
    }
  };
  const context = {
    G, localStorage, storage, game: options.game || null, gameWasMigrated: !!options.gameWasMigrated,
    console: {error: (...args) => logs.push(args)}
  };
  vm.runInNewContext(initialization + '\nglobalThis.result = {savedPlayers, playerStorageError, legacyPlayersError};', context);
  return {data: Object.fromEntries(data), ...context.result, logs};
}

const savedKey = 'darts.players.v1';
const marker = 'darts.players.legacy-import.v1';
const existing = [{id:'existing', name:'Аня', avatar:'🦊'}, {id:'other', name:'Вера', avatar:'🐻'}];
const old = [{name:'Аня'}, {name:'Борис'}, {name:'Игрок 1'}, {name:'  '}, {name:'Аня'}];
let result = initialize({[savedKey]:JSON.stringify(existing), players:JSON.stringify(old)});
assert.equal(result.legacyPlayersError, false);
assert.deepEqual(JSON.parse(JSON.stringify(result.savedPlayers)).filter(p => p.id === 'existing'), [existing[0]]);
assert.deepEqual(Array.from(result.savedPlayers, p => p.name).sort(), ['Аня','Борис','Вера'].sort());
assert.equal(result.data[marker], 'done');

const kept = result.savedPlayers.filter(p => p.name !== 'Борис');
result = initialize({...result.data, [savedKey]:JSON.stringify(kept)});
assert.equal(result.savedPlayers.some(p => p.name === 'Борис'), false);

result = initialize({[savedKey]:'[]'});
assert.equal(result.data[marker], undefined);
result = initialize({...result.data, players:JSON.stringify([{name:'Маша'}])});
assert.equal(result.savedPlayers[0].name, 'Маша');
assert.equal(result.data[marker], 'done');

const oldData = {[savedKey]:JSON.stringify(existing), players:JSON.stringify([{name:'Борис'}])};
result = initialize(oldData, {failWrites:[savedKey]});
assert.equal(result.legacyPlayersError, true);
assert.equal(result.data[marker], undefined);
assert.deepEqual(JSON.parse(JSON.stringify(result.savedPlayers)), existing);
result = initialize(result.data);
assert.equal(result.savedPlayers.filter(p => p.name === 'Борис').length, 1);
assert.equal(result.data[marker], 'done');

result = initialize(oldData, {failWrites:[marker]});
assert.equal(result.legacyPlayersError, true);
assert.equal(result.data[marker], undefined);
result = initialize(result.data);
assert.equal(result.savedPlayers.filter(p => p.name === 'Борис').length, 1);

result = initialize({...oldData, players:'not-json'});
assert.equal(result.legacyPlayersError, true);
assert.equal(result.data[marker], undefined);
assert.equal(result.data[savedKey], oldData[savedKey]);

result = initialize({...oldData, [savedKey]:'not-json'});
assert.equal(result.playerStorageError, true);
assert.equal(result.data[marker], undefined);
assert.equal(result.data[savedKey], 'not-json');

const game = G.create('x01', 501, [{name:'Аня'}, {name:'Борис'}]);
result = initialize(oldData, {game, gameWasMigrated:true});
assert.equal(game.players[0].profileId, 'existing');
assert.equal(game.players[1].profileId, result.savedPlayers.find(p => p.name === 'Борис').id);

const namesakes = G.create('x01', 501, [{name:'Аня'}, {name:'Аня'}]);
namesakes.players[0].profileId = 'existing';
result = initialize({...oldData, players:JSON.stringify([{name:'Аня'}, {name:'Аня'}])}, {game:namesakes, gameWasMigrated:true});
assert.equal(namesakes.players[1].profileId, undefined);
assert.equal(result.savedPlayers.filter(p => p.name === 'Аня').length, 1);

const initialNamesakes = G.create('x01', 501, [{name:'Аня'}, {name:'Аня'}]);
result = initialize({players:JSON.stringify([{name:'Аня'}, {name:'Аня'}])}, {game:initialNamesakes, gameWasMigrated:true});
assert.equal(result.savedPlayers.filter(p => p.name === 'Аня').length, 1);
assert.ok(initialNamesakes.players[0].profileId);
assert.equal(initialNamesakes.players[1].profileId, undefined);

console.log('Player migration checks passed');
