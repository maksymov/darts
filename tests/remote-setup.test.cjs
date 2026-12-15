const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync('app/static/script.js', 'utf8');
const commandCode = source.slice(source.indexOf('  function remoteCommand('), source.indexOf('  function persist()'));
const playerCode = source.slice(source.indexOf('  function rememberPlayer('), source.indexOf('  function idleComment('));

function fixture() {
  const context = {
    G: {AVATARS:['🎯','🦊']},
    view:'home', game:null, draft:{mode:'x01',total:501,lives:10,players:[]},
    savedPlayers:[], playerIdSequence:0, remoteError:'', revision:1, finished:false,
    isDefaultName:name => /^Игрок \d+$/i.test(name.trim()),
    x01StartTotalKey:'x01-start',survivalLivesKey:'survival-lives',
    survivalThrowsKey:'survival-throws',survivalThrowsPerTurn:3,
    survivalRuleKeys:{eliminationLife:'elimination',ownSectorLife:'own-sector'},
    survivalRules:{eliminationLife:false,ownSectorLife:false},
    storage:{setItem(key,value){context.savedSetting=[key,value];return true;}},
    render() {}, toast() {}, persist:() => true, handleAction({dataset}) { context.handled=dataset; }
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
  context.randomSurvivalSector = players => {
    const assigned = new Set(players.map(player=>player.sector));
    return Array.from({length:20},(_,i)=>i+1).find(sector=>!assigned.has(sector)) || 1;
  };
  context.remoteState = () => ({
    revision:context.revision, blocked:false, available:[],
    finished:context.finished, canContinue:false
  });
  context.remoteSend = result => { context.result = result; };
  vm.runInNewContext(commandCode + playerCode, context);
  context.send = (action, value, revision=context.revision, index) => {
    context.remoteCommand({action,value,revision,index});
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

assert.equal(app.send('mode','x01:301'),'');
assert.equal(app.handled.action,'remote-start-mode');
assert.equal(app.handled.value,'x01');
assert.equal(app.handled.total,'301');
assert.equal(app.send('x01-total','301'),'');
assert.deepEqual(app.savedSetting,['x01-start','301']);
assert.equal(app.send('custom-lives','16'),'');
assert.equal(app.draft.lives,16);
assert.deepEqual(app.savedSetting,['survival-lives','16']);
assert.equal(app.send('remote-start-mode','survival:16'),'');
assert.equal(app.handled.action,'remote-start-mode');
assert.equal(app.handled.value,'survival');
assert.ok(app.send('survival-throws','4'));
assert.equal(app.send('survival-throws','2'),'');
assert.equal(app.survivalThrowsPerTurn,2);
assert.equal(app.send('survival-rule','eliminationLife'),'');
assert.equal(app.survivalRules.eliminationLife,true);
assert.deepEqual(app.savedSetting,['elimination','true']);
assert.equal(app.send('survival-rule','ownSectorLife'),'');
assert.equal(app.survivalRules.ownSectorLife,true);
assert.ok(app.send('survival-rule','toString'));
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

app.finished = false;
app.game = {mode:'survival',players:[{id:'p0'}],turns:[{playerId:'p0',kind:'hit',score:7,multiplier:2}]};
app.G.edit = (game,index,score,kind) => { app.edit = {index,score,kind}; };
assert.equal(app.send('edit-score','12',app.revision,0),'');
assert.equal(app.edit.score,12);
assert.equal(app.edit.kind,'hit');

const remoteSource=fs.readFileSync('remote/remote.js','utf8');
const setupCode=remoteSource.slice(remoteSource.indexOf('  function modeSetupHTML('),remoteSource.indexOf('  function render()'));
const remoteContext={
  state:{survivalThrowsPerTurn:3,survivalRules:{eliminationLife:true,ownSectorLife:false}},
  inputFormHTML:()=>'',button:(action,text,value,extra)=>`<button data-action="${action}" data-value="${value}" ${extra||''}>${text}</button>`
};
vm.runInNewContext(setupCode,remoteContext);
const setup=remoteContext.modeSetupHTML('survival',{lives:10},true);
assert.match(setup,/data-value="eliminationLife"[^>]*aria-pressed="true"/);
assert.match(setup,/data-value="ownSectorLife"[^>]*aria-pressed="false"/);

console.log('Remote setup checks passed');
