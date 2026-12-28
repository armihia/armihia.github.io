import { createSpots } from "./research-spots.js";

export function createScene(frame, motion, switchPhoto, entries, labels, dialogue) {
  const dialog = document.getElementById("research-scene");
  if (!dialog.showModal) return;
  const stage = document.getElementById("scene-figure");
  const open = document.getElementById("scene-open");
  const close = document.getElementById("scene-close");
  const swap = document.getElementById("scene-switch");
  const spots = createSpots(dialog, entries, labels, dialogue);
  let expanded = false;
  let changing = 0;
  let wheelTime = 0;
  let distance = 0;
  let touch;

  async function expand(value) {
    if (expanded === value || open.hidden || (value && document.querySelector("dialog[open]:not(#research-scene)"))) return;
    const id = ++changing;
    expanded = value;
    if (value && !dialog.open) {
      dialog.showModal();
      dialog.focus({ preventScroll: true });
      // Measure before moving the live canvas into the dialog’s top layer.
      stage.getBoundingClientRect();
    }
    spots.hide();
    dialogue.clear();
    dialog.classList.toggle("is-open", value);
    dialog.classList.remove("ready");
    await motion?.expand(value);
    if (changing !== id) return;
    if (value) {
      dialog.classList.add("ready");
      dialogue.enter();
    } else dialog.close();
  }
  open.addEventListener("click", () => expand(true));
  frame.addEventListener("click", () => expand(true));
  frame.addEventListener("keydown", event => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      expand(true);
    }
  });
  close.addEventListener("click", () => expand(false));
  dialog.addEventListener("cancel", event => {
    event.preventDefault();
    if (spots.pinned) {
      spots.hide();
      dialog.focus({ preventScroll: true });
      return;
    }
    expand(false);
  });
  swap.hidden = !switchPhoto;
  if (switchPhoto) swap.addEventListener("click", switchPhoto);

  // Only take over upward scroll at the very top. Leave page scrolling, pinch
  // zoom, horizontal gestures and other dialogs to the browser.
  function canPull() {
    return !open.hidden && window.scrollY <= 1 && !document.querySelector("dialog[open]");
  }
  function scrollableCard(event) {
    const card = event.target.closest?.(".scene-card");
    return card && card.scrollHeight > card.clientHeight;
  }
  window.addEventListener("wheel", event => {
    if (scrollableCard(event)) return;
    if (event.ctrlKey || event.metaKey || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return;
    if (!dialog.open && (event.deltaY >= 0 || !canPull())) return;
    event.preventDefault();
    const now = performance.now();
    if (now - wheelTime > 160 || Math.sign(distance) !== Math.sign(event.deltaY)) distance = 0;
    wheelTime = now;
    distance += event.deltaY * (event.deltaMode === 0 ? 1 : 32);
    if (Math.abs(distance) >= 28) {
      expand(distance < 0);
      distance = 0;
    }
  }, { passive: false });
  window.addEventListener("touchstart", event => {
    touch = !scrollableCard(event) && event.touches.length === 1 && (expanded || canPull()) ? event.touches[0] : null;
  }, { passive: true });
  window.addEventListener("touchmove", event => {
    if (!touch || event.touches.length !== 1) return;
    const point = event.touches[0];
    const dy = point.clientY - touch.clientY;
    if (Math.abs(dy) <= Math.abs(point.clientX - touch.clientX) || (expanded ? dy >= 0 : dy <= 0)) {
      touch = null;
      return;
    }
    if (event.cancelable) event.preventDefault();
    if (Math.abs(dy) > 48) {
      touch = null;
      expand(!expanded);
    }
  }, { passive: false });

  return {
    setPortrait(player, photo) {
      spots.hide();
      open.hidden = false;
      photo.setAttribute("role", "button");
      photo.setAttribute("aria-haspopup", "dialog");
      photo.tabIndex = 0;
      // The photo rig ends at a hard vertical edge on either side of the
      // jacket. Frame it above those edges, without stretching the canvas.
      const photoRig = player && !player.art;
      const visibleHeight = photoRig ? .765 : 1;
      stage.style.setProperty("--crop-top", photoRig ? "-3.5%" : "0%");
      stage.style.setProperty("--actor-ratio", player ? player.width / (player.height * visibleHeight) : 1);
      stage.classList.toggle("photo-rig", Boolean(photoRig));
      stage.classList.toggle("still", !player);
      spots.position();
      stage.querySelector("img")?.remove();
      if (!player) {
        const still = new Image();
        still.src = photo.src;
        still.alt = photo.alt;
        stage.append(still);
      }
    },
  };
}
