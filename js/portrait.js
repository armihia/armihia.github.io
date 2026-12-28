import { contentUrl, readJson } from "./content.js";
import { createMotion } from "./portrait-motion.js";
import { createScene } from "./scene.js";
import { createPortraitMemory } from "./portrait-memory.js";
import { createDialogue } from "./portrait-dialogue.js";

export function renderPortrait(profile, labels, spots, sceneLabels, lines) {
  const portrait = document.getElementById("portrait");
  const frame = document.getElementById("portrait-frame");
  const description = document.getElementById("portrait-description");
  const toggle = document.getElementById("portrait-switch");
  const preference = matchMedia("(prefers-reduced-motion: reduce)");
  let reduced = preference.matches;
  const photos = [
    { url: contentUrl(profile.image), alt: profile.imageAlt, model: contentUrl(profile.portraitModel) },
    { url: contentUrl(profile.secondaryImage), alt: profile.secondaryImageAlt, model: contentUrl(profile.secondaryPortraitModel) },
  ].filter(photo => photo.url);
  portrait.hidden = !photos.length;
  if (!photos.length) return;
  const canSwitch = photos.length === 2 && photos[0].url !== photos[1].url;
  const memory = createPortraitMemory();
  const dialogue = createDialogue(lines, profile, sceneLabels, memory);
  const motion = profile.portraitMotion !== "off" && photos.some(photo => photo.model)
    ? createMotion(frame, profile, labels, memory, dialogue) : null;
  let index = canSwitch && profile.defaultPortrait === "secondary" ? 1 : 0;
  let photo, player, descriptionTimer, request = 0;

  function switchPhoto() {
    if (canSwitch && !toggle.hasAttribute("aria-busy")) showPhoto(1 - index, true);
  }
  const scene = createScene(frame, motion, canSwitch && switchPhoto, spots, sceneLabels, dialogue);

  function prepare(entry) {
    if (!motion || !entry.model || reduced) return null;
    entry.player ??= Promise.all([import("./portrait-model.js"), readJson(entry.model)])
      .then(([module, data]) => module.createPortrait(data))
      .catch(error => {
        entry.player = null;
        console.warn("Animated portrait unavailable", error);
        return null;
      });
    return entry.player;
  }

  async function showPhoto(nextIndex, switching = false) {
    const current = ++request;
    const entry = photos[nextIndex];
    const restoreFocus = frame.contains(document.activeElement);
    clearTimeout(descriptionTimer);
    description.hidden = true;
    if (switching) toggle.setAttribute("aria-busy", "true");
    frame.setAttribute("aria-busy", "true");
    const next = new Image();
    next.id = "profile-photo";
    next.alt = entry.alt || profile.name;
    next.referrerPolicy = "no-referrer";
    next.fetchPriority = "high";
    next.src = entry.url;
    if (entry.alt || entry.model) next.tabIndex = 0;
    const decoded = next.decode().then(() => true, () => false);
    const ready = prepare(entry);
    if (switching) await motion?.closeEyes();
    if (current !== request) return;
    if (!motion?.expanded) motion?.mount(null);
    frame.replaceChildren();

    let blink = switching;
    if (await decoded) {
      // Hide the open-eyed still between the two halves of a blink. On slow
      // connections let the decoded photo take over without waiting indefinitely.
      if (switching && ready) {
        blink = await Promise.race([ready.then(Boolean), new Promise(resolve => setTimeout(resolve, 450, false))]);
      }
      if (current !== request) return;
      index = nextIndex;
      photo = next;
      player = null;
      frame.append(photo);
      frame.removeAttribute("aria-busy");
      toggle.removeAttribute("aria-busy");
      if (restoreFocus) photo.focus({ preventScroll: true });
      const loaded = await ready;
      if (current !== request) return;
      player = loaded;
    } else if (current === request && photo) {
      frame.append(photo);
    }
    if (current !== request) return;
    try {
      if (player && !reduced) {
        scene?.setPortrait(player, photo);
        motion.mount(player, blink);
        photo.setAttribute("role", "button");
        if (!player.art && canSwitch && profile.showCompanion !== false) {
          const pet = prepare(photos[1 - index]);
          pet?.then(art => { if (current === request && !reduced) motion.setPet(art); });
        }
      }
    } catch (error) {
      player = null;
      motion.mount(null);
      console.warn("Using the still portrait", error);
    }
    if (photo) {
      if (!player) {
        motion?.mount(null);
        scene?.setPortrait(null, photo);
      }
      description.textContent = photos[index].alt || "";
      descriptionTimer = setTimeout(() => { description.hidden = !description.textContent; },
        switching ? (player && blink && !reduced ? 270 : 170) : 0);
      if (switching && motion?.expanded) dialogue.say("swap");
    }
    frame.removeAttribute("aria-busy");
    toggle.removeAttribute("aria-busy");
  }

  showPhoto(index);
  preference.addEventListener("change", event => {
    reduced = event.matches;
    showPhoto(index);
  });
  toggle.hidden = !canSwitch;
  if (canSwitch) {
    toggle.addEventListener("pointerenter", () => prepare(photos[1 - index]));
    toggle.addEventListener("focus", () => prepare(photos[1 - index]));
    toggle.addEventListener("click", switchPhoto);
  }
}
