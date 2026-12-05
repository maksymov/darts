const assert = require('node:assert/strict');
const S = require('../app/static/score-icons.js');

function run() {
  let count = 0;
  function check(name, fn) { fn(); count++; }

  check('Default ranges preserve the score icons, including the special 69 score', () => {
    const ranges = S.defaults();
    assert.equal(S.iconFor(0, ranges), '💩');
    assert.equal(S.iconFor(17, ranges), '👨‍🦽');
    assert.equal(S.iconFor(25, ranges), '🫎');
    assert.equal(S.iconFor(26, ranges), '');
    assert.equal(S.iconFor(68, ranges), '💪');
    assert.equal(S.iconFor(69, ranges), '🫦');
    assert.equal(S.iconFor(70, ranges), '💪');
    assert.equal(S.iconFor(100, ranges), '😎');
    assert.equal(S.iconFor(180, ranges), '👑');
    assert.equal(S.iconFor(181, ranges), '');
  });

  check('Emoji picker offers a broad unique selection including 💯', () => {
    assert.ok(S.EMOJI_PRESETS.length >= 50);
    assert.ok(S.EMOJI_PRESETS.includes('💯'));
    assert.equal(new Set(S.EMOJI_PRESETS).size, S.EMOJI_PRESETS.length);
  });

  check('Ranges sort, allow gaps and support a listed emoji or no icon', () => {
    const ranges = S.normalize([
      {min:20,max:24,emoji:' 🤡 '},
      {min:0,max:2,emoji:''}
    ]);
    assert.deepEqual(ranges, [
      {min:0,max:2,emoji:''},
      {min:20,max:24,emoji:'🤡'}
    ]);
    assert.equal(S.iconFor(22, ranges), '🤡');
    assert.equal(S.iconFor(10, ranges), '');
  });

  check('Invalid, fractional and overlapping ranges are rejected', () => {
    for (const ranges of [
      [{min:-1,max:4,emoji:'🎯'}],
      [{min:1.5,max:4,emoji:'🎯'}],
      [{min:8,max:4,emoji:'🎯'}],
      [{min:1,max:8,emoji:'🎯'},{min:8,max:10,emoji:'💥'}]
    ]) assert.throws(() => S.normalize(ranges), Error);
  });

  check('Adding a range selects the first uncovered scores and detects a full range', () => {
    assert.deepEqual(S.nextRange(S.defaults()), {min:26,max:59});
    assert.deepEqual(S.nextRange([]), {min:0,max:180});
    assert.equal(S.nextRange([{min:0,max:180,emoji:'🎯'}]), null);
  });

  console.log(`${count} score-icon checks passed`);
}

run();
