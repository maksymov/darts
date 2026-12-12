const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync('app/static/script.js', 'utf8');
const commandCode = source.slice(source.indexOf('  function remoteCommand('), source.indexOf('  function persist()'));
const playerCode = source.slice(source.indexOf('  function rememberPlayer('), source.indexOf('  function idleComment('));

function fixture() {
  const context = {
    G: {AVATARS:['🎯','🦊']},
    view:'home', game:null, draft:{mode:'x01',total:501,players:[]},
    savedPlayers:[], playerIdSequence:0, remoteError:'', revision:1, finished:false,
    isDefaultName:name => /^Игрок \d+$/i.test(name.trim()),
    render() {}, persist:() => true, handleAction() { throw new Error('Unexpected action'); }
  };
  context.newSavedPlayer = p => {
    const saved = {id:'s' + context.playerIdSequence++, name:p.name, avatar:p.avatar};
    context.savedPlayers.unshift(saved);
    return saved;
  };
  context.savePlayers = () => {
    if (context.failStorage) context.remoteError = 'Не удалось сохранить список игроков.';
    return !context.failStorage;
  };
  context.remoteState = () => ({
    revision:context.revision, blocked:false, confirmStart:false, available:[],
    finished:context.finished, canContinue:false
  });
  context.remoteSend = result => { context.result = result; };
  vm.runInNewContext(commandCode + playerCode, context);
  context.send = (action, value, revision=context.revision) => {
    context.remoteCommand({action,value,revision});
    return context.result.error;
  };
  return context;
}

const app = fixture();
for (const value of ['0','10000','-1','1.5','',null]) {
  assert.ok(app.send('custom-total', value));
  assert.equal(app.draft.total, 501);
}
for (const value of ['1','9999','777']) {
  assert.equal(app.send('custom-total', value), '');
  assert.equal(app.draft.total, Number(value));
}
assert.ok(app.send('custom-total', '301', 0));
assert.equal(app.draft.total, 777);

for (const value of [null,{name:' ',avatar:'🎯'},{name:'x'.repeat(25),avatar:'🎯'},{name:'Аня',avatar:'invalid'}]) {
  assert.ok(app.send('add-player', value));
  assert.equal(app.draft.players.length, 0);
}
assert.equal(app.send('add-player', {name:' Аня ',avatar:'🦊'}), '');
assert.equal(app.draft.players[0].name, 'Аня');
assert.equal(app.savedPlayers[0].id, app.draft.players[0].profileId);

app.failStorage = true;
assert.ok(app.send('add-player', {name:'Борис',avatar:'🎯'}));
assert.equal(app.draft.players.length, 1);
assert.equal(app.savedPlayers.length, 1);

app.failStorage = false;
app.view = 'game';
app.game = {players:[{id:'p0'}],turns:[]};
assert.equal(app.send('add-player', {name:'Вера',avatar:'🎯'}), '');
assert.equal(app.game.players[1].name, 'Вера');
assert.notEqual(app.game.players[1].id, 'p0');
app.finished = true;
assert.ok(app.send('add-player', {name:'Глеб',avatar:'🎯'}));
assert.equal(app.game.players.length, 2);

console.log('Remote setup checks passed');
