/* "10 words a day".
 *
 * The 300 words are sorted once by reading difficulty. A day's set is the
 * next words the child doesn't know yet, in that order — never a random pick
 * keyed to the date — so a missed day simply continues where the child left
 * off. A set that wasn't finished is resumed before a new one starts, and a
 * word the child missed comes back at the start of the next set. Only words
 * the child can already read (letters, niqqud and rules marked as learned)
 * are offered; the rest wait their turn. */
(() => {
  "use strict";

  const Aleph = window.Aleph;
  const D = Aleph.data;
  const S = Aleph.store;

  const PER_DAY = 10;
  const MAX_REVIEW = 4; // missed words that return at the start of a set
  const LEVEL_SIZE = 30;

  // Niqqud in the order the programme teaches it.
  const NQ_STAGE = { kamatz: 1, patach: 1, hiriq: 2, holam: 3, segol: 4, tsere: 4, shuruk: 5, kubutz: 5, shva: 6, hataf: 7 };

  function analyse(w) {
    const parts = w.split(" ").map(D.parseWord);
    const niqqud = [...new Set(parts.flatMap((x) => x.niqqud))];
    const letters = [...new Set(parts.flatMap((x) => x.letters))];
    return {
      parts,
      stage: Math.max(1, ...niqqud.map((n) => NQ_STAGE[n] || 1)),
      silentEnd: parts.some((x) => x.silentEnd),
      soft: parts.some((x) => x.soft),
      genuva: parts.some((x) => x.genuva),
      finals: letters.some((c) => D.LETTER[c] && D.LETTER[c].finalOf),
      letterCount: [...D.stripNiqqud(w).replace(/ /g, "")].length,
      vowelCount: (w.match(/[ְ-ֻ]/g) || []).length,
      words: parts.length,
    };
  }

  // Lower is easier: the niqqud stage first, then reading rules, then length.
  function difficulty(a) {
    return (
      a.stage * 100 +
      (a.silentEnd ? 25 : 0) +
      (a.soft ? 25 : 0) +
      (a.genuva ? 35 : 0) +
      (a.finals ? 10 : 0) +
      (a.words - 1) * 60 +
      a.letterCount * 4 +
      a.vowelCount * 3
    );
  }

  const LIST = D.DAILY_WORDS.map((x, i) => Object.assign({}, x, { info: analyse(x.w), order: i }))
    .map((x) => Object.assign(x, { score: difficulty(x.info) }))
    .sort((a, b) => a.score - b.score || a.order - b.order)
    .map((x, i) => Object.assign(x, { rank: i, level: Math.floor(i / LEVEL_SIZE) + 1 }));
  const BY_WORD = Object.fromEntries(LIST.map((x) => [x.w, x]));

  function state(p) {
    if (!p.daily) p.daily = { known: {}, review: [], current: null, history: [] };
    return p.daily;
  }

  function canRead(p, item) {
    return item.info.parts.every((x) => S.readable(p, x));
  }

  // Today's set: an unfinished set first; otherwise review words, then the next new ones in order.
  function today(p) {
    const st = state(p);
    const day = S.dayKey();
    if (st.current && (!st.current.done || st.current.date === day)) return st.current;
    const review = st.review.filter((w) => BY_WORD[w] && canRead(p, BY_WORD[w])).slice(0, MAX_REVIEW);
    const fresh = LIST.filter((x) => !st.known[x.w] && !review.includes(x.w) && canRead(p, x))
      .slice(0, PER_DAY - review.length)
      .map((x) => x.w);
    const words = review.concat(fresh);
    if (!words.length) return null;
    st.current = { date: day, words, review, step: 0, done: false, results: {} };
    S.save();
    return st.current;
  }

  function setStep(p, step) {
    state(p).current.step = step;
    S.save();
  }

  // results: word → true if found on the first try in "where is it written?".
  function finish(p, results) {
    const st = state(p);
    const cur = st.current;
    const day = S.dayKey();
    Object.entries(results).forEach(([w, ok]) => {
      if (ok) {
        st.known[w] = day;
        st.review = st.review.filter((x) => x !== w);
      } else if (!st.review.includes(w)) {
        st.review.push(w);
      }
    });
    cur.done = true;
    cur.date = day;
    cur.results = results;
    st.history = st.history.concat({ date: day, words: cur.words.length, correct: Object.values(results).filter(Boolean).length }).slice(-60);
    S.save();
  }

  // Two words that sound alike must never be offered side by side.
  const SOUND = { "ַ": "a", "ָ": "a", "ֲ": "a", "ֶ": "e", "ֵ": "e", "ֱ": "e", "ִ": "i", "ֹ": "o", "ֺ": "o", "ֳ": "o", "ֻ": "u" };
  const LETTER_SOUND = { ט: "ת", כ: "ק", ס: "ש", ע: "א", ך: "כ", ם: "מ", ן: "נ", ף: "פ", ץ: "צ" };
  function soundKey(w) {
    let k = "";
    for (const c of w) {
      if (/[א-ת]/.test(c)) k += LETTER_SOUND[c] || c;
      else if (SOUND[c]) k += SOUND[c];
    }
    return k.replace(/[אהוי]/g, "");
  }

  // Choices for "where is it written?": the word and two others from today's set (or nearby in the list).
  function choices(p, word, set) {
    const key = soundKey(word);
    const near = LIST.slice(Math.max(0, BY_WORD[word].rank - 15), BY_WORD[word].rank + 15).map((x) => x.w).filter((w) => canRead(p, BY_WORD[w]));
    const pool = [...new Set(set.concat(near))].filter((w) => w !== word && soundKey(w) !== key);
    const picked = pool.sort(() => Math.random() - 0.5).slice(0, 2);
    return [word].concat(picked).sort(() => Math.random() - 0.5);
  }

  function stats(p) {
    const st = state(p);
    const known = Object.keys(st.known).length;
    const next = LIST.find((x) => !st.known[x.w]);
    const readableLeft = LIST.filter((x) => !st.known[x.w] && canRead(p, x)).length;
    return {
      known,
      total: LIST.length,
      review: st.review.length,
      level: next ? next.level : LIST[LIST.length - 1].level,
      levels: Math.ceil(LIST.length / LEVEL_SIZE),
      readableLeft,
      days: st.history.length,
      doneToday: !!(st.current && st.current.done && st.current.date === S.dayKey()),
    };
  }

  function reset(p) {
    p.daily = null;
    state(p);
    S.save();
  }

  Aleph.daily = { LIST, BY_WORD, PER_DAY, today, setStep, finish, choices, stats, reset, soundKey };
})();
