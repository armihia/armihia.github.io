// Never hand a line to the browser's default voice: it can be a remote service.
export function createLocalVoice(language, onChange) {
  const engine = window.speechSynthesis;
  const lang = language.toLowerCase();
  let voice, utterance, started, word, failed = false;

  function refresh() {
    const local = engine.getVoices().filter(item => item.localService === true);
    voice = local.find(item => item.lang.toLowerCase() === lang)
      || local.find(item => item.lang.toLowerCase().split("-")[0] === lang.split("-")[0]);
    onChange(Boolean(voice && !failed));
  }

  function stop() {
    if (!utterance) return;
    utterance = null;
    started = word = null;
    engine.cancel();
  }

  function speak(text) {
    stop();
    if (!voice || failed || !text || document.hidden) return;
    const line = new SpeechSynthesisUtterance(text);
    utterance = line;
    line.voice = voice;
    line.lang = voice.lang;
    line.onstart = () => {
      if (utterance === line) started = performance.now();
    };
    line.onboundary = event => {
      if (utterance === line && event.name === "word") word = performance.now();
    };
    line.onend = line.onerror = event => {
      if (utterance !== line) return;
      utterance = null;
      started = word = null;
      if (event.type === "error" && !["interrupted", "canceled"].includes(event.error)) {
        failed = true;
        onChange(false);
      }
    };
    engine.speak(line);
  }

  function mouth(now) {
    if (started == null) return 0;
    // Word boundaries are optional. Only move the mouth during actual audio.
    const elapsed = Math.max(0, now - (word ?? started));
    if (word != null) return Math.sin(Math.PI * Math.min(1, elapsed / 255));
    return Math.abs(Math.sin(elapsed * .014)) * (.62 + .34 * Math.sin(elapsed * .031));
  }

  if (engine && window.SpeechSynthesisUtterance) {
    engine.addEventListener("voiceschanged", refresh);
    refresh();
  }
  return {
    speak, stop, mouth,
    get available() { return Boolean(voice && !failed); },
    get speaking() { return started != null; },
  };
}
