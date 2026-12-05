/* Score-icon settings and range validation, shared with the Node regression tests. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.DartsScoreIcons = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const MAX_SCORE = 180;
  const DEFAULT_RANGES = [
    { min:0, max:9, emoji:'💩' },
    { min:10, max:17, emoji:'👨‍🦽' },
    { min:18, max:25, emoji:'🫎' },
    { min:60, max:68, emoji:'💪' },
    { min:69, max:69, emoji:'🫦' },
    { min:70, max:99, emoji:'💪' },
    { min:100, max:139, emoji:'😎' },
    { min:140, max:180, emoji:'👑' }
  ];
  const EMOJI_PRESETS = ['💩','👨‍🦽','🫎','🫦','💪','😎','👑','🤡','🐸','🦄','🙈','🍌','🤪','🥴','👻','🫠','🤖','🐙','🧌','🥸','💯','🎯','🏆','🔥','⚡','💥','🤯','🥳','😈','👽','🐵','🐔','🦆','🐼','🦖','🐢','🦀','🪿','🍕','🌮','🍉','🧀','💸','🚀','🧨','🧹','🥇','🥈','🫡','😹','😂'];
  function defaults() {
    return DEFAULT_RANGES.map(range => ({ ...range }));
  }
  function normalize(ranges) {
    if (!Array.isArray(ranges) || ranges.length > MAX_SCORE + 1) throw new Error('Не удалось прочитать список диапазонов.');
    const normalized = ranges.map(range => {
      if (!range || !Number.isInteger(range.min) || !Number.isInteger(range.max) ||
          range.min < 0 || range.max > MAX_SCORE || range.min > range.max) {
        throw new Error('Укажите целые границы от 0 до 180, причём начало диапазона не должно быть больше конца.');
      }
      if (typeof range.emoji !== 'string' || range.emoji.length > 24) {
        throw new Error('Для значка используйте эмодзи длиной до 24 символов.');
      }
      return { min:range.min, max:range.max, emoji:range.emoji.trim() };
    }).sort((a, b) => a.min - b.min);
    for (let index = 1; index < normalized.length; index++) {
      if (normalized[index].min <= normalized[index - 1].max) {
        throw new Error('Диапазоны не должны пересекаться.');
      }
    }
    return normalized;
  }
  function iconFor(score, ranges) {
    if (!Number.isInteger(score) || score < 0 || score > MAX_SCORE) return '';
    const range = ranges.find(item => score >= item.min && score <= item.max);
    return range ? range.emoji : '';
  }
  function nextRange(ranges) {
    let min = 0;
    for (const range of normalize(ranges)) {
      if (range.min > min) return { min, max:range.min - 1 };
      min = range.max + 1;
    }
    return min <= MAX_SCORE ? { min, max:MAX_SCORE } : null;
  }
  return { defaults, EMOJI_PRESETS, normalize, iconFor, nextRange };
});
