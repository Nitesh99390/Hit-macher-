import { DIALOGUE, DIALOGUE_MS } from './config.js';
import { STATE } from './game.js';

const countFormat = new Intl.NumberFormat('en-IN'); // 1,00,000 style grouping

export function createUI() {
  const byId = (id) => document.getElementById(id);
  const el = {
    loader: byId('loader'),
    loaderText: byId('loaderText'),
    loaderBar: byId('loaderBar'),
    loaderFill: byId('loaderFill'),
    loaderError: byId('loaderError'),
    loaderErrorText: byId('loaderErrorText'),
    retryBtn: byId('retryBtn'),
    menu: byId('menu'),
    bubble: byId('bubble'),
    playBtn: byId('playBtn'),
    scoreboard: byId('scoreboard'),
    killCount: byId('killCount'),
    pauseBtn: byId('pauseBtn'),
    fullscreenBtn: byId('fullscreenBtn'),
    hint: byId('hint'),
    pauseScreen: byId('pauseScreen'),
    resumeBtn: byId('resumeBtn'),
    pauseMenuBtn: byId('pauseMenuBtn'),
    apology: byId('apology'),
    continueBtn: byId('continueBtn'),
    forgiveBtn: byId('forgiveBtn'),
  };

  let dialogueIndex = 0;
  let dialogueTimer = null;
  let hintShown = false;

  // ---- Menu speech bubble ---------------------------------------------------

  function sayNextLine() {
    el.bubble.textContent = DIALOGUE[dialogueIndex];
    el.bubble.dataset.side = dialogueIndex % 2 === 0 ? 'right' : 'left';
    dialogueIndex = (dialogueIndex + 1) % DIALOGUE.length;
    // Restart the pop-in animation for each new line.
    el.bubble.classList.remove('is-popping');
    void el.bubble.offsetWidth;
    el.bubble.classList.add('is-popping');
  }

  function startDialogue() {
    stopDialogue();
    sayNextLine();
    dialogueTimer = setInterval(sayNextLine, DIALOGUE_MS);
  }

  function stopDialogue() {
    if (dialogueTimer !== null) {
      clearInterval(dialogueTimer);
      dialogueTimer = null;
    }
  }

  // ---- Screens and HUD ------------------------------------------------------

  // `focus` moves focus into the new screen. Only do that for keyboard players,
  // or a mouse or touch player would see a focus ring they never asked for.
  function setScreen(state, { focus = false } = {}) {
    const overlays = [
      [STATE.MENU, el.menu],
      [STATE.PAUSED, el.pauseScreen],
      [STATE.APOLOGY, el.apology],
    ];
    for (const [name, node] of overlays) node.hidden = name !== state;

    const playing = state === STATE.PLAYING;
    el.pauseBtn.hidden = !playing;
    el.fullscreenBtn.hidden = !playing;
    el.scoreboard.hidden = state === STATE.MENU;
    if (!playing) setHint(false);

    if (state === STATE.MENU) startDialogue();
    else stopDialogue();

    const focusTarget = {
      [STATE.MENU]: el.playBtn,
      [STATE.PAUSED]: el.resumeBtn,
      [STATE.APOLOGY]: el.continueBtn,
    }[state];
    if (focus) focusTarget?.focus({ preventScroll: true });
  }

  function setKills(total) {
    el.killCount.textContent = countFormat.format(total);
  }

  function setHint(visible) {
    if (visible === hintShown) return;
    hintShown = visible;
    el.hint.classList.toggle('is-visible', visible);
  }

  function setFullscreen(on) {
    el.fullscreenBtn.classList.toggle('is-fullscreen', on);
    el.fullscreenBtn.setAttribute('aria-label', on ? 'Exit fullscreen' : 'Enter fullscreen');
  }

  // ---- Loader ---------------------------------------------------------------

  function resetLoader() {
    el.loader.classList.remove('is-done');
    el.loaderText.hidden = false;
    el.loaderError.hidden = true;
    setProgress(0);
  }

  function setProgress(ratio) {
    const percent = Math.round(Math.min(1, Math.max(0, ratio)) * 100);
    el.loaderFill.style.width = `${percent}%`;
    el.loaderBar.setAttribute('aria-valuenow', String(percent));
  }

  function hideLoader() {
    el.loader.classList.add('is-done');
  }

  function showLoadError(message) {
    el.loaderText.hidden = true;
    el.loaderErrorText.textContent = message;
    el.loaderError.hidden = false;
  }

  // ---- Wiring ---------------------------------------------------------------

  // Pointer clicks drop focus from the button afterwards. Otherwise a later
  // Space press (meant for firing) would click the focused button again.
  function bind(handlers) {
    const on = (node, handler) =>
      node.addEventListener('click', (event) => {
        if (event.detail > 0) node.blur();
        handler();
      });

    on(el.playBtn, handlers.play);
    on(el.pauseBtn, handlers.pause);
    on(el.fullscreenBtn, handlers.fullscreen);
    on(el.resumeBtn, handlers.resume);
    on(el.pauseMenuBtn, handlers.menu);
    on(el.continueBtn, handlers.continueGame);
    on(el.forgiveBtn, handlers.forgive);
    on(el.retryBtn, handlers.retry);
  }

  return {
    bind,
    setScreen,
    setKills,
    setHint,
    setFullscreen,
    setProgress,
    resetLoader,
    hideLoader,
    showLoadError,
  };
}
