/* Everything the child can hear, as { key, text } segments. The app builds its
 * prompts from these, and tools/voice/lines.mjs reads all() so that every text
 * the app can say has a recorded clip (js/voice.js finds clips by their words). */
(() => {
  "use strict";

  const Aleph = (window.Aleph = window.Aleph || {});
  const D = Aleph.data;

  const speech = {
    phrase(name, gender) {
      const v = D.PHRASES[name];
      if (typeof v === "string") return { key: "p." + name, text: v };
      return { key: `p.${name}.${gender}`, text: v[gender] };
    },
    praise: (i) => ({ key: "p.praise." + i, text: D.PHRASES.praise[i] }),
    letter: (ch) => ({ key: "letter." + ch, text: D.LETTER[ch].name }),
    syl: (ch, sound) => ({ key: `syl.${ch}.${sound}`, text: D.syllableSpoken(ch, sound) }),
    nq: (id) => ({ key: "nq." + id, text: D.NQ[id].name }),
    sylSoft: (ch, nq) => ({ key: `sylsoft.${ch}.${D.NQ[nq].sound}`, text: D.dageshForms(ch, nq).soft.spoken }),
    sentence: (text) => ({ key: "sentence." + text, text }),
    word: (w) => ({ key: "word." + w.w, text: w.w }),
    text: (t) => ({ key: "word." + t, text: t }),
    // A letter as shown (maybe with dagesh or a sin dot) is named by its base letter.
    shown: (text) => speech.letter([...text][0]),
    // Any written syllable: a plain letter+vowel uses its syllable clip.
    part(text) {
      const p = D.parseWord(text);
      if (p.letters.length === 1 && p.niqqud.length === 1 && D.syllableText(p.letters[0], p.niqqud[0]) === text) {
        return speech.syl(p.letters[0], D.NQ[p.niqqud[0]].sound);
      }
      return { key: "part." + text, text };
    },

    // Every text the app can say, grouped as the voice packs are loaded:
    // "main" first (instructions, letters, syllables), then the rest.
    all() {
      const groups = { main: new Map(), words: new Map(), sentences: new Map(), daily: new Map() };
      const add = (group, seg) => seg && seg.text && groups[group].set(seg.text, seg);

      Object.keys(D.PHRASES).forEach((k) => {
        const v = D.PHRASES[k];
        if (Array.isArray(v)) v.forEach((_, i) => add("main", speech.praise(i)));
        else if (typeof v === "string") add("main", speech.phrase(k));
        else ["m", "f"].forEach((g) => add("main", speech.phrase(k, g)));
      });
      D.LETTERS.forEach((l) => add("main", speech.letter(l.ch)));
      D.NIQQUD.forEach((n) => add("main", speech.nq(n.id)));
      D.NIQQUD.forEach((n) => D.LETTERS.forEach((l) => D.syllableAllowed(l.ch, n.id) && add("main", speech.syl(l.ch, n.sound))));
      Object.keys(D.DAGESH_PAIRS).forEach((ch) => D.NIQQUD.forEach((n) => D.syllableAllowed(ch, n.id) && add("main", speech.sylSoft(ch, n.id))));

      D.WORDS.forEach((w) => add("words", speech.word(w)));
      D.WORDS.forEach((w) => w.parsed.ok && w.parsed.syllables.forEach((x) => add("words", speech.part(x))));
      D.EHEVI_PAIRS.flat().forEach((w) => add("words", speech.text(w)));
      D.TUNES.flat().forEach((w) => add("words", speech.text(w)));
      D.PLURALS.forEach((x) => (add("words", speech.text(x.one)), add("words", speech.text(x.many))));
      D.FAMILIES.forEach((f) => f.words.forEach((w) => add("words", speech.text(w))));
      D.PREFIXES.forEach((x) => x.forms.forEach((w) => add("words", speech.text(w))));
      // Pieces that questions and stories are put together from.
      Object.values(D.QUESTION_WORDS).forEach((w) => add("sentences", speech.text(w)));
      D.SUBJECTS.forEach((s) => add("sentences", speech.text(s.w)));
      D.PLACES.forEach((pl) => add("sentences", speech.text(pl.w)));
      D.SUBJECTS.forEach((s) => D.PLACES.forEach((pl) => add("sentences", speech.sentence(s.w + " " + pl.w))));

      (D.DAILY_WORDS || []).forEach((x) => add("daily", speech.text(x.w)));

      return Object.fromEntries(Object.entries(groups).map(([g, m]) => [g, [...m.values()]]));
    },
  };

  Aleph.speech = speech;
})();
