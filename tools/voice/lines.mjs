/* Every Hebrew line Aleph can say, so that each has a clip. Aleph builds its
 * sentences from data, so the lines are collected from js/speech.js (all()),
 * which runs the app's own data files here instead of a hand-written list.
 * Each entry: { key, say, pack, title, after } — as build.py and check.py expect. */
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import vm from "node:vm";
import { keyOf } from "../../js/voice.js";

const APP = new URL("../../", import.meta.url);
const SCRIPTS = ["js/data.js", "js/daily-words.js", "js/speech.js"];
const TITLES = { main: "הנחיות, אותיות וצירופים", words: "מילים", sentences: "משפטים", daily: "10 מילים ביום" };

function appSpeech() {
  const ctx = { window: {} };
  vm.createContext(ctx);
  for (const f of SCRIPTS) vm.runInContext(readFileSync(new URL(f, APP), "utf8"), ctx, { filename: f });
  return ctx.window.Aleph.speech.all();
}

export function lines() {
  const out = new Map();
  for (const [pack, segs] of Object.entries(appSpeech())) {
    for (const { text } of segs) {
      const key = keyOf(text);
      if (!key) throw new Error("empty line in " + pack);
      if (out.has(key)) continue; // the same words in two groups: one clip, in the first group
      out.set(key, { key, say: text, pack, title: TITLES[pack], after: /[.!?]$/.test(text) ? 0.22 : 0.06 });
    }
  }
  return [...out.values()];
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) console.log(JSON.stringify(lines(), null, 1));
