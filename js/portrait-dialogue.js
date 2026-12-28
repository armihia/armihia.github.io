import { formatCopy } from "./site-copy.js?v=live-portraits";
import { createLocalVoice } from "./portrait-voice.js";

// Each scene owns an array of lines. Both portraits and the companion draw
// from the same deck, even if another scene interrupts the current round.
export function createLinePicker(random = Math.random) {
  const decks = new WeakMap();
  return lines => {
    if (!Array.isArray(lines)) return "";
    let deck = decks.get(lines);
    if (!deck) {
      deck = { remaining: [], previous: null };
      decks.set(lines, deck);
    }
    if (!deck.remaining.length) {
      deck.remaining = [...new Set(lines.filter(line => typeof line === "string" && line.trim()))];
    }
    if (!deck.remaining.length) return "";
    const choices = deck.remaining.length > 1
      ? deck.remaining.filter(line => line !== deck.previous) : deck.remaining;
    const next = choices[Math.floor(random() * choices.length)];
    deck.remaining.splice(deck.remaining.indexOf(next), 1);
    deck.previous = next;
    return next;
  };
}

export function createDialogue(lines = {}, profile, labels, memory) {
  const dialog = document.getElementById("research-scene");
  const panel = document.getElementById("companion");
  const card = document.getElementById("scene-card");
  const stage = dialog.querySelector(".scene-line");
  const study = dialog.querySelector(".study-line");
  const bubble = panel.querySelector(".companion-line");
  const meet = document.getElementById("scene-meet");
  const sound = document.getElementById("scene-voice");
  const mode = document.getElementById("dialogue-mode");
  const audioOption = mode.querySelector('[value="voice"]');
  const pick = createLinePicker();
  const language = typeof lines.language === "string" && lines.language || document.documentElement.lang;
  const sections = document.querySelectorAll("main > .page-section, #contactme");
  const visited = new Map();
  let active, expiry, narration, settled, currentSection, lastCarried, paused = false;
  let announcingSection = false;

  function controls() {
    meet.hidden = mode.value === "off" || !lines.intro?.length;
    sound.hidden = mode.value === "off" || audioOption.disabled;
    sound.textContent = mode.value === "voice" ? labels.muteVoice : labels.enableVoice;
  }
  const voice = createLocalVoice(language, available => {
    audioOption.hidden = audioOption.disabled = !available;
    if (!available && mode.value === "voice") mode.value = "text";
    controls();
  });
  document.getElementById("dialogue-options").hidden = !Object.keys(lines).length;
  controls();

  function clear() {
    clearTimeout(expiry);
    clearTimeout(narration);
    voice.stop();
    if (active) {
      active.hidden = true;
      active.textContent = "";
      active = null;
    }
  }

  function positionBubble() {
    if (bubble.hidden || panel.hidden) return;
    if (panel.classList.contains("compact")) {
      bubble.style.left = "";
      return;
    }
    const box = panel.getBoundingClientRect();
    const center = box.left + box.width * .43;
    const left = Math.max(8, Math.min(innerWidth - bubble.offsetWidth - 8, center - bubble.offsetWidth / 2));
    bubble.style.left = left - box.left + "px";
    bubble.style.setProperty("--tip", center - left + "px");
    bubble.classList.toggle("below", box.top < bubble.offsetHeight + 16);
  }

  function show(target, choices) {
    if (mode.value === "off" || document.hidden || !choices?.length) return false;
    if (target === bubble && (panel.hidden || paused || document.querySelector("dialog[open]"))) return false;
    if (target === stage && (!dialog.open || !card.hidden)) return false;
    const text = formatCopy(pick(choices), profile);
    if (!text) return false;
    clear();
    active = target;
    announcingSection = false;
    target.lang = language;
    target.textContent = text;
    target.hidden = false;
    if (target === bubble) positionBubble();
    if (mode.value === "voice") {
      // Skimming past a research dot should not start a spoken sentence.
      narration = setTimeout(() => voice.speak(text), target === study ? 300 : 80);
    }
    if (target !== study) {
      const expire = () => {
        if (voice.speaking) expiry = setTimeout(expire, 500);
        else clear();
      };
      expiry = setTimeout(expire, Math.min(6500, 2750 + text.length * 36));
    }
    return true;
  }

  function say(key) {
    return show(dialog.open ? stage : bubble, lines[key]);
  }

  function carry(place) {
    const last = memory.recall(performance.now());
    if (!last || last.place === place || lastCarried === last.at) return false;
    const key = { wary: "carryWary", pat: "carryPat", cheek: "carryTap" }[last.kind];
    if (!key || !say(key)) return false;
    lastCarried = last.at;
    return true;
  }

  function introduceSection() {
    if (panel.hidden || paused || mode.value === "off" || document.hidden || document.querySelector("dialog[open]")) return;
    const atEnd = scrollY + innerHeight >= document.documentElement.scrollHeight - 2;
    const section = atEnd ? "contactme" : [...sections].find(element => {
      const rect = element.getBoundingClientRect();
      return rect.top <= innerHeight * .38 && rect.bottom > innerHeight * .38;
    })?.id;
    if (!section || section === currentSection) return;
    // A direct reply takes priority. Check where the reader is once it ends.
    if ((active === bubble && !announcingSection) || carry("pet")) {
      settled = setTimeout(introduceSection, 750);
      return;
    }
    currentSection = section;
    const now = performance.now();
    if (active === bubble) clear();
    if (now - (visited.get(section) ?? -Infinity) < 4000) return;
    announcingSection = show(bubble, lines[section]);
    if (announcingSection) visited.set(section, now);
  }
  window.addEventListener("scroll", () => {
    clearTimeout(settled);
    if (scrollY <= 1) {
      currentSection = null;
      if (active === bubble) clear();
    } else {
      settled = setTimeout(introduceSection, 650);
    }
  }, { passive: true });
  window.addEventListener("resize", positionBubble);
  window.addEventListener("pagehide", clear);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) return;
    clearTimeout(narration);
    if (active === study) voice.stop();
    else clear();
  });
  mode.addEventListener("change", () => {
    clear();
    controls();
  });
  sound.addEventListener("click", () => {
    const enable = mode.value !== "voice";
    mode.value = enable ? "voice" : "text";
    controls();
    clearTimeout(narration);
    if (enable) voice.speak(active?.textContent || labels.intro);
    else voice.stop();
  });
  meet.addEventListener("click", () => say("intro"));

  return {
    say, clear, voice, positionBubble,
    enter() {
      if (!carry("scene")) say("explore");
    },
    study(entry) {
      clear();
      show(study, entry.lines);
    },
    pause(value) {
      paused = value;
      if (paused) clear();
    },
  };
}
