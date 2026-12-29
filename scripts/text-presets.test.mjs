import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";
const compile = (source) =>
  ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
const url = (source) =>
  "data:text/javascript;base64," + Buffer.from(source).toString("base64");
const model = url(
  compile(
    await readFile(
      new URL("../src/features/design/layout-model.ts", import.meta.url),
      "utf8",
    ),
  ),
);
const geometry = url(
  compile(
    await readFile(
      new URL("../src/features/design/editing-geometry.ts", import.meta.url),
      "utf8",
    ),
  ).replace('"./layout-model"', JSON.stringify(model)),
);
const code = compile(
  await readFile(
    new URL("../src/features/design/text-presets.ts", import.meta.url),
    "utf8",
  ),
).replace('"./editing-geometry"', JSON.stringify(geometry));
const { TEXT_PRESETS, TEXT_CATEGORIES, presetTextBlocks } = await import(
  url(code)
);
const { FONT_IDS } = await import(model);
test("text styles have unique IDs, complete categories and existing printable fonts", () => {
  assert.equal(TEXT_PRESETS.length, 24);
  assert.equal(new Set(TEXT_PRESETS.map((p) => p.id)).size, 24);
  for (const category of TEXT_CATEGORIES)
    assert.equal(TEXT_PRESETS.filter((p) => p.category === category).length, 4);
  for (const preset of TEXT_PRESETS)
    for (const line of preset.lines) {
      assert(FONT_IDS.includes(line.font));
      assert(line.text.length > 0);
      assert(line.fontSize >= 8 && line.fontSize <= 96);
    }
});
test("preset compositions keep all boxes within margins on portrait, square and landscape books", () => {
  for (const preset of TEXT_PRESETS)
    for (const widthIn of [4, 8, 12])
      for (const ratio of [0.5, 1, 2]) {
        let counter = 0;
        const page = { appearance: { margin: 12 }, textBlocks: [] };
        const before = structuredClone(page);
        const boxes = presetTextBlocks(
          preset,
          page,
          widthIn,
          ratio,
          () => `text-${++counter}`,
        );
        assert.equal(boxes.length, preset.lines.length);
        assert.equal(new Set(boxes.map((b) => b.id)).size, boxes.length);
        for (const b of boxes) {
          assert(b.x >= 12 && b.y >= 11.999);
          assert(b.x + b.width <= 88.001 && b.y + b.height <= 88.001);
          assert(b.fontSize >= 8 && b.fontSize <= 96);
          assert(b.height >= 2);
        }
        for (let i = 1; i < boxes.length; i++)
          assert(boxes[i].y >= boxes[i - 1].y + boxes[i - 1].height);
        assert.deepEqual(page, before);
      }
});
test("locked pages and capacity limits refuse the entire preset without allocating partial text", () => {
  const preset = TEXT_PRESETS.find((p) => p.lines.length === 3);
  let count = 0;
  const id = () => `id-${++count}`;
  assert.equal(presetTextBlocks(preset, { locked: true }, 8, 1, id), null);
  assert.equal(count, 0);
  assert.equal(
    presetTextBlocks(preset, { textBlocks: Array(18).fill({}) }, 8, 1, id),
    null,
  );
  assert.equal(count, 0);
  assert.equal(
    presetTextBlocks(preset, { textBlocks: Array(17).fill({}) }, 8, 1, id)
      .length,
    3,
  );
  assert.equal(count, 3);
});
test("each insertion has fresh IDs and preserves content and all supported formatting", () => {
  let n = 0;
  const preset = TEXT_PRESETS.find((p) => p.id === "our-story");
  const first = presetTextBlocks(preset, {}, 8, 1, () => String(++n)),
    second = presetTextBlocks(preset, {}, 8, 1, () => String(++n));
  assert(!first.some((a) => second.some((b) => a.id === b.id)));
  assert.equal(first[0].bold, true);
  assert.equal(first[1].font, "great-vibes");
  assert.equal(first[0].text, preset.lines[0].text);
  assert(first.every((b) => b.align === "center"));
});
