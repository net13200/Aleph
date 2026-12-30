/* Every sentence the app says must have a recording: a line without one would
 * fall back to the device's voice in the middle of the app.
 * Plays through every kind of exercise (right and wrong answers), the daily
 * words, the home and end screens, collects each text passed to the voice, and
 * checks it against voice/clips.json with the player's own find().
 *   NODE_PATH=$(npm root -g) node tests/voice-lines.cjs */
const { chromium, devices } = require("playwright");
const serve = require("./serve.cjs");

const ALL = "אבגדהוזחטיכלמנסעפצקרשתךםןףץ".split("");
const NIQQUD = ["kamatz", "patach", "hiriq", "holam", "segol", "tsere", "shuruk", "kubutz", "shva", "hataf"];
const RULES = ["ehevi", "sameSound", "dagesh", "sentences"];
const PER_TYPE = Number(process.env.PER_TYPE || 8);

function profile(grade, gender) {
  const m = { seen: 6, correct: 6, wrong: 0, streak: 6, sessions: [1, 2], types: {}, mastered: true, lastWrong: 0, introduced: true };
  const progress = {};
  ALL.forEach((c) => (progress["L:" + c] = { ...m }));
  return { version: 1, activeId: "p1", profiles: [{ id: "p1", name: "נועה", gender, grade, letters: ALL, niqqud: NIQQUD, rules: RULES, rate: 0.85,
    progress, confusions: { "ד>ר": 3, "ב>כ": 2 }, seconds: {}, stickers: [], sessions: 3, created: 0 }] };
}

async function open(browser, url, store) {
  const ctx = await browser.newContext({ ...devices["iPhone 12 Pro"], serviceWorkers: "block" });
  await ctx.addInitScript((s) => {
    localStorage.setItem("aleph.v1", JSON.stringify(s));
    window.__said = [];
  }, store);
  const page = await ctx.newPage();
  page.errors = [];
  page.on("pageerror", (e) => page.errors.push(e.message));
  await page.goto(url);
  await page.waitForFunction(() => window.Aleph && Aleph.voice);
  // Instant voice: record what is said instead of playing it.
  await page.evaluate(() => {
    Aleph.voice.say = async (t) => (window.__said.push([t].flat().join(" ")), true);
    Aleph.voice.unlock = Aleph.voice.hush = () => {};
  });
  await page.waitForSelector("#splash", { state: "detached", timeout: 15000 });
  return { ctx, page };
}

// Answers whatever is on screen until the session ends.
async function drive(page) {
  for (let step = 0; step < 400; step++) {
    await page.waitForTimeout(120);
    const s = await page.evaluate(() => ({
      end: !!document.querySelector(".end #home"),
      home: !!document.querySelector("#play"),
      next: !!document.querySelector("#next"),
      trace: !!document.querySelector(".trace-svg:not(.is-complete)"),
      tile: !!document.querySelector(".tile:not(:disabled)"),
      card: !!document.querySelector(".card:not(:disabled):not(.right)"),
    }));
    if (s.end) return page.click(".end #home");
    if (s.home) return;
    if (s.next) {
      if (await page.$("#listen")) await page.click("#listen");
      if (await page.$("#split")) await page.click("#split");
      await page.click("#next");
      continue;
    }
    if (s.trace) {
      await page.waitForTimeout(300);
      const strokes = await page.evaluate(() => {
        const svg = document.querySelector(".trace-svg");
        const m = svg.getScreenCTM();
        return [...svg.querySelectorAll(".trace-guide polyline")].map((pl) =>
          pl.getAttribute("points").split(" ").map((q) => {
            const [x, y] = q.split(",").map(Number);
            const p = svg.createSVGPoint();
            p.x = x; p.y = y;
            const r = p.matrixTransform(m);
            return [r.x, r.y];
          }));
      });
      // One slip first (says "try again"), then the strokes in order.
      await page.mouse.move(...strokes[0][0]); await page.mouse.down(); await page.mouse.move(strokes[0][0][0] + 140, strokes[0][0][1] + 200, { steps: 4 }); await page.mouse.up();
      for (const pts of strokes) {
        await page.mouse.move(...pts[0]); await page.mouse.down();
        for (const q of pts) await page.mouse.move(q[0], q[1], { steps: 2 });
        await page.mouse.up();
      }
      await page.waitForTimeout(500);
      continue;
    }
    if (s.tile) {
      // A wrong tile first; after two misses the app highlights the right one.
      await page.evaluate(() => { const t = document.querySelector(".tile.reveal:not(:disabled)") || document.querySelector(".tile:not(:disabled)"); t && t.click(); });
      await page.waitForTimeout(150);
      continue;
    }
    if (s.card) {
      await page.evaluate(() => { const c = document.querySelector(".card:not(:disabled):not(.right)"); c && c.click(); });
      await page.waitForTimeout(250);
      continue;
    }
  }
  const where = await page.evaluate(() => (document.querySelector(".stage") || document.getElementById("app")).className);
  await page.screenshot({ path: require("node:path").join(require("node:os").tmpdir(), "voice-lines-stuck.png") });
  throw new Error("session did not end, stuck on: " + where);
}

async function runTasks(page, tasks) {
  for (let i = 0; i < tasks.length; i += 20) {
    await page.evaluate((t) => { Aleph.store.planSession = () => t; }, tasks.slice(i, i + 20));
    await page.click("#play");
    await drive(page);
  }
}

(async () => {
  const srv = await serve();
  const browser = await chromium.launch();
  const said = new Set();
  const errors = [];
  for (const [grade, gender] of [["א", "f"], ["ב", "m"]]) {
    const { ctx, page } = await open(browser, srv.url, profile(grade, gender));
    await page.click("#guide");
    await page.click("#stickers"); await page.waitForTimeout(200);
    await page.evaluate(() => document.querySelector(".sticker") && document.querySelector(".sticker").click());
    await page.click("#back");
    const tasks = await page.evaluate((per) => {
      const p = Aleph.store.profile(), S = Aleph.store;
      const byType = {};
      for (const id of S.candidateItems(p)) {
        const types = S.typesFor(p, id).concat(id.startsWith("L:") ? ["intro"] : id.startsWith("S:") ? ["introNq"] : []);
        for (const type of types) (byType[type] = byType[type] || []).push({ id, type });
      }
      const out = [];
      for (const list of Object.values(byType)) out.push(...list.sort(() => Math.random() - 0.5).slice(0, per));
      return out.sort(() => Math.random() - 0.5);
    }, PER_TYPE);
    console.log(`grade ${grade}: ${tasks.length} exercises of ${new Set(tasks.map((t) => t.type)).size} kinds`);
    await runTasks(page, tasks);
    // Daily words: read the set, then find each word.
    await page.click("#daily");
    await drive(page);
    (await page.evaluate(() => window.__said)).forEach((t) => said.add(t));
    errors.push(...page.errors);
    await ctx.close();
  }
  // Check every text against the clips, with the player's own matching.
  const { ctx, page } = await open(browser, srv.url, profile("א", "m"));
  const missing = await page.evaluate(async (texts) => {
    const { find } = await import("./js/voice.js");
    const { clips } = await (await fetch("voice/clips.json")).json();
    return texts.filter((t) => !find(clips, t));
  }, [...said]);
  await ctx.close();
  await browser.close();
  srv.close();
  console.log(`${said.size} different sentences said`);
  if (errors.length) console.error("page errors:\n  " + errors.join("\n  "));
  if (missing.length) console.error("no recording for:\n  " + missing.join("\n  "));
  if (errors.length || missing.length) process.exit(1);
  console.log("every sentence has a recording");
})();
