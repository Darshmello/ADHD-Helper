// @ts-check
/**
 * @file Kill confirmation cue — visual flash + short audio tick.
 * One export. Keeps dopamine feedback immediate without decorative animation.
 */

/** @type {AudioContext | null} */
let audioCtx = null;

const MIN_HOLD_MS = 80;

/**
 * Returns true when a pointer interaction lasted at least MIN_HOLD_MS.
 * @param {number} downAt  performance.now() at pointerdown
 * @returns {boolean}
 */
export function heldLongEnough(downAt) {
  return performance.now() - downAt >= MIN_HOLD_MS;
}

/** Minimum hold duration in ms (for tests / UI copy). */
export const MIN_HOLD_MS_REF = MIN_HOLD_MS;

/**
 * Play the Kill confirmation cue on the given root element.
 * @param {HTMLElement} [root]
 */
export function playKillCue(root) {
  flash(root ?? document.body);
  playTick();
}

/**
 * @param {HTMLElement} el
 */
function flash(el) {
  el.classList.add('kill-cue-flash');
  window.setTimeout(() => el.classList.remove('kill-cue-flash'), 120);
}

function playTick() {
  try {
    const Ctx =
      globalThis.AudioContext ??
      /** @type {typeof AudioContext | undefined} */ (
        /** @type {Record<string, unknown>} */ (globalThis).webkitAudioContext
      );
    if (!Ctx) return;
    if (!audioCtx) audioCtx = new Ctx();
    if (audioCtx.state === 'suspended') void audioCtx.resume();

    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'sine';
    osc.frequency.value = 880;
    gain.gain.value = 0.08;
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + 0.06);
  } catch {
    // Audio is optional; visual cue still fires.
  }
}
