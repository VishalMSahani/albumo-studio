import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
export async function verifyApproval({
  command,
  evaluate,
  waitFor,
  click,
  fixture,
  calls,
  cartAdds,
  project,
  artifacts,
}) {
  const screenshot = async (name) =>
    writeFile(
      path.join(artifacts, name + ".png"),
      Buffer.from(
        (await command("Page.captureScreenshot", { format: "png" })).data,
        "base64",
      ),
    );
  const qualityCount = () =>
    calls.filter((url) => url.endsWith("/quality")).length;
  const consent = "[role=dialog] .proof-confirm input";
  const disabled = (label) =>
    evaluate(
      `Array.from(document.querySelectorAll('[role=dialog] button')).find(b=>b.textContent.trim()===${JSON.stringify(label)})?.disabled`,
    );
  const approve = async () => {
    assert(
      await disabled("Approve this design"),
      "Explicit consent is required",
    );
    assert(
      await disabled("Add to cart"),
      "Cart is blocked before design approval",
    );
    await evaluate(
      `document.querySelector(${JSON.stringify(consent)}).click()`,
    );
    await click("Approve this design");
    await waitFor(
      "document.querySelector('[aria-label=\"Design approval\"]')?.textContent.includes('approved by you')",
    );
    assert.equal(
      fixture.proofRevision,
      project.revision,
      "Approval records the current saved revision",
    );
    assert.equal(await disabled("Add to cart"), false);
  };
  assert.equal(qualityCount(), 0, "Editing does not fetch a review");
  await click("Preview book");
  await waitFor(
    "document.querySelector('[aria-label=\"Album review\"]')?.textContent.includes('Some photos appear more than once')",
  );
  assert(qualityCount() > 0, "Preview loads the saved album review");
  await evaluate(
    "document.querySelector('[aria-label=\"Album details and review\"] summary').click()",
  );
  const summary = await evaluate(
    "document.querySelector('[aria-label=\"Album details and review\"]').textContent",
  );
  assert(
    summary.includes("Copies") &&
      summary.includes("Pages") &&
      summary.includes(fixture.project.configuration.productName),
    "Preview includes album choices",
  );
  assert(
    !/DPI|bleed|supplier|minimum resolution|effective DPI/i.test(summary),
    "Preview uses customer language",
  );
  await screenshot("studio-preview-details-desktop");
  const count = qualityCount();
  await click("Review & continue");
  await waitFor(`!!document.querySelector(${JSON.stringify(consent)})`);
  assert(
    await evaluate(
      "document.querySelector('[role=dialog]').textContent.includes('I have reviewed and approve this design.')",
    ),
  );
  assert(
    await evaluate(
      "document.querySelectorAll('[role=dialog] input[type=checkbox]').length===1",
    ),
    "One consent checkbox only",
  );
  assert(
    await evaluate(
      "!/(Photo checks|print details|DPI|bleed|Copies|Photo checks complete|Album details)/i.test(document.querySelector('[role=dialog]').textContent)",
    ),
    "Approval contains no technical or album details",
  );
  await screenshot("studio-approval-desktop");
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
  await click("Review & continue");
  await waitFor(`!!document.querySelector(${JSON.stringify(consent)})`);
  assert.equal(
    qualityCount(),
    count,
    "Opening and reopening consent does not refetch previews or the review",
  );
  for (const width of [390, 320]) {
    await command("Emulation.setDeviceMetricsOverride", {
      width,
      height: 844,
      deviceScaleFactor: 1,
      mobile: true,
    });
    await delay(250);
    assert(
      await evaluate(
        `innerWidth<=${width + 1}&&document.documentElement.scrollWidth<=innerWidth+1`,
      ),
      "Approval fits mobile " + width,
    );
    assert(
      await evaluate(
        "(()=>{const r=document.querySelector('[role=dialog]').getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight+1&&r.left>=0&&r.right<=innerWidth+1})()",
      ),
      "Approval stays inside the viewport",
    );
    await screenshot("studio-approval-mobile-" + width);
  }
  await approve();
  await click("Back to preview");
  await waitFor("!document.querySelector('[role=dialog]')");
  await click("Back to editing");
  await waitFor("!!document.querySelector('.book-library:not([hidden])')");
  await click("Text");
  await waitFor("[...document.querySelectorAll('button')].some(button => button.textContent.trim() === 'Add text box' && button.getClientRects().length > 0)");
  const saveCount = fixture.saveCount;
  const location = await evaluate(`(() => {
    const button = [...document.querySelectorAll('button')].find(element => element.textContent.trim() === 'Add text box');
    button.scrollIntoView({ block: 'nearest' });
    const rect = button.getBoundingClientRect();
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  })()`);
  for (const type of ["mousePressed", "mouseReleased"])
    await command("Input.dispatchMouseEvent", { type, ...location, button: "left", clickCount: 1 });
  for (let i = 0; i < 70 && fixture.saveCount === saveCount; i++)
    await delay(100);
  assert(fixture.saveCount > saveCount, "Design change saved. " + await evaluate(`JSON.stringify({
    alert: document.querySelector('[role=alert]')?.textContent,
    save: document.querySelector('[data-designer-header] [role=status]')?.textContent,
    textBoxes: document.querySelectorAll('.book-stage [data-text-id]').length,
    target: document.elementFromPoint(${location.x},${location.y})?.outerHTML.slice(0,180),
    draftCount: Object.keys(localStorage).filter(key => key.startsWith('albumo:design-draft:v1:')).length,
  })`));
  await click("Preview book");
  await waitFor("!!document.querySelector('[aria-label=\"Album review\"]')");
  await click("Review & continue");
  await waitFor(
    `!!document.querySelector(${JSON.stringify(consent)})&&!document.querySelector(${JSON.stringify(consent)}).disabled`,
  );
  assert.equal(
    await evaluate(
      `document.querySelector(${JSON.stringify(consent)}).checked`,
    ),
    false,
    "A new saved version needs fresh consent",
  );
  assert.equal(
    await disabled("Add to cart"),
    true,
    "Old approval cannot enable cart for an edited design",
  );
  await approve();
  await command("Fetch.enable", {
    patterns: [
      { urlPattern: "http://localhost:3000/cart", requestStage: "Request" },
    ],
  });
  await click("Add to cart");
  await waitFor(
    "location.href==='http://localhost:3000/cart'&&document.body.textContent.includes('Checkout handoff verified')",
  );
  assert.equal(cartAdds.length, 1);
  assert.equal(cartAdds[0].baseRevision, project.revision);
  await command("Fetch.disable");
  console.log(
    "PASS preview-only plain-language details, consent-only approval, mobile fit, no refetch on popup reopen, fresh approval after edits and current-revision cart handoff",
  );
}
