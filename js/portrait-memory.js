// One instance per page. Keep only the latest impression, never a pointer trail.
const lifetime = 20_000;
const repeatWindow = 3_000;

export function createPortraitMemory() {
  let impression;
  let leftCheekArea = false;
  let anticipated = false;

  function recall(now) {
    if (!impression) return null;
    const age = now - impression.at;
    if (age >= lifetime) {
      impression = null;
      return null;
    }
    // Retain the expression through a change of view, then ease back to rest.
    const t = Math.max(0, (age - repeatWindow) / (lifetime - repeatWindow));
    return { ...impression, strength: 1 - t * t * (3 - 2 * t) };
  }

  function touch(part, side, now, place) {
    const last = recall(now);
    let kind = part;
    let action = part;
    if (part === "cheek") {
      const sameSide = last?.side === side;
      if (sameSide && last.kind === "wary") {
        kind = "wary";
        action = "dodge";
      } else if (sameSide && last.kind === "cheek" && now - last.at <= repeatWindow) {
        kind = "wary";
        action = "frown";
      } else action = "surprise";
    } else if (last?.kind === "wary" && part !== "pat") {
      // A wink or a nod doesn't erase the reason for being wary.
      return action;
    }
    impression = { kind, side, at: now, place };
    leftCheekArea = anticipated = false;
    return action;
  }

  // The mouse must actually leave and return. A prediction is not a new touch
  // and cannot extend the memory or keep triggering while the pointer lingers.
  function approach(cheekSide, now) {
    const last = recall(now);
    if (last?.kind !== "wary" || anticipated) return false;
    if (!cheekSide) leftCheekArea = true;
    if (!leftCheekArea || cheekSide !== last.side || now - last.at < 350) return false;
    anticipated = true;
    return true;
  }

  return { recall, touch, approach };
}
