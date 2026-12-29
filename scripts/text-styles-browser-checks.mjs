import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
export async function verifyTextStyles({
  command,
  evaluate,
  waitFor,
  click,
  fixture,
  artifacts,
}) {
  const select = async (label, key) => {
    await evaluate(
      `(()=>{const e=document.querySelector('[aria-label="'+${JSON.stringify(label)}+'"]');(e.matches('button')?e:e.querySelector('button')).click()})()`,
    );
    await waitFor(
      `!!document.querySelector('[role=option][data-key="${key}"]')`,
    );
    await evaluate(
      `document.querySelector('[role=option][data-key="${key}"]').click()`,
    );
  };
  const saveAfter = async (fn) => {
    const count = fixture.saveCount;
    await fn();
    for (let i = 0; i < 70 && fixture.saveCount === count; i++)
      await delay(100);
    assert(fixture.saveCount > count, "Text change saves");
    await delay(100);
  };
  const input = async (selector, value) =>
    evaluate(
      `(()=>{const e=document.querySelector(${JSON.stringify(selector)});Object.getOwnPropertyDescriptor(e.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event('input',{bubbles:true}));e.blur()})()`,
    );
  const shot = async (name) =>
    writeFile(
      path.join(artifacts, name + ".png"),
      Buffer.from(
        (await command("Page.captureScreenshot", { format: "png" })).data,
        "base64",
      ),
    );
  async function checkTextbox(selector, expectedName) {
    const { root } = await command("DOM.getDocument");
    const { nodeId } = await command("DOM.querySelector", {
      nodeId: root.nodeId,
      selector,
    });
    const { nodes } = await command("Accessibility.getPartialAXTree", {
      nodeId,
      fetchRelatives: false,
    });
    assert.equal(nodes[0].role.value, "textbox");
    assert.equal(nodes[0].name?.value, expectedName);
  }
  await evaluate(
    "[...document.querySelectorAll('button')].find(e=>e.textContent.trim().startsWith('Next')).click()",
  );
  await delay(450);
  await checkTextbox('.editor-inspector input[placeholder="Search filename"]', "Find a photo");
  await click("Text");
  await waitFor(
    "!!document.querySelector('[aria-label=\"Text style presets\"]')",
  );
  assert.equal(
    await evaluate(
      "document.querySelectorAll('[aria-label=\"Text style presets\"] button').length",
    ),
    8,
    "Only the first eight styles mount initially",
  );
  const captionSelector = '.editor-inspector input[maxlength="300"]';
  assert(
    await evaluate(`!document.querySelector('${captionSelector}').closest('details').open`),
    "Caption controls start collapsed",
  );
  await select("Text style category", "Travel");
  assert.equal(
    await evaluate(
      "document.querySelectorAll('[aria-label=\"Text style presets\"] button').length",
    ),
    4,
  );
  await input('[aria-label="Find a text style"]', "no such style");
  await waitFor("document.body.textContent.includes('No matching styles')");
  await input('[aria-label="Find a text style"]', "");
  await select("Text style category", "Wedding");
  await evaluate("document.fonts.ready");
  await shot("studio-text-styles-desktop");
  // Caption dropdowns use the same styled controls as the toolbar.
  await evaluate(`(() => {
    const field = document.querySelector('${captionSelector}');
    field.closest('details').querySelector('summary').click();
    field.scrollIntoView({block:'center'});
    field.focus();
  })()`);
  await checkTextbox(captionSelector, "Caption");
  await evaluate(
    "document.querySelector('[aria-label=\"Caption font\"]').scrollIntoView({block:'nearest'})",
  );
  assert(
    await evaluate("[...document.querySelectorAll('.editor-inspector select')].every(e=>e.closest('[aria-hidden=true]')||e.getBoundingClientRect().width<=1)"),
    "Only hidden accessibility selects remain behind styled triggers",
  );
  await saveAfter(() => select("Caption font", "lora"));
  assert.equal(fixture.design.pages[0].appearance.font, "lora");
  await saveAfter(() => select("Caption size", "24"));
  assert.equal(fixture.design.pages[0].appearance.fontSize, 24);
  await saveAfter(() => select("Caption alignment", "right"));
  assert.equal(fixture.design.pages[0].appearance.align, "right");
  await saveAfter(() =>
    input('.editor-inspector input[maxlength="300"]', "Our wedding day"),
  );
  await evaluate(
    "(()=>{const e=document.querySelector('[aria-label=\"Caption font\"]');(e.matches('button')?e:e.querySelector('button')).click()})()",
  );
  await waitFor("!!document.querySelector('[role=option][data-key=lora]')");
  await shot("studio-caption-font-menu");
  await evaluate(
    "document.querySelector('[role=option][data-key=lora]').click()",
  );
  await evaluate(
    `document.querySelector('${captionSelector}').closest('details').querySelector('summary').click()`,
  );
  await input('[aria-label="Find a text style"]', "forever");
  assert.equal(
    await evaluate(
      "document.querySelectorAll('[aria-label=\"Text style presets\"] button').length",
    ),
    1,
    "Search filters categorized styles",
  );
  await saveAfter(() =>
    evaluate(
      "document.querySelector('[aria-label=\"Add Forever us text style\"]').click()",
    ),
  );
  let boxes = fixture.design.pages[0].textBlocks;
  assert.equal(boxes.length, 2, "A font pairing adds two editable boxes");
  assert.deepEqual(
    boxes.map((b) => b.font),
    ["great-vibes", "montserrat"],
  );
  const ids = boxes.map((b) => b.id);
  assert.equal(new Set(ids).size, 2);
  assert(
    await evaluate("!!document.querySelector('.editor-inspector.panel-text')"),
    "Applying a preset keeps the Text tab",
  );
  await saveAfter(() => click("Undo"));
  assert.equal(
    fixture.design.pages[0].textBlocks?.length ?? 0,
    0,
    "One undo removes the whole composition",
  );
  await saveAfter(() => click("Redo"));
  assert.deepEqual(
    fixture.design.pages[0].textBlocks.map((b) => b.id),
    ids,
    "Redo restores the same composition",
  );
  await saveAfter(() =>
    input("[data-studio-text-editor] textarea", "Forever, together"),
  );
  assert.equal(fixture.design.pages[0].textBlocks[0].text, "Forever, together");
  await saveAfter(() => select("Text font", "lora"));
  assert.equal(fixture.design.pages[0].textBlocks[0].font, "lora");
  assert.equal(
    fixture.design.pages[0].textBlocks[1].font,
    "montserrat",
    "Other parts remain independently editable",
  );
  await input('[aria-label="Find a text style"]', "");
  await select("Text style category", "Family");
  await evaluate(
    "document.querySelector('[aria-label=\"Select page 1 photo space 1\"]').click()",
  );
  for (const width of [390, 320]) {
    await command("Emulation.setDeviceMetricsOverride", {
      width,
      height: 844,
      deviceScaleFactor: 1,
      mobile: true,
    });
    await delay(300);
    await evaluate(
      "document.querySelector('[aria-label=\"Text style presets\"] button').scrollIntoView({block:'nearest'})",
    );
    await delay(100);
    assert(
      await evaluate(
        `innerWidth<=${width + 1}&&document.documentElement.scrollWidth<=innerWidth+1`,
      ),
      "Text styles fit mobile " + width,
    );
    assert(
      await evaluate(
        "document.querySelector('.book-object').getBoundingClientRect().height>40",
      ),
      "Style library leaves a visible canvas",
    );
    await shot("studio-text-styles-mobile-" + width);
  }
  await click("Preview book");
  await waitFor("!!document.querySelector('.is-preview')");
  assert(
    await evaluate(
      "![...document.querySelectorAll('[aria-label=\"Text style presets\"]')].some(el=>el.checkVisibility())",
    ),
    "Preview exposes no preset editing actions",
  );
  assert(
    fixture.design.pages[0].textBlocks[0].text === "Forever, together",
    "Preview preserves edited preset text",
  );
  console.log(
    "PASS styled caption and font dropdowns, category and search, editable font pairings, single undo/redo, saved preview and mobile text library",
  );
}
