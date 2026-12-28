import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createPortraitMemory } from "../js/portrait-memory.js";
import { createLinePicker } from "../js/portrait-dialogue.js";
import { packPortrait } from "../js/portrait-model.js";

test("portrait uploads retain the optional eye atlas without including the studio originals", () => {
  const { profile } = JSON.parse(readFileSync(new URL("../api/content.json", import.meta.url)));
  const model = JSON.parse(readFileSync(new URL("../" + profile.portraitModel, import.meta.url)));
  const { layers } = model;
  const atlas = "data:image/webp;base64,QUJD";
  const packed = packPortrait({
    ...model, src: "original",
    layers: { ...layers, eyeKit: atlas, background: "background", subject: "composite" },
  });
  assert.equal(packed.layers.eyeKit, atlas);
  assert.equal(packed.src, undefined);
  assert.equal(packed.layers.background, undefined);
  assert.equal(packed.layers.subject, undefined);
  delete packed.layers.eyeKit;
  assert.deepEqual(packPortrait(packed), packed);
  packed.layers.eyeKit = "https://example.org/missing.webp";
  assert.throws(() => packPortrait(packed), /内嵌/);
});

test("both views share one impression, but a new page starts fresh", () => {
  const memory = createPortraitMemory();
  assert.equal(memory.touch("cheek", 1, 0, "scene"), "surprise");
  assert.equal(memory.touch("cheek", 1, 2500, "pet"), "frown");
  assert.equal(memory.recall(3000).place, "pet");
  assert.equal(memory.recall(3000).kind, "wary");
  assert.equal(memory.touch("cheek", 1, 3500, "scene"), "dodge");
  assert.equal(memory.touch("pat", -1, 4000, "pet"), "pat");
  assert.equal(memory.recall(4500).kind, "pat");
  assert.equal(memory.approach(1, 4800), false);
  assert.equal(createPortraitMemory().recall(5000), null);
});

test("only a quick repeat on the same side makes the character wary", () => {
  const memory = createPortraitMemory();
  for (const [side, now] of [[1, 10], [-1, 100], [-1, 3200]]) {
    assert.equal(memory.touch("cheek", side, now, "scene"), "surprise");
  }
  assert.equal(memory.touch("cheek", -1, 3300, "scene"), "frown");
  assert.equal(memory.approach(-1, 4000), false);
  assert.equal(memory.approach(0, 4100), false);
  assert.equal(memory.approach(1, 4200), false);
  assert.equal(memory.approach(-1, 4400), true);
  memory.approach(0, 4500);
  assert.equal(memory.approach(-1, 4700), false);
  assert.ok(memory.recall(15000).strength < memory.recall(5000).strength);
  assert.equal(memory.recall(23300), null);
});

test("each configured scene plays three distinct lines per round, even when interleaved", () => {
  const { dialogue, researchSpots } = JSON.parse(readFileSync(new URL("../api/content.json", import.meta.url)));
  const groups = [...Object.values(dialogue).filter(Array.isArray), ...researchSpots.map(entry => entry.lines)];
  for (const random of [() => 0, () => .999, Math.random]) {
    const pick = createLinePicker(random);
    const history = groups.map(() => []);
    for (let i = 0; i < 60; i++) {
      groups.forEach((lines, index) => {
        const previous = history[index];
        const line = pick(lines);
        assert.ok(line.trim());
        assert.notEqual(line, previous.at(-1));
        previous.push(line);
        if (i % 3 === 2) {
          assert.equal(new Set(lines).size, 3);
          assert.deepEqual(previous.slice(-3).sort(), [...lines].sort());
        }
      });
    }
  }
});
