import { createTransfer } from "./portrait-transfer.js";

export function createCompanion(frame, labels, enabled, interact, dialogue, onChange) {
  const header = document.getElementById("main-navigation");
  const panel = document.getElementById("companion");
  const actor = document.getElementById("companion-actor");
  const close = document.getElementById("companion-close");
  const restore = document.getElementById("restore-companion");
  const narrow = matchMedia("(max-width: 760px), (max-height: 480px)");
  let compact = narrow.matches;
  let dismissed = false;
  const stage = document.getElementById("scene-figure");
  const transfer = createTransfer(frame, actor, stage);
  let hero, pet, active;
  let expanded = false;
  let away = false;
  let position;
  let drag;
  let moved = false;
  let scheduled = false;
  let visible = false;

  function moveTo(x, y) {
    const maxX = Math.max(0, document.documentElement.clientWidth - panel.offsetWidth);
    const maxY = Math.max(0, window.innerHeight - panel.offsetHeight);
    position = [Math.max(0, Math.min(maxX, x)), Math.max(0, Math.min(maxY, y))];
    panel.style.left = position[0] + "px";
    panel.style.top = position[1] + "px";
    panel.classList.toggle("floating", position[1] < maxY - 4);
    dialogue.positionBubble();
  }

  function resetPosition() {
    position = null;
    panel.style.left = panel.style.top = "";
    panel.classList.remove("floating");
  }

  function update(animate = true) {
    scheduled = false;
    const bounds = frame.getBoundingClientRect();
    // Return only when the entire circle has room to receive the character.
    const edge = header.classList.contains("on-paper") ? header.offsetHeight : 0;
    away = !expanded && bounds.top < edge + (away ? 18 : 0);
    const show = Boolean(enabled && pet && away && !dismissed);
    const previous = active;
    const wasHidden = panel.hidden;
    const slot = expanded ? stage : show ? actor : frame;
    active = show ? pet : hero;
    panel.classList.toggle("compact", compact);
    actor.setAttribute("aria-label", compact ? labels.restoreCompanion : labels.playCompanion);
    restore.hidden = !dismissed || !pet;
    if (show) {
      panel.hidden = false;
      actor.style.aspectRatio = compact ? "1" : pet.width + " / " + pet.height;
      if (position) moveTo(...position);
    } else drag = null;
    const moved = transfer.move(slot, active?.canvas, animate && !dismissed);
    if (!show) panel.hidden = true;
    if (!wasHidden && panel.hidden) dialogue.clear();
    if (show) dialogue.positionBubble();
    const nextVisible = expanded || (show ? !compact : bounds.bottom > 0 && bounds.top < innerHeight);
    if (active !== previous || visible !== nextVisible || wasHidden !== panel.hidden) {
      visible = nextVisible;
      onChange(active);
    }
    return moved;
  }

  function schedule() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => update());
  }

  function hide() {
    dismissed = true;
    update();
  }
  close.addEventListener("click", hide);
  // Mobile browsers can suppress the synthetic click immediately after a drag.
  close.addEventListener("touchend", event => {
    const touch = event.changedTouches[0];
    if (event.touches.length || document.elementFromPoint(touch.clientX, touch.clientY) !== close) return;
    event.preventDefault();
    hide();
  }, { passive: false });
  restore.addEventListener("click", () => {
    dismissed = compact = false;
    resetPosition();
    document.getElementById("site-menu").close();
    update();
  });
  actor.addEventListener("click", event => {
    if (moved && (event.detail || event.pointerType)) return;
    if (compact) {
      compact = false;
      update();
      return;
    }
    interact(event);
  });
  actor.addEventListener("keydown", event => {
    if (event.key === "Escape") hide();
    if (compact) return;
    const offset = { ArrowUp: [0, -16], ArrowDown: [0, 16], ArrowLeft: [-16, 0], ArrowRight: [16, 0] }[event.key];
    if (!offset) return;
    event.preventDefault();
    moveTo(panel.offsetLeft + offset[0], panel.offsetTop + offset[1]);
  });
  actor.addEventListener("pointerdown", event => {
    if (transfer.busy || !event.isPrimary || event.button !== 0) return;
    moved = false;
    if (compact) return;
    for (const animation of panel.getAnimations()) animation.cancel();
    actor.setPointerCapture(event.pointerId);
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, left: panel.offsetLeft, top: panel.offsetTop };
  });
  actor.addEventListener("pointermove", event => {
    if (drag?.id !== event.pointerId) return;
    const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
    if (!moved && Math.hypot(dx, dy) < 5) return;
    moved = true;
    moveTo(drag.left + dx, drag.top + dy);
  });
  actor.addEventListener("lostpointercapture", () => { drag = null; });
  narrow.addEventListener("change", () => {
    compact = narrow.matches;
    resetPosition();
    schedule();
  });
  window.addEventListener("scroll", schedule, { passive: true });
  window.addEventListener("resize", schedule);
  new ResizeObserver(schedule).observe(document.getElementById("home"));

  return {
    setHero(next) {
      hero = next;
      if (next?.art) pet = next;
      if (!next && !expanded) pet = null;
      update(false);
    },
    setPet(next) {
      pet = next?.art ? next : null;
      update(false);
    },
    async expand(value) {
      expanded = value;
      await update();
    },
    get expanded() { return expanded; },
    get travelling() { return transfer.busy; },
    get visible() { return visible; },
    get detached() { return !panel.hidden; },
    get dragging() { return Boolean(drag && moved); },
  };
}
