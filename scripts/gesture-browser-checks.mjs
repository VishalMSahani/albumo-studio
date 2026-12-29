import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
export async function verifyGestures({
  command,
  evaluate,
  waitFor,
  click,
  fixture,
  artifacts,
}) {
  const page =
    '[data-page-canvas][data-page-index="0"][data-drop-enabled=true]';
  const photo = '[aria-label="Select page 1 photo space 1"]';
  const element = page + " [aria-label=Element]";
  const rect = (selector) =>
    evaluate(
      `document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect().toJSON()`,
    );
  const mouse = (type, x, y) =>
    command("Input.dispatchMouseEvent", {
      type,
      x,
      y,
      button: "left",
      buttons: type === "mouseReleased" ? 0 : 1,
      clickCount: 1,
    });
  const saveAfter = async (fn) => {
    const count = fixture.saveCount;
    await fn();
    for (let i = 0; i < 60 && fixture.saveCount === count; i++)
      await delay(100);
    assert(fixture.saveCount > count, "Gesture saves after completion");
    await delay(150);
  };
  const dismiss = async () => {
    await evaluate(
      "(document.querySelector('[role=dialog] input,[role=dialog] button') || document.querySelector('[role=dialog]'))?.focus()",
    );
    await command("Input.dispatchKeyEvent", {
      type: "keyDown",
      key: "Escape",
      code: "Escape",
      windowsVirtualKeyCode: 27,
    });
    await command("Input.dispatchKeyEvent", {
      type: "keyUp",
      key: "Escape",
      code: "Escape",
      windowsVirtualKeyCode: 27,
    });
    await waitFor("!document.querySelector('[role=dialog]')");
  };
  const drop = async (kind, id, x, y) =>
    evaluate(
      `(()=>{const p=document.querySelector(${JSON.stringify(page)}),r=p.getBoundingClientRect(),d=new DataTransfer();d.setData('application/albumo-${kind}',${JSON.stringify(id)});const target=document.elementFromPoint(r.x+r.width*${x}/100,r.y+r.height*${y}/100);for(const type of ['dragover','drop'])target.dispatchEvent(new DragEvent(type,{bubbles:true,cancelable:true,dataTransfer:d,clientX:r.x+r.width*${x}/100,clientY:r.y+r.height*${y}/100}));})()`,
    );
  await waitFor(`!!document.querySelector(${JSON.stringify(photo)})`);
  await delay(500);
  await evaluate(`document.querySelector(${JSON.stringify(photo)}).click()`);
  await saveAfter(() => drop("photo", fixture.photos[10].id, 25, 50));
  assert.equal(
    fixture.design.pages[0].photos[0].assetId,
    fixture.photos[10].id,
    "Drops reach a selected frame",
  );
  const beforeInvalid = JSON.stringify(fixture.design);
  await drop("photo", "unknown-photo", 25, 50);
  await drop("element", "unknown-element", 50, 50);
  await drop("photo", fixture.photos[11].id, 1, 1);
  await delay(2100);
  assert.equal(
    JSON.stringify(fixture.design),
    beforeInvalid,
    "Foreign IDs and drops outside a photo frame do not change the album",
  );
  await click("Elements");
  await waitFor(
    "!!document.querySelector('[aria-label=\"Add Paris illustration element\"]')",
  );
  assert(
    await evaluate(
      '!document.querySelector(\'[aria-label^="Drag "][aria-label$=" to page"]\')',
    ),
    "Library tiles have no drag icon buttons",
  );
  assert(
    await evaluate("!document.querySelector('.editor-progress')"),
    "Progress no longer consumes a canvas row",
  );
  await evaluate(
    "document.querySelector('[aria-label^=\"Album progress, step\"]').click()",
  );
  await waitFor(
    "!!document.querySelector('[role=dialog] [aria-current=step]')",
  );
  assert(
    await evaluate(
      "document.querySelector('[role=dialog] [aria-current=step]').textContent.includes('Design')",
    ),
    "Header progress keeps the current step",
  );
  await evaluate(
    "document.querySelector('[aria-label^=\"Album progress, step\"]').focus()",
  );
  await command("Input.dispatchKeyEvent", {
    type: "keyDown",
    key: "Escape",
    code: "Escape",
    windowsVirtualKeyCode: 27,
  });
  await command("Input.dispatchKeyEvent", {
    type: "keyUp",
    key: "Escape",
    code: "Escape",
    windowsVirtualKeyCode: 27,
  });
  await waitFor("!document.querySelector('[role=dialog]')");
  let p = await rect(page),
    g;
  await evaluate(
    "document.querySelector('[aria-label=\"Add Paris illustration element\"]').parentElement.dispatchEvent(new DragEvent('dragstart',{bubbles:true,dataTransfer:new DataTransfer()}))",
  );
  await saveAfter(() =>
    drop("element", "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", 98, 98),
  );
  assert.equal(
    fixture.design.pages[0].elements.length,
    1,
    "Dragging an element tile places it exactly once",
  );
  let placed = fixture.design.pages[0].elements[0];
  assert(
    placed.x + placed.width <= 94.001 && placed.y + placed.height <= 94.001,
    "Dropped element stays inside margin",
  );
  assert(
    await evaluate(
      "!!document.querySelector('.editor-inspector.panel-elements')",
    ),
    "Drag keeps the selected library tab",
  );
  const original = { ...placed };
  g = await rect(element);
  p = await rect(page);
  await saveAfter(async () => {
    const saves = fixture.saveCount;
    await mouse("mousePressed", g.x + g.width / 2, g.y + g.height / 2);
    await mouse("mouseMoved", p.x - 20, p.y - 20);
    await delay(100);
    const live = await rect(page + " [data-element-id]");
    assert(live.x < g.x - 20, "Element artwork follows pointer before release");
    await delay(1900);
    assert.equal(fixture.saveCount, saves, "No writes during pointer movement");
    await mouse("mouseReleased", p.x - 20, p.y - 20);
  });
  assert(
    Math.abs(fixture.design.pages[0].elements[0].x - 6) < 0.001 &&
      Math.abs(fixture.design.pages[0].elements[0].y - 6) < 0.001,
    "Movement clamps to top and left margins",
  );
  await saveAfter(() => click("Undo"));
  assert.deepEqual(
    fixture.design.pages[0].elements[0],
    original,
    "One undo restores the entire movement",
  );
  await evaluate(`document.querySelector(${JSON.stringify(photo)}).click()`);
  await click("Position");
  await waitFor("!!document.querySelector('[role=dialog] input')");
  // Escape cancels a live frame move without adding a save or undo entry.
  await dismiss();
  const unchanged = JSON.stringify(fixture.design),
    savesBeforeCancel = fixture.saveCount;
  g = await rect(photo);
  p = await rect(page);
  await mouse("mousePressed", g.x + g.width / 2, g.y + g.height / 2);
  await mouse("mouseMoved", g.x + g.width / 2 + 20, g.y + g.height / 2);
  await command("Input.dispatchKeyEvent", {
    type: "keyDown",
    key: "Escape",
    code: "Escape",
    windowsVirtualKeyCode: 27,
  });
  await command("Input.dispatchKeyEvent", {
    type: "keyUp",
    key: "Escape",
    code: "Escape",
    windowsVirtualKeyCode: 27,
  });
  await mouse("mouseReleased", g.x + g.width / 2 + 20, g.y + g.height / 2);
  await delay(2100);
  assert.equal(
    fixture.saveCount,
    savesBeforeCancel,
    "Cancelled movement does not save",
  );
  assert.equal(
    JSON.stringify(fixture.design),
    unchanged,
    "Escape restores the previous frame",
  );
  await click("Position");
  await waitFor("!!document.querySelector('[role=dialog] input')");
  // Shrink the frame first so it can move within the page.
  await saveAfter(() =>
    evaluate(
      `(()=>{const e=[...document.querySelectorAll('[role=dialog] input[type=number]')][2];Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,'30');e.dispatchEvent(new Event('input',{bubbles:true}));e.blur()})()`,
    ),
  );
  await dismiss();
  const frameBefore = structuredClone(fixture.design.pages[0].frames[0]);
  g = await rect(photo);
  p = await rect(page);
  await saveAfter(async () => {
    await mouse("mousePressed", g.x + g.width / 2, g.y + g.height / 2);
    await mouse("mouseMoved", p.right + 20, p.bottom + 20);
    await mouse("mouseReleased", p.right + 20, p.bottom + 20);
  });
  let f = fixture.design.pages[0].frames[0];
  assert(
    f.x + f.width <= 94.001 && f.y + f.height <= 94.001,
    "Photo frame stays within margins",
  );
  await saveAfter(() => click("Undo"));
  assert.deepEqual(
    fixture.design.pages[0].frames[0],
    frameBefore,
    "Frame movement is one undo",
  );
  await click("Move to trim");
  g = await rect(photo);
  const boundaryPage = await rect(page);
  await saveAfter(async () => {
    await mouse("mousePressed", g.x + g.width / 2, g.y + g.height / 2);
    await mouse("mouseMoved", boundaryPage.right + 20, boundaryPage.bottom + 20);
    await waitFor("document.querySelector('[data-risk-message]').getClientRects().length > 0");
    await mouse("mouseReleased", boundaryPage.right + 20, boundaryPage.bottom + 20);
  });
  assert(fixture.design.pages[0].frames[0].x + fixture.design.pages[0].frames[0].width > 99);
  await saveAfter(() => click("Undo"));
  await click("Move to trim");
  assert.equal(await evaluate("document.querySelectorAll('[aria-label=\"Resize handles\"] button').length"), 4);
  // Drag resize handle and keep the resulting frame within the content box.
  g = await rect('[aria-label="Resize select page 1 photo space 1"]');
  p = await rect(page);
  await saveAfter(async () => {
    await mouse("mousePressed", g.x + g.width / 2, g.y + g.height / 2);
    await mouse("mouseMoved", p.right + 40, p.bottom + 40);
    await mouse("mouseReleased", p.right + 40, p.bottom + 40);
  });
  f = fixture.design.pages[0].frames[0];
  assert(
    f.x + f.width <= 94.001 && f.y + f.height <= 94.001,
    "Resize remains within margin",
  );
  await saveAfter(() => click("Undo"));
  await click("Crop");
  await waitFor("!!document.querySelector('[aria-label=\"Zoom (%) slider\"]')");
  const slider = await evaluate(
    `document.querySelector('[aria-label="Zoom (%) slider"]').closest('.group').querySelector('.touch-none').getBoundingClientRect().toJSON()`,
  );
  const cropBefore = structuredClone(fixture.design.pages[0].photos[0]);
  await saveAfter(async () => {
    const saves = fixture.saveCount;
    await mouse("mousePressed", slider.x + 2, slider.y + slider.height / 2);
    await mouse(
      "mouseMoved",
      slider.x + slider.width * 0.6,
      slider.y + slider.height / 2,
    );
    await delay(1900);
    assert.equal(
      fixture.saveCount,
      saves,
      "Slider does not autosave midway through a gesture",
    );
    await mouse(
      "mouseReleased",
      slider.x + slider.width * 0.6,
      slider.y + slider.height / 2,
    );
  });
  assert(
    fixture.design.pages[0].photos[0].zoom > 1.5,
    "Crop slider previews and commits zoom",
  );
  await dismiss();
  await saveAfter(() => click("Undo"));
  assert.deepEqual(
    fixture.design.pages[0].photos[0],
    cropBefore,
    "Slider movement is one undo",
  );
  await click("Crop");
  await click("Drag photo");
  await dismiss();
  await waitFor(
    "!!document.querySelector('[aria-label=\"Drag photo inside frame\"]')",
  );
  const cropFrame = structuredClone(fixture.design.pages[0].frames[0]);
  g = await rect('[aria-label="Drag photo inside frame"]');
  await saveAfter(async () => {
    await mouse("mousePressed", g.x + g.width / 2, g.y + g.height / 2);
    await mouse("mouseMoved", g.x + g.width / 2 + 45, g.y + g.height / 2);
    await mouse("mouseReleased", g.x + g.width / 2 + 45, g.y + g.height / 2);
  });
  assert.notEqual(
    fixture.design.pages[0].photos[0].x,
    cropBefore.x,
    "Dragging inside frame changes crop",
  );
  assert.deepEqual(
    fixture.design.pages[0].frames[0],
    cropFrame,
    "Crop dragging preserves frame",
  );
  await saveAfter(() => click("Undo"));
  assert.deepEqual(
    fixture.design.pages[0].photos[0],
    cropBefore,
    "Crop dragging is one undo",
  );
  await writeFile(
    path.join(artifacts, "studio-drag-controls.png"),
    Buffer.from(
      (await command("Page.captureScreenshot", { format: "png" })).data,
      "base64",
    ),
  );
  await click("Crop");
  await click("Done repositioning");
  await dismiss();
  await evaluate("document.querySelector('.open-book button[aria-label=Element]').click()");
  const originalElement = structuredClone(fixture.design.pages[0].elements[0]);
  await click("Trim frame");
  await waitFor("!!document.querySelector('input[aria-label=\"Trim bottom edge\"]')");
  await evaluate("document.querySelector('input[aria-label=\"Trim bottom edge\"]').focus()");
  for (const type of ["keyDown", "keyUp"]) {
    await command("Input.dispatchKeyEvent", { type, key: "ArrowRight", code: "ArrowRight", windowsVirtualKeyCode: 39 });
  }
  await saveAfter(() => click("Apply trim"));
  const trimmed = fixture.design.pages[0].elements.find(element => element.id === originalElement.id);
  assert(trimmed.height < originalElement.height && trimmed.y === originalElement.y);
  assert(Math.abs(trimmed.height * 100 / trimmed.frameCrop.height - originalElement.height) < .001,
    "Frame trim preserves the printed scale");
  await dismiss();
  await saveAfter(() => click("Undo"));
  await command("Emulation.setDeviceMetricsOverride", {
    width: 390,
    height: 844,
    deviceScaleFactor: 1,
    mobile: true,
  });
  await command("Emulation.setTouchEmulationEnabled", { enabled: true });
  await delay(400);
  await evaluate(
    "document.querySelector('[aria-label=\"Add Paris illustration element\"]').scrollIntoView({block:'nearest'})",
  );
  p = await rect(page);
  g = await rect('[aria-label="Add Paris illustration element"]');
  const scrollBefore = await evaluate(`(() => {
    let el=document.querySelector('[aria-label="Add Paris illustration element"]');
    while(el && !(el.scrollHeight>el.clientHeight && ['auto','scroll'].includes(getComputedStyle(el).overflowY))) el=el.parentElement;
    window.__tileScroll=el; return el?.scrollTop ?? 0;
  })()`);
  await command("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x: g.x + g.width / 2, y: g.y + g.height / 2 }],
  });
  await command("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: [
      { x: g.x + g.width / 2, y: Math.min(830, g.y + g.height / 2 + 35) },
    ],
  });
  await delay(50);
  await command("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: [
      { x: g.x + g.width / 2, y: Math.min(840, g.y + g.height / 2 + 75) },
    ],
  });
  await command("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await delay(350);
  assert(
    await evaluate(`window.__tileScroll?.scrollTop < ${scrollBefore}`),
    "A normal swipe still scrolls the tile library",
  );
  await evaluate(
    "document.querySelector('[aria-label=\"Add Paris illustration element\"]').scrollIntoView({block:'nearest'})",
  );
  g = await rect('[aria-label="Add Paris illustration element"]');
  const count = fixture.design.pages[0].elements.length;
  await saveAfter(async () => {
    await command("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x: g.x + g.width / 2, y: g.y + g.height / 2 }],
    });
    await delay(350);
    await command("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x: p.x + p.width * 0.5, y: p.y + p.height * 0.5 }],
    });
    await delay(100);
    await command("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
  });
  assert.equal(
    fixture.design.pages[0].elements.length,
    count + 1,
    "Touch hold drags a tile directly without an icon or duplicate placement",
  );
  assert(
    await evaluate("document.documentElement.scrollWidth<=innerWidth+1"),
    "Gesture controls fit mobile",
  );
  await writeFile(
    path.join(artifacts, "studio-drag-mobile.png"),
    Buffer.from(
      (await command("Page.captureScreenshot", { format: "png" })).data,
      "base64",
    ),
  );
  console.log(
    "PASS native photo drop, direct element tile placement, margin movement and resize, crop drag, sliders, single undo and deferred autosave",
  );
}
