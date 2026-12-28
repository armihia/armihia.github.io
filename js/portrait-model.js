import { CanvasPortrait, hairOptions, readImage, validateRig } from "./vendor/anyportrait/canvas.js";

const required = ["back", "torso", "face", "fringe", "locks", "depth"];
const optional = ["eyelids", "eyeKit", "browMap", "earBind", "frameLock", "softLight", "browOpacity"];

// Keep just the five moving planes, geometry and expression maps. Never publish
// the workbench's full source photo, preview composite or unused backgrounds.
export function packPortrait({ rig, layers, physics, width, height }) {
  if (![width, height].every(n => Number.isInteger(n) && n > 0 && n <= 4096)
      || !required.every(key => layers?.[key])) {
    throw new Error("请导出包含分层贴图的映语角色 JSON。");
  }
  validateRig(rig, width, height);
  const packed = {};
  for (const key of [...required, ...optional]) {
    const source = layers[key];
    if (!source) continue;
    if (typeof source !== "string" || !/^data:image\/(jpeg|png|webp);base64,/i.test(source)) {
      throw new Error("角色贴图必须是内嵌的 JPEG、PNG 或 WebP。");
    }
    packed[key] = source;
  }
  return { width, height, rig, layers: packed, physics: hairOptions(physics) };
}

export async function decodePortrait(model) {
  const layers = {};
  await Promise.all(Object.entries(model.layers).map(async ([name, src]) => {
    const image = await readImage(src);
    const { naturalWidth: w, naturalHeight: h } = image;
    if (Math.max(w,h) > 4096 || (name === "face" && (w !== model.width || h !== model.height))) {
      throw new Error("角色贴图尺寸不符。");
    }
    layers[name] = image;
  }));
  return layers;
}

let mouth;
export async function createPortrait(data) {
  const model = packPortrait(data);
  const [layers, oral] = await Promise.all([
    decodePortrait(model), mouth ??= readImage("js/vendor/anyportrait/oral.jpg"),
  ]);
  const canvas = document.createElement("canvas");
  canvas.className = "live-portrait";
  canvas.setAttribute("aria-hidden", "true");
  const player = new CanvasPortrait(canvas, oral);
  player.use(layers.face, model.rig, layers);
  player.hair.settings = model.physics;
  // Geometry and textures are now in the player. Drop the full-size decoded images.
  player.material = null;
  player.palette = null;
  player.browMap = null;
  return player;
}
