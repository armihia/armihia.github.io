import { createCompanion } from "./companion.js";

const clamp = (x, min = 0, max = 1) => Math.min(max, Math.max(min, x));
function ease(x) {
  const t = clamp(x);
  return t * t * (3 - 2 * t);
}
function pulse(t, attack, hold, end) {
  return ease(t / attack) * (1 - ease((t - hold) / (end - hold)));
}

export function createMotion(frame, profile, labels, memory, dialogue) {
  const companion = createCompanion(frame, labels, profile.showCompanion !== false, interact, dialogue, active => {
    player = active;
    // Leave the collapsed mobile icon in a neutral pose, even mid-blink.
    if (companion.detached && !companion.visible) player?.draw({}, { resetHair: true });
    wake();
  });
  const pause = document.getElementById("pause-portrait");
  const stageButton = document.getElementById("scene-interact");
  const actor = document.getElementById("companion-actor");
  const card = document.getElementById("scene-card");
  const gain = profile.portraitMotion === "subtle" ? .58 : 1;
  let player, paused = false, animation, last = 0;
  let pointer, hover = false, interaction = -Infinity;
  let reaction = "", direction = 1, previousPose;
  let lastSlot, arrived = -Infinity, predicted = -Infinity;
  let blink = performance.now() + 1600;
  let closing = 0, opening = 0;
  let x = 0, y = 0, yaw = 0, pitch = 0, tilt = 0;

  function express(kind, side = 1) {
    if (!player || paused || closing) return;
    const now = performance.now();
    previousPose = player.pose;
    interaction = now;
    reaction = kind;
    direction = side;
    // A spontaneous blink shouldn't close the other eye during a wink.
    if (blink < interaction + 800) blink = interaction + 1800;
    wake();
  }

  function greet() {
    // Opening the scene is navigation. Preserve what happened to the pet.
    if (!memory.recall(performance.now())) express("wink");
  }

  function hit(event) {
    if (!player?.frame || !companion.visible || companion.travelling || paused || closing) return;
    // Use the current rendered pixels, including the photo's crop and moving hair.
    const rect = player.canvas.getBoundingClientRect();
    const u = (event.clientX - rect.left) / rect.width;
    const v = (event.clientY - rect.top) / rect.height;
    if (!(u >= 0 && v >= 0 && u < 1 && v < 1)) return;
    const { data, width, height } = player.frame;
    const pixel = Math.floor(v * height) * width + Math.floor(u * width);
    if (data[4 * pixel + 3] < 32) return;
    // Work in eye-relative coordinates so both tilted and frontal faces respond.
    const [cx, cy, distance, angle] = player.face;
    const dx = (u * player.width - cx) / distance, dy = (v * player.height - cy) / distance;
    const across = dx * Math.cos(angle) + dy * Math.sin(angle);
    const down = dy * Math.cos(angle) - dx * Math.sin(angle);
    const side = across < 0 ? -1 : 1;
    if (v * player.height > player.rig.chin[1]) return { part: "nod", side };
    if (down < -.36 || Math.abs(across) > 1.05) return { part: "pat", side };
    return { part: down < .30 ? "wink" : "cheek", side };
  }

  function interact(event) {
    if (!player || paused || closing || companion.travelling || !card.hidden) return;
    const keyboard = !event.detail && !event.pointerType;
    const target = keyboard ? { part: "cheek", side: 1 } : hit(event);
    if (!target) return;
    const now = performance.now();
    if (!keyboard) pointer = { x: event.clientX, y: event.clientY, time: now };
    const relieved = target.part === "pat" && memory.recall(now)?.kind === "wary";
    const action = memory.touch(target.part, target.side, now, companion.detached ? "pet" : "scene");
    // A click that immediately follows the anticipatory flinch completes
    // that gesture. Let its line finish instead of consuming a second one.
    const alreadyDodging = action === "dodge" && now - predicted < 550;
    predicted = -Infinity;
    if (alreadyDodging) return;
    express(action, target.side);
    dialogue.say(relieved ? "restore" : action);
  }
  stageButton.addEventListener("click", interact);

  function wake() {
    if (!animation && player && !document.hidden && !paused && companion.visible) {
      animation = requestAnimationFrame(tick);
    }
  }

  function draw(now) {
    const t = now / 1000;
    const dt = clamp((now - last) / 1000, 0, .16);
    last = now;
    const { canvas, art } = player;
    const rect = canvas.getBoundingClientRect();
    const side = companion.detached;
    if (!companion.travelling && lastSlot !== canvas.parentElement) {
      lastSlot = canvas.parentElement;
      arrived = now;
    }
    // Follow the pointer from the eyes, even when the character is moved across the page.
    const age = now - (pointer?.time ?? -Infinity);
    const attention = 1 - ease((age - 2400) / 1400);
    const dx = (pointer?.x ?? 0) - rect.left - rect.width * player.face[0] / player.width;
    const dy = (pointer?.y ?? 0) - rect.top - rect.height * player.face[1] / player.height;
    const idleX = side ? clamp((innerWidth / 2 - rect.left) / innerWidth, -.36, .36) : 0;
    const glance = Math.sin(.71 * t) * pulse(t % 9.5, .42, 1.56, 2.15);
    const tx = Math.tanh(dx / 255) * attention + (1 - attention) * (idleX + .42 * glance);
    const ty = Math.tanh(dy / 216) * attention + (1 - attention) * (side ? -.34 : -.09 * glance);
    const damp = (a, b, speed) => a + (b - a) * (1 - Math.exp(-speed * dt));
    x = damp(x, tx, 19);
    y = damp(y, ty, 19);
    yaw = damp(yaw, x, 5.8);
    pitch = damp(pitch, y, 5.2);
    const over = !side && !companion.expanded && hover;
    tilt = damp(tilt, companion.dragging ? -.48 : over ? (art ? .38 : -.25) : 0, 6);

    const since = now - interaction;
    const recent = memory.recall(now);
    const strength = recent ? recent.strength * ease((now - recent.at) / 240) : 0;
    const wary = recent?.kind === "wary" ? strength : 0;
    const relaxed = recent?.kind === "pat" ? strength : 0;
    const rememberedSide = recent?.side ?? 0;
    const glanceBack = card.hidden && !companion.dragging ? strength * pulse(now - arrived, 165, 480, 1320) : 0;
    const frown = reaction === "frown" ? pulse(since, 200, 500, 1180) : 0;
    const dodge = reaction === "dodge" ? pulse(since - 65, 165, 390, 1020) : 0;
    // Look at the approaching finger before turning away. Keep a little of
    // that posture as the same character moves between the page and the pet.
    const guard = .34 * wary + .56 * frown + .42 * dodge;
    const watch = clamp(.20 * wary + .66 * glanceBack + .64 * frown +
      (reaction === "dodge" ? pulse(since, 65, 350, 900) : 0));
    const smile = (1 - wary) * pulse(since, 210, 630, 1400);
    const wink = reaction === "wink" ? pulse(since, 110, 290, 485) : 0;
    const surprise = reaction === "surprise" ? pulse(since, 105, 230, 620) : 0;
    const nod = reaction === "nod" ? pulse(since, 180, 250, 570) : 0;
    const pat = reaction === "pat" ? pulse(since, 210, 440, 900) : 0;
    const lean = direction * (.58 * pat - .36 * surprise + .27 * wink)
      + rememberedSide * (.13 * relaxed - .17 * wary - .4 * frown - .74 * dodge);
    const turn = direction * (.34 * nod - .32 * surprise)
      - rememberedSide * (.26 * wary + .32 * frown + .67 * dodge);
    if (now > blink + 280) blink = now + 2450 + Math.random() * 3400;
    const shut = closing ? ease((now - closing) / 138) :
      Math.max(opening ? 1 - ease((now - opening - 45) / 206) : 0, pulse(now - blink, 96, 123, 247));
    const happy = gain * (smile * (art ? .79 : .61) + .24 * relaxed +
      (1 - wary) * ((over ? .12 : .03) + .22 * pulse(now - opening, 240, 570, 1180)));
    const amplitude = gain * (art ? 1 : .86);
    const mouth = dialogue.voice.mouth(now) * amplitude;
    const pose = {
      yaw: amplitude * (.63 * yaw + .027 * Math.sin(.87 * t) + turn),
      pitch: amplitude * (.50 * pitch + .047 * Math.sin(1.4 * t) + .49 * nod - .21 * surprise +
        .26 * pat + .16 * frown - .34 * dodge),
      roll: amplitude * (tilt + .155 * yaw + .043 * Math.sin(t) + lean),
      breath: .65 * gain * Math.sin(1.63 * t),
      gazeX: gain * (.89 * x * (1 - watch) + .82 * rememberedSide * watch + .012 * Math.sin(3.6 * t)),
      gazeY: gain * (.74 * y * (1 - watch) + .012 * Math.cos(3 * t)),
      blinkL: Math.max(shut, pat, direction < 0 ? wink : 0),
      blinkR: Math.max(shut, pat, direction > 0 ? wink : 0),
      browL: .28 * surprise + .13 * smile, browR: .39 * surprise, wide: .48 * surprise,
      knit: amplitude * guard, outer: .22 * amplitude * guard, sad: .66 * amplitude * guard,
      tight: .45 * amplitude * guard, cheek: happy * .42,
      squint: companion.dragging ? .48 : .055 * happy + amplitude * (.31 * guard + .14 * dodge),
      smileL: happy, smileR: happy * .92,
      jaw: .14 * surprise + .21 * mouth, round: .3 * surprise + .14 * mouth, part: .12 * mouth,
    };
    // Blend out the expression actually on screen if a new tap interrupts it.
    if (previousPose && since < 125) {
      const mix = ease(since / 125);
      for (const key of Object.keys(pose)) {
        pose[key] = previousPose[key] + mix * (pose[key] - previousPose[key]);
      }
    }
    player.draw(pose, { time: t });
  }

  function tick(now) {
    animation = null;
    if (!player || paused || document.hidden || !companion.visible) return;
    const active = now - (pointer?.time ?? -Infinity) < 1100 || now - interaction < 1500 ||
      now - opening < 1300 || now >= blink - 120 || now - arrived < 1350 || closing || dialogue.voice.speaking;
    // Keep movement responsive, but spend less time rendering idle poses.
    if (now - last >= (active ? 31 : 81) && (!companion.travelling || now - last >= 62)) draw(now);
    wake();
  }

  function resize(next, large, shut = false) {
    const { canvas, width, height, art } = next;
    const small = clamp(Math.round(frame.offsetWidth * Math.max(1.5, devicePixelRatio)), 208, 320);
    canvas.width = large ? clamp(Math.round(innerHeight * .74), 400, 640) : small;
    canvas.height = Math.round(canvas.width * height / width);
    canvas.style.setProperty("--portrait-offset", (art ? .255 : .29) * (width - height) / height * 100 + "%");
    next.draw(shut ? { blinkL: 1, blinkR: 1 } : next.pose || {}, { time: performance.now() / 1000, resetHair: true });
  }

  function mount(next, switched = false) {
    switched = switched && !paused;
    closing = 0;
    opening = switched && next ? performance.now() : -Infinity;
    interaction = -Infinity;
    previousPose = null;
    pause.hidden = !next;
    stageButton.hidden = !next || paused;
    stageButton.classList.remove("over-portrait");
    pause.textContent = paused ? labels.resumePortrait : labels.pausePortrait;
    if (next) resize(next, companion.expanded, switched);
    companion.setHero(next);
    wake();
  }

  window.addEventListener("pointermove", event => {
    if (!event.isPrimary) return;
    const now = performance.now();
    pointer = { x: event.clientX, y: event.clientY, time: now };
    if (event.pointerType !== "mouse" || event.buttons || !player || paused || closing ||
        !companion.visible || companion.travelling || companion.dragging || !card.hidden) return;
    const surface = companion.expanded ? stageButton : companion.detached ? actor : frame;
    const target = surface.contains(event.target) ? hit(event) : null;
    if (surface === stageButton) stageButton.classList.toggle("over-portrait", Boolean(target));
    const cheek = target?.part === "cheek" ? target.side : 0;
    if (memory.approach(cheek, now)) {
      predicted = now;
      express("dodge", cheek);
      if (surface !== frame) dialogue.say("dodge");
    }
  }, { passive: true });
  document.documentElement.addEventListener("pointerleave", () => { pointer = null; });
  document.addEventListener("visibilitychange", wake);
  frame.addEventListener("pointerenter", () => { hover = true; });
  frame.addEventListener("pointerleave", () => { hover = false; });
  frame.addEventListener("click", greet);
  frame.addEventListener("keydown", event => {
    if (["Enter", " "].includes(event.key)) {
      event.preventDefault();
      greet();
    }
  });
  pause.addEventListener("click", () => {
    paused = !paused;
    dialogue.pause(paused);
    stageButton.hidden = paused;
    pause.textContent = paused ? labels.resumePortrait : labels.pausePortrait;
    if (paused) player?.draw({}, { resetHair: true });
    wake();
  });

  return {
    mount,
    setPet(pet) {
      if (!pet?.art) return;
      resize(pet, false);
      companion.setPet(pet);
    },
    async expand(value) {
      if (!value && player) resize(player, false);
      await companion.expand(value);
      if (value && player && companion.expanded) resize(player, true);
    },
    get expanded() { return companion.expanded; },
    async closeEyes() {
      if (!player || paused || !companion.visible) return;
      closing = performance.now();
      await new Promise(resolve => setTimeout(resolve, 177));
    },
  };
}
