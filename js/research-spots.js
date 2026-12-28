import { contentUrl } from "./content.js";

// Coordinates are relative to each visible portrait, after the photo crop.
const anchors = {
  //       illustration     photo       still
  head:  [[.56, .16], [.62, .17], [.54, .17]],
  eyes:  [[.53, .32], [.68, .53], [.66, .42]],
  face:  [[.50, .45], [.68, .69], [.61, .59]],
  body:  [[.65, .71], [.71, .93], [.65, .82]],
  world: [[.10, .55], [.16, .42], [.09, .45]],
};

export function createSpots(dialog, entries, labels, dialogue) {
  const stage = dialog.querySelector(".scene-figure");
  const points = dialog.querySelector(".scene-points");
  const intro = dialog.querySelector(".scene-intro");
  const card = dialog.querySelector(".scene-card");
  const studies = card.querySelector(".scene-studies");
  const visual = card.querySelector(".scene-visual");
  const source = visual.querySelector(".scene-source");
  const line = dialog.querySelector(".scene-leader path");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const groups = new Map();
  let active, mode, selected, held = false;

  for (const entry of Array.isArray(entries) ? entries : []) {
    if (!entry?.title || !Object.hasOwn(anchors, entry.part) || !contentUrl(entry.url)) continue;
    if (!groups.has(entry.part)) groups.set(entry.part, []);
    groups.get(entry.part).push(entry);
  }

  function drawLine() {
    if (!active) return;
    const dot = active.getBoundingClientRect();
    const box = card.getBoundingClientRect();
    const x = dot.left + dot.width / 2, y = dot.top + dot.height / 2;
    const above = matchMedia("(max-aspect-ratio: 9/10)").matches;
    // Let the landscape marker stand alone instead of drawing across the eyes.
    if (!above && active.dataset.spot === "world") {
      line.removeAttribute("d");
      return;
    }
    const endX = above ? Math.max(box.left + 24, Math.min(box.right - 24,
      active.dataset.spot === "world" ? x : x + box.width * .32)) : box.left;
    const endY = above ? box.bottom : box.top + box.height * .56;
    const elbow = above
      ? [endX, y - Math.min(60, (y - endY) / 2)] : [x + .55 * (endX - x), endY];
    line.setAttribute("d", `M${x} ${y} L${elbow.join(" ")} L${endX} ${endY}`);
  }
  const observer = new ResizeObserver(drawLine);
  observer.observe(stage);
  observer.observe(card);
  window.addEventListener("resize", drawLine);

  function clearVisual() {
    const video = visual.querySelector("video");
    video?.pause();
    video?.remove();
    source.replaceChildren();
  }

  function select(link) {
    if (link === selected) return;
    selected?.removeAttribute("aria-current");
    selected = link;
    link.setAttribute("aria-current", "true");
    const entry = groups.get(active.dataset.spot)[link.dataset.index];
    dialogue.study(entry);
    const video = contentUrl(entry.video);
    const image = contentUrl(entry.image);
    clearVisual();
    source.href = link.href;
    source.setAttribute("aria-label", entry.title);
    visual.hidden = !image && !video;
    if (visual.hidden) return;
    function showImage() {
      const figure = new Image();
      figure.alt = entry.figureAlt || entry.title;
      figure.referrerPolicy = "no-referrer";
      figure.onerror = () => { if (source.contains(figure)) visual.hidden = true; };
      figure.src = image;
      source.append(figure);
    }
    if (!video) return showImage();
    const media = document.createElement("video");
    media.muted = media.loop = media.playsInline = true;
    media.autoplay = !reduced.matches;
    media.controls = reduced.matches;
    if (image) media.poster = image;
    media.setAttribute("aria-label", entry.title);
    media.onerror = () => {
      if (!visual.contains(media)) return;
      media.remove();
      if (image) showImage();
      else visual.hidden = true;
    };
    media.src = video;
    // Keep manual playback controls outside the link for reduced motion.
    (media.controls ? visual : source).append(media);
  }

  function hide() {
    if (!active) return;
    active.setAttribute("aria-expanded", "false");
    active = selected = null;
    mode = null;
    held = false;
    clearVisual();
    dialogue.clear();
    source.removeAttribute("href");
    studies.replaceChildren();
    line.removeAttribute("d");
    card.hidden = true;
    intro.hidden = false;
  }

  function setMode(next, modifier = false) {
    mode = next;
    card.dataset.mode = mode;
    held = modifier;
    const tabIndex = mode === "pinned" ? 0 : -1;
    source.tabIndex = tabIndex;
    for (const link of studies.children) link.tabIndex = tabIndex;
  }

  function show(button, nextMode, modifier = false) {
    if (!dialog.classList.contains("ready")) return;
    if (active === button) return setMode(nextMode, modifier);
    hide();
    active = button;
    button.setAttribute("aria-expanded", "true");
    const part = button.dataset.spot;
    card.setAttribute("aria-label", labels[part]);
    const group = groups.get(part);
    group.forEach((entry, index) => {
      const link = document.createElement("a");
      link.dataset.index = index;
      link.href = contentUrl(entry.url);
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.tabIndex = -1;
      const name = document.createElement("span");
      name.textContent = entry.title;
      if (entry.summary) link.setAttribute("aria-description", entry.summary);
      link.append(name);
      if (/^https:\/\/(?:www\.)?(?:bilibili\.com|b23\.tv)\//i.test(link.href)) {
        const platform = document.createElement("small");
        platform.textContent = labels.bilibili;
        link.append(platform);
      }
      const key = document.createElement("kbd");
      key.textContent = "Enter";
      link.append(key);
      if (index === 1) {
        const choose = document.createElement("span");
        choose.className = "scene-choose";
        choose.textContent = labels.choose;
        link.append(choose);
      }
      link.addEventListener("pointerenter", event => {
        if (mode === "mouse" && event.pointerType === "mouse") select(link);
      });
      link.addEventListener("click", event => {
        // A plain click switches the figure. Modified clicks keep native link behavior.
        if (group.length < 2 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        select(link);
        if (visual.hidden) return;
        event.preventDefault();
        setMode("pinned");
      });
      studies.append(link);
    });
    setMode(nextMode, modifier);
    select(studies.firstElementChild);
    card.hidden = false;
    intro.hidden = true;
    drawLine();
    if (!reduced.matches) {
      line.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 220, easing: "ease-out" });
      card.animate([{ opacity: 0, transform: "scale(.98)" }, { opacity: 1, transform: "none" }],
        { duration: 180, easing: "ease-out" });
    }
  }

  for (const part of groups.keys()) {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.spot = part;
    button.setAttribute("aria-label", labels[part]);
    button.setAttribute("aria-description", groups.get(part).map(entry => entry.title).join(", "));
    button.setAttribute("aria-controls", card.id);
    button.setAttribute("aria-expanded", "false");
    const label = document.createElement("span");
    label.textContent = labels[part];
    button.append(label);
    points.append(button);

    // Only the ring opens a preview. Crossing other rings leaves a pinned card alone.
    button.addEventListener("pointerenter", event => {
      if (event.pointerType !== "mouse" || mode === "pinned" || (held && active)) return;
      show(button, "mouse", event.ctrlKey || event.metaKey);
    });
    button.addEventListener("pointerleave", event => {
      if (event.pointerType !== "mouse" || mode !== "mouse" || active !== button) return;
      if (!held && !event.ctrlKey && !event.metaKey) hide();
    });
    button.addEventListener("focus", () => {
      if (mode !== "pinned" && button.matches(":focus-visible") && !button.matches(":hover")) show(button, "keyboard");
    });
    button.addEventListener("blur", () => {
      if (active === button && mode === "keyboard") hide();
    });
    button.addEventListener("click", () => {
      if (active === button && mode === "pinned") return hide();
      show(button, "pinned");
    });
  }

  card.querySelector(".scene-dismiss").addEventListener("click", hide);
  dialog.addEventListener("click", event => {
    if (!event.target.closest("[data-spot], .scene-card")) hide();
  });
  // Ctrl (or Command) lets the pointer cross the gap without pinning the card.
  window.addEventListener("keydown", event => {
    if (!active || !dialog.open || event.defaultPrevented || event.isComposing) return;
    if (event.target.matches?.("video[controls]")) return;
    if (mode === "mouse" && (event.key === "Control" || event.key === "Meta")) held = true;
    if (event.key === "Enter") {
      const control = event.target.closest?.("button, a");
      if (mode === "pinned" && control && control !== active && control !== selected) return;
      event.preventDefault();
      if (!event.repeat) source.click();
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      select(event.key === "ArrowDown"
        ? selected.nextElementSibling || studies.firstElementChild
        : selected.previousElementSibling || studies.lastElementChild);
      if (studies.contains(event.target)) selected.focus({ preventScroll: true });
      selected.scrollIntoView({ block: "nearest" });
    }
  });
  window.addEventListener("keyup", event => {
    if (!held || (event.key !== "Control" && event.key !== "Meta")) return;
    held = event.ctrlKey || event.metaKey;
    if (!held && mode === "mouse" && !active.matches(":hover") && !card.matches(":hover")) hide();
  });
  card.addEventListener("pointerleave", () => {
    if (active && mode === "mouse" && !held && !active.matches(":hover")) hide();
  });
  window.addEventListener("blur", () => {
    if (mode !== "pinned") hide();
  });

  function position() {
    const variant = stage.classList.contains("still") ? 2 : stage.classList.contains("photo-rig") ? 1 : 0;
    for (const button of points.children) {
      const [x, y] = anchors[button.dataset.spot][variant];
      button.style.setProperty("--column", x * 100 + "cqw");
      button.style.left = x * 100 + "%";
      button.style.top = y * 100 + "%";
    }
  }
  return { hide, position, get pinned() { return mode === "pinned"; } };
}
