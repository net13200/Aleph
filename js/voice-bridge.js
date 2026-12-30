/* Connects the recorded voice (ES modules from the Hebrew voice kit) to the
 * app's classic scripts: js/audio.js waits for "aleph-voice-ready". */
import { load } from "./voice.js";
import { say, hush, unlock } from "./player.js";

const Aleph = (window.Aleph = window.Aleph || {});
Aleph.voice = { say, hush, unlock };
for (const e of ["pointerdown", "click"]) addEventListener(e, unlock, { capture: true });
document.dispatchEvent(new Event("aleph-voice-ready"));

// Bring the packs in the background once the app is up: instructions, letters and syllables first.
const start = () => setTimeout(() => load("main"), 1500);
if (document.readyState === "complete") start();
else addEventListener("load", start, { once: true });
