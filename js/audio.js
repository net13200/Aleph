/* Audio for Aleph.
 *
 * Speech: every segment is { key, text }. The texts are played as one sentence
 * from the recorded voice (js/voice.js + js/player.js, made by tools/voice/,
 * loaded through js/voice-bridge.js). The device's own voice speaks only when
 * the recordings have not arrived yet; when nothing can be heard at all, the
 * text is shown as a caption. The child's name has no recording, so it is not
 * spoken (it is on the screen).
 * Sound effects are synthesized with WebAudio so nothing needs downloading. */
(() => {
  "use strict";

  const Aleph = (window.Aleph = window.Aleph || {});

  let ctx = null;

  // js/voice-bridge.js is a module and arrives after the classic scripts.
  const voiceReady = new Promise((resolve) => {
    if (Aleph.voice) resolve();
    else document.addEventListener("aleph-voice-ready", resolve, { once: true });
  });

  let captionTimer = null;
  function caption(text) {
    let el = document.getElementById("caption");
    if (!el) {
      el = document.createElement("div");
      el.id = "caption";
      el.setAttribute("role", "status");
      document.body.appendChild(el);
    }
    el.textContent = text;
    el.classList.add("shown");
    clearTimeout(captionTimer);
    captionTimer = setTimeout(() => el.classList.remove("shown"), 1800 + text.length * 70);
  }

  function stop() {
    if (Aleph.voice) Aleph.voice.hush();
  }

  // say([{key, text}, ...]) — resolves when done, or when something newer was said.
  async function say(segments) {
    const texts = segments.filter((s) => s && s.text).map((s) => s.text);
    if (!texts.length) return;
    await voiceReady;
    const heard = await Aleph.voice.say(texts);
    if (heard === null) caption(texts.join(" "));
  }

  // ---------- Sound effects ----------
  function audioCtx() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === "suspended") ctx.resume();
    return ctx;
  }

  function tone(freq, start, dur, type = "sine", gain = 0.18) {
    const c = audioCtx();
    if (!c) return;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.value = freq;
    const t0 = c.currentTime + start;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(c.destination);
    o.start(t0);
    o.stop(t0 + dur + 0.05);
  }

  const sfx = {
    correct() {
      tone(784, 0, 0.18, "triangle");
      tone(1175, 0.1, 0.28, "triangle");
    },
    soft() {
      // A gentle, non-punishing "hmm" for a wrong answer.
      tone(330, 0, 0.22, "sine", 0.12);
      tone(294, 0.14, 0.26, "sine", 0.1);
    },
    tap() {
      tone(660, 0, 0.06, "sine", 0.08);
    },
    sticker() {
      [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.11, 0.3, "triangle", 0.15));
    },
  };

  // iPhone only lets audio start from a user gesture; call this from one.
  function unlock() {
    audioCtx();
    if (Aleph.voice) Aleph.voice.unlock();
  }

  Aleph.audio = { say, stop, sfx, unlock };
})();
