import { contentUrl } from "./content.js";

const count = (n, total) => [n, total].map(value => String(value).padStart(2, "0")).join(" / ");

// Keep vertical scrolling and pinch zoom native on the cover and in the viewer.
function paging(root, change) {
  root.querySelector(".photo-prev").addEventListener("click", () => change(-1));
  root.querySelector(".photo-next").addEventListener("click", () => change(1));
  root.addEventListener("keydown", event => {
    if (!["ArrowLeft", "ArrowRight"].includes(event.key)) return;
    event.preventDefault();
    change(event.key === "ArrowLeft" ? -1 : 1);
  });
  let start;
  root.addEventListener("touchstart", event => {
    start = event.touches.length === 1 ? event.touches[0] : null;
  }, { passive: true });
  root.addEventListener("touchcancel", () => { start = null; });
  root.addEventListener("touchend", event => {
    if (!start || event.touches.length || window.visualViewport?.scale > 1) return;
    const dx = event.changedTouches[0].clientX - start.clientX;
    const dy = event.changedTouches[0].clientY - start.clientY;
    start = null;
    if (Math.abs(dx) > Math.max(48, Math.abs(dy) * 1.5)) {
      event.preventDefault();
      change(dx < 0 ? 1 : -1);
    }
  });
}

export function coverPhotos(photos) {
  return photos.filter(p => Number.isInteger(p.coverOrder) && p.coverOrder > 0)
    .sort((a, b) => a.coverOrder - b.coverOrder);
}

export function mountCover(photos, labels) {
  const cover = document.getElementById("cover");
  const link = document.getElementById("cover-original");
  const slides = coverPhotos(photos).map(item => ({
    src: contentUrl(item.image),
    alt: item.alt || item.caption || labels.photoAlt,
    caption: item.caption || item.alt || item.coverLabel,
    layout: item.coverLayout,
    title: item.coverLabel || item.caption || item.alt,
  }));
  const backdrop = document.querySelector(".scene-landscape");
  const counter = cover.querySelector(".cover-counter");
  let current = 0;
  let request = 0;

  async function show(index, attempts = 0) {
    const ticket = ++request;
    if (!slides.length || attempts >= slides.length) {
      if (!link.firstChild) cover.hidden = true;
      return;
    }
    current = (index + slides.length) % slides.length;
    const item = slides[current];
    const picture = new Image();
    picture.alt = item.alt;
    picture.referrerPolicy = "no-referrer";
    picture.fetchPriority = "high";
    picture.src = item.src;
    try {
      await picture.decode();
    } catch {
      if (ticket === request) show(current + 1, attempts + 1);
      return;
    }
    if (ticket !== request) return;
    // One masked photograph with a diffused edge, separate from the original in the viewer.
    const print = document.createElement("span");
    print.className = "cover-print";
    if (item.layout === "paper") print.classList.add("on-paper");
    print.style.setProperty("--wash", `url("${picture.src}")`);
    print.append(picture);
    const previous = link.lastElementChild;
    link.replaceChildren(print);
    if (previous && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      previous.setAttribute("aria-hidden", "true");
      link.prepend(previous);
      const transition = { duration: 650, easing: "ease-in-out" };
      previous.animate([{ opacity: 1 }, { opacity: 0 }], transition).onfinish = () => previous.remove();
      print.animate([{ opacity: 0 }, { opacity: 1 }], transition);
    }
    link.href = picture.src;
    link.dataset.index = current;
    cover.querySelector(".cover-place").textContent = item.title || "";
    cover.querySelector(".cover-controls").hidden = slides.length < 2;
    counter.textContent = count(current + 1, slides.length);
    // Reuse the selected photograph behind the live portrait.
    const background = picture.cloneNode();
    background.alt = "";
    backdrop.replaceChildren(background);
  }
  paging(cover, direction => show(current + direction));
  show(0);
  return { link, slides, show };
}

export function mountViewer(labels, cover) {
  const dialog = document.createElement("dialog");
  if (!dialog.showModal) return;
  dialog.className = "photo-viewer";
  dialog.setAttribute("aria-label", labels.title);
  const image = new Image();
  image.referrerPolicy = "no-referrer";
  const caption = document.createElement("span");
  caption.setAttribute("aria-live", "polite");
  const status = document.createElement("span");
  const button = (name, label) => {
    const control = document.createElement("button");
    control.type = "button";
    control.className = name;
    control.setAttribute("aria-label", label);
    return control;
  };
  const close = button("viewer-close", labels.close);
  const previous = button("photo-prev", labels.previous);
  const next = button("photo-next", labels.next);
  const bar = document.createElement("div");
  bar.append(caption, previous, status, next);
  dialog.append(close, image, bar);
  document.body.append(dialog);
  let items, index;
  function show(step) {
    index = (index + step + items.length) % items.length;
    const item = items[index];
    image.alt = item.alt || labels.photoAlt;
    image.src = item.src;
    caption.textContent = item.caption || image.alt;
    status.textContent = count(index + 1, items.length);
    previous.hidden = next.hidden = status.hidden = items.length < 2;
  }
  image.onerror = () => { caption.textContent = labels.unavailable; };
  paging(dialog, show);
  close.addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", event => {
    if (event.target === dialog || event.target === image) dialog.close();
  });
  dialog.addEventListener("close", () => {
    image.removeAttribute("src");
    if (cover && items === cover.slides && index !== Number(cover.link.dataset.index)) cover.show(index);
  });
  function bind(anchor, group, initial) {
    anchor.setAttribute("aria-haspopup", "dialog");
    anchor.addEventListener("click", event => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || !anchor.href) return;
      event.preventDefault();
      items = group;
      index = initial ?? Number(anchor.dataset.index);
      show(0);
      dialog.showModal();
    });
  }
  if (cover) bind(cover.link, cover.slides);
  for (const selector of ["#photo-list a", "#gallery-list a", ".paper-figure"]) {
    const anchors = Array.from(document.querySelectorAll(selector));
    const group = anchors.map(anchor => ({
      src: anchor.href,
      alt: anchor.querySelector("img")?.alt,
      caption: anchor.closest("figure")?.querySelector("figcaption")?.textContent,
    }));
    anchors.forEach((anchor, i) => bind(anchor, group, i));
  }
}
