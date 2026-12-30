/* The recorded voice really plays, in Chromium and in WebKit (Safari):
 *   - a line plays after the first tap, from the recordings (not the device voice)
 *   - a new line stops the one before it
 *   - it speaks offline, from the cached packs
 *   - listen.html always reads the newest list of clips
 *   NODE_PATH=$(npm root -g) node tests/voice-play.cjs */
const pw = require("playwright");
const serve = require("./serve.cjs");

const store = { version: 1, activeId: "p1", profiles: [{ id: "p1", name: "דן", gender: "m", grade: "א", letters: ["ש", "ל", "מ", "ר", "ד"],
  niqqud: ["kamatz"], rules: [], rate: 0.85, progress: {}, confusions: {}, seconds: {}, stickers: [], sessions: 0, created: 0 }] };

// The home screen greets the child; let that finish so it does not cut the test's line short.
async function quiet(page) {
  await page.waitForTimeout(800);
  await page.evaluate(() => Aleph.voice.hush());
}

async function check(name) {
  const srv = await serve();
  // A persistent profile, as on a phone: WebKit's temporary sessions lose the voice cache on navigation.
  const dir = require("node:fs").mkdtempSync(require("node:path").join(require("node:os").tmpdir(), "aleph-voice-"));
  const ctx = await pw[name].launchPersistentContext(dir, { viewport: { width: 390, height: 844 } });
  await ctx.addInitScript((s) => {
    if (!localStorage.getItem("aleph.v1")) localStorage.setItem("aleph.v1", JSON.stringify(s));
    // The device's voice must not be used while recordings are there.
    window.__device = [];
    if (window.speechSynthesis) window.speechSynthesis.speak = (u) => window.__device.push(u.text);
    window.__played = 0;
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      if (this.src.startsWith("blob:")) window.__played++;
      return play.call(this);
    };
  }, store);
  const page = ctx.pages()[0] || (await ctx.newPage());
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const ok = [];
  const expect = (what, cond) => (cond ? ok.push(what) : errors.push("FAILED: " + what));

  await page.goto(srv.url);
  await page.waitForFunction(() => window.Aleph && Aleph.voice);
  await page.click("#splash").catch(() => {});
  await page.waitForSelector("#play");
  await page.click("#play"); // the first tap unlocks sound
  await page.click(".topbar #exit");
  await quiet(page);
  const first = await page.evaluate(() => Aleph.voice.say(["כׇּל הַכָּבוֹד!"]));
  expect("a line plays after the first tap", first === true && (await page.evaluate(() => window.__played)) > 0);

  const both = await page.evaluate(async () => {
    const a = Aleph.voice.say(["אֵיפֹה הָאוֹת", "דָּלֶת"]);
    await new Promise((r) => setTimeout(r, 300));
    const b = Aleph.voice.say(["מְצֻיָּן!"]);
    return [await a, await b];
  });
  expect("a new line stops the one before it", both[0] === false && both[1] === true);
  expect("the device voice was not used", (await page.evaluate(() => window.__device.length)) === 0);

  // listen.html must ask the site for the newest list, past the offline copy.
  const asked = [];
  page.on("request", (r) => r.url().includes("clips.json?now") && asked.push(r.url()));
  await page.goto(srv.url + "listen.html");
  await page.waitForSelector(".line", { state: "attached", timeout: 20000 });
  const lines = await page.$$eval(".line", (x) => x.length);
  const total = await page.evaluate(async () => Object.keys((await (await fetch("voice/clips.json?now", { cache: "no-cache" })).json()).clips).length);
  expect(`listen.html lists all ${total} clips from the newest list`, asked.length > 0 && lines === total);

  // Bring every pack into the offline cache, wait for the service worker, then go offline.
  await page.goto(srv.url);
  await page.waitForFunction(() => window.Aleph && Aleph.voice);
  await page.evaluate(async () => {
    const { load } = await import("./js/voice.js");
    await load();
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  srv.close(); // offline: from here on only the phone's own caches answer
  await page.reload();
  await page.waitForFunction(() => window.Aleph && Aleph.voice);
  await page.click("#splash").catch(() => {});
  await page.waitForSelector("#play");
  await page.click("#play");
  await page.click(".topbar #exit");
  await quiet(page);
  const offline = await page.evaluate(() => Aleph.voice.say(["הַדָּג בַּמַּיִם"]));
  const device = await page.evaluate(() => window.__device);
  expect("it speaks offline, from the recordings", offline === true && device.length === 0);

  await ctx.close();
  console.log(`${name}:`);
  ok.forEach((x) => console.log("  ✓ " + x));
  errors.forEach((x) => console.log("  ✗ " + x));
  return errors.length === 0;
}

(async () => {
  const results = [];
  for (const name of (process.env.BROWSERS || "chromium,webkit").split(",")) results.push(await check(name));
  if (results.includes(false)) process.exit(1);
})();
