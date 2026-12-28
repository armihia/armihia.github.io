// One moving frame joins three differently shaped views of the live portrait.
// Read the destination on every frame: scrolling may continue while it flies home.
export function createTransfer(frame, actor, stage) {
  const portrait = frame.parentElement;
  const panel = actor.parentElement;
  const flight = document.createElement("div");
  flight.className = "portrait-flight";
  flight.setAttribute("aria-hidden", "true");
  let current, target, box, animation, finish;

  function measure(slot) {
    const { left, top, width, height } = slot.getBoundingClientRect();
    const circle = slot === frame || (slot === actor && panel.classList.contains("compact"));
    const inset = circle ? slot.clientLeft * width / slot.offsetWidth : 0;
    const offset = slot === stage ? parseFloat(stage.style.getPropertyValue("--crop-top")) || 0 : 0;
    return [left + inset, top + inset, width - 2 * inset, height - 2 * inset, +circle, inset, offset];
  }

  function paint(rect, old, t) {
    const [left, top, width, height, round, rim, crop] = rect;
    // Keep the traveller transparent until it has nearly entered the ring.
    const white = Math.max(0, (round - .64) / .36);
    Object.assign(flight.style, {
      transform: `translate3d(${left}px,${top}px,0)`,
      width: width + "px", height: height + "px",
      borderRadius: round * 50 + "%",
      backgroundColor: `rgba(255,255,255,${white})`,
      boxShadow: `0 0 0 ${rim}px rgba(255,255,255,${white})`,
    });
    for (const canvas of flight.children) {
      const offset = parseFloat(canvas.style.getPropertyValue("--portrait-offset")) || 0;
      canvas.style.transform = `translateY(${round * offset + crop}%)`;
    }
    if (old && old !== current) {
      // Change identity only next to the halo. The pet stays illustrated
      // along the entire route, including a drag back from the far corner.
      const blend = Math.max(0, Math.min(1, (t - (target === actor ? .025 : .865)) / .11));
      old.style.opacity = 1 - blend;
      current.style.opacity = blend;
    }
  }

  function clear() {
    cancelAnimationFrame(animation);
    for (const child of flight.children) {
      child.style.transform = child.style.opacity = "";
    }
    flight.replaceChildren();
    flight.remove();
    finish?.();
    finish = null;
  }

  function move(slot, canvas, animate = true) {
    if (target === slot && canvas === current) return;
    const old = flight.childElementCount === 2 && Number(current.style.opacity) < .5
      ? flight.firstElementChild : current;
    const from = box || (target && measure(target));
    const cinematic = target === stage || slot === stage;
    clear();
    target = slot;
    current = canvas;
    old?.remove();
    const arrive = () => {
      clear();
      box = null;
      if (canvas) slot.append(canvas);
      portrait.classList.toggle("portrait-away", slot !== frame);
      panel.classList.remove("companion-travelling");
    };
    if (!animate || !old || !canvas || !from) {
      arrive();
      return;
    }
    // When a hash link skips the whole header, start at the upper screen edge.
    from[1] = Math.max(-from[3] * .25, from[1]);
    portrait.classList.add("portrait-away");
    panel.classList.add("companion-travelling");
    const modal = stage.closest("dialog");
    (modal.open ? modal : document.body).append(flight);
    if (old !== canvas) flight.append(old);
    flight.append(canvas);
    const start = performance.now();
    const duration = cinematic ? 780 : 560;
    function tick(now) {
      const u = Math.max(0, Math.min(1, (now - start) / duration));
      const t = u * u * (3 - 2 * u);
      const dest = measure(slot);
      box = from.map((value, i) => value + (dest[i] - value) * t);
      if (!cinematic) box[0] += Math.sin(t * Math.PI) * (dest[0] - from[0]) * .13;
      paint(box, old, t);
      if (u < 1) animation = requestAnimationFrame(tick);
      else arrive();
    }
    tick(start);
    return new Promise(resolve => { finish = resolve; });
  }

  return { move, get busy() { return flight.isConnected; } };
}
