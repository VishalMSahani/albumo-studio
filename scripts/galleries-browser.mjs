import assert from "node:assert/strict";
import { withGallerySandbox } from "./galleries-sandbox.mjs";
import {
  fixtureBusinessId,
  secondBusinessId,
  fixtureGalleryId,
  galleryFixture,
  readyGalleryPhotos,
} from "./galleries-fixture.mjs";
await withGallerySandbox(
  async ({
    state,
    origin,
    command,
    evaluate,
    wait,
    text,
    go,
    click,
    fill,
    check,
    focus,
    shot,
    until,
  }) => {
    const listRoute = `/business/galleries?businessId=${fixtureBusinessId}`;
    const buttonDisabled = (label) =>
      `(()=>{const e=[...document.querySelectorAll('button')].find(e=>e.textContent.trim()===${JSON.stringify(label)});return e&&e.matches(':disabled')})()`;
    const fieldValue = (name) =>
      evaluate(`document.querySelector('[name="${name}"]')?.value`);
    const addFiles = async (files) =>
      evaluate(
        `(()=>{const input=document.querySelector('input[type=file]');const transfer=new DataTransfer();for(const file of ${JSON.stringify(files)})transfer.items.add(new File([new Uint8Array(file.size||8)],file.name,{type:file.type}));input.files=transfer.files;input.dispatchEvent(new Event('change',{bubbles:true}));})()`,
      );
    const exactRetry = async (kind) => {
      await until(() => {
        const calls = state.galleryCalls.filter((call) => call.kind === kind);
        return (
          calls.length >= 2 &&
          calls.at(-1).body.requestId === calls.at(-2).body.requestId
        );
      }, kind + " retry received by fixture");
      const calls = state.galleryCalls.filter((call) => call.kind === kind);
      assert.ok(calls.length >= 2);
      assert.deepEqual(
        calls.at(-1).body,
        calls.at(-2).body,
        kind + " exact replay",
      );
    };
    state.contexts.get(fixtureBusinessId).business.status = "PENDING_SETUP";
    await go(listRoute);
    await wait(text("Activate your business to use galleries"));
    assert.equal(state.galleryCalls.length, 0);
    assert.equal(
      await evaluate(
        "!!document.querySelector('nav[aria-label=\"Business navigation\"] a[href*=" +
          JSON.stringify("/galleries") +
          "]')",
      ),
      false,
    );
    state.contexts.get(fixtureBusinessId).business.status = "ACTIVE";
    state.contexts.get(fixtureBusinessId).business.version++;
    for (let index = 0; index < 22; index++) {
      const id = crypto.randomUUID();
      const detail = galleryFixture(
        id,
        fixtureBusinessId,
        "List fixture " + index,
      );
      if (index % 2) detail.gallery.status = "CLOSED";
      state.galleries.set(id, detail);
    }
    await go(listRoute);
    await wait(text("Create a gallery"));
    await wait(text("Page 1 of 2"));
    await click("Next page");
    await wait(text("Page 2 of 2"));
    await click("Previous page");
    await evaluate(
      "(()=>{const el=document.querySelector('input[type=search]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,'List fixture 21');el.dispatchEvent(new Event('input',{bubbles:true}));})()",
    );
    await click("Search");
    await wait(text("List fixture 21"));
    await wait("document.querySelectorAll('[data-gallery-list] li').length===1");
    await evaluate(
      "(()=>{const el=[...document.querySelectorAll('label')].find(e=>e.textContent.startsWith('Status')).querySelector('select');el.value='DRAFT';el.dispatchEvent(new Event('change',{bubbles:true}));})()",
    );
    await wait(text("No galleries match these filters."));
    await go(listRoute);
    await wait(text("Create a gallery"));
    await fill("title", "Owner created gallery");
    await fill("clientName", "Private fixture client");
    let releaseCreate;
    state.galleryGate = {
      kind: "create",
      promise: new Promise((resolve) => {
        releaseCreate = resolve;
      }),
    };
    state.galleryInterrupt = { kind: "create", mode: "503" };
    try {
      await click("Create draft gallery");
      await wait(
        "document.querySelector('.gallery-create[aria-busy=true]')!==null",
      );
      await wait("document.querySelector('[name=title]').matches(':disabled')");
    } finally {
      state.galleryGate = null;
      releaseCreate();
    }
    await wait(text("It may already be saved"));
    assert.equal(await fieldValue("title"), "Owner created gallery");
    await click("Retry exact request");
    await wait(
      "location.pathname.startsWith('/business/galleries/') && document.querySelector('h1')?.textContent==='Owner created gallery'",
    );
    await exactRetry("create");
    const id = await evaluate("location.pathname.split('/').at(-1)");
    const detailRoute = `/business/galleries/${id}?businessId=${fixtureBusinessId}`;
    assert.equal(
      state.galleries.get(id).gallery.title,
      "Owner created gallery",
    );
    assert.equal(
      await evaluate(
        "document.querySelectorAll('nav[aria-label=\"Business navigation\"] a[aria-current=page]').length",
      ),
      1,
    );
    await fill("title", "My retained title");
    state.forceConflict = "update";
    await click("Save gallery details");
    await wait(text("Review the latest saved version"));
    assert.equal(await fieldValue("title"), "My retained title");
    await click("Review latest gallery");
    await wait(text("External saved title"));
    await click("Use reviewed version; keep my entries");
    assert.equal(await fieldValue("title"), "My retained title");
    state.galleryInterrupt = { kind: "update", mode: "unreadable" };
    await click("Save gallery details");
    await wait(text("It may already be saved"));
    await wait("document.querySelector('[name=title]').matches(':disabled')");
    await click("Retry exact request");
    await exactRetry("update");
    await wait(
      "document.querySelector('h1')?.textContent==='My retained title'",
    );
    await addFiles([
      { name: "bad.gif", type: "image/gif" },
      { name: "huge.jpg", type: "image/jpeg", size: 15 * 1024 * 1024 + 1 },
    ]);
    await wait(text("choose a JPEG, PNG or WebP"));
    await wait(text("at most 15 MB"));
    assert.equal(
      state.galleryCalls.filter((call) => call.kind === "upload").length,
      0,
    );
    await addFiles([
      { name: "fixture-one.jpg", type: "image/jpeg" },
      { name: "fixture-two.webp", type: "image/webp" },
    ]);
    await wait(text("Queued — not uploaded"));
    await wait(buttonDisabled("Publish gallery"));
    state.galleryInterrupt = { kind: "upload", mode: "503" };
    await click("Upload queued photos");
    await wait(text("Result unconfirmed — exact retry required"));
    state.galleryInterrupt = { kind: "complete", mode: "unreadable" };
    await click("Retry same upload");
    await until(
      () =>
        state.galleryCalls.filter((call) => call.kind === "complete").length ===
        1,
      "first completion",
    );
    await wait(text("Result unconfirmed — exact retry required"));
    await click("Retry same upload");
    await exactRetry("complete");
    await exactRetry("upload");
    await wait(text("Processing — not ready yet"));
    await wait(buttonDisabled("Publish gallery"));
    assert.equal(
      state.putCalls.length,
      1,
      "Completion retry must not PUT bytes again",
    );
    await click("Upload queued photos");
    await until(() => state.putCalls.length === 2, "second private upload");
    await wait(
      "document.querySelectorAll('[data-gallery-upload-queue] li').length===2 && [...document.querySelectorAll('[data-gallery-upload-queue] li')].every(e=>e.textContent.includes('Processing'))",
    );
    for (const put of state.putCalls) {
      assert.equal(put.cookie, undefined, "Signed PUT omits cookies");
      assert.equal(put.referrer, undefined, "Signed PUT has no referrer");
    }
    readyGalleryPhotos(state, id);
    await click("Refresh photos & selections");
    await wait(text("2 of 2 photos ready"));
    await wait(
      "[...document.querySelectorAll('[data-gallery-upload-queue] li')].every(e=>e.textContent.includes('Ready'))",
    );
    await shot("owner-upload-ready-desktop");
    await click("Remove from queue");
    await click("Remove from queue");
    const failedPhoto = {
      id: crypto.randomUUID(),
      filename: "processing-failed.jpg",
      status: "FAILED",
      width: null,
      height: null,
      previewUrl: null,
      errorCode: "FIXTURE_PROCESSING_FAILED",
      createdAt: new Date().toISOString(),
    };
    state.galleries.get(id).photos.push(failedPhoto);
    state.galleries.get(id).gallery.photoCount++;
    state.galleries.get(id).gallery.version++;
    await click("Refresh photos & selections");
    await wait(text("2 of 3 photos ready"));
    await wait(buttonDisabled("Publish gallery"));
    state.galleryInterrupt = { kind: "delete", mode: "unreadable" };
    await evaluate(
      "document.querySelector('[aria-label=\"Remove photo processing-failed.jpg\"]').click()",
    );
    await wait(text("It may already be saved"));
    await click("Retry exact request");
    await exactRetry("delete");
    await wait(text("2 of 2 photos ready"));
    const statusCount = state.galleryCalls.filter(
      (call) => call.kind === "status",
    ).length;
    await evaluate(
      "(()=>{const input=document.querySelector('input[type=file]');const transfer=new DataTransfer();transfer.items.add(new File([new Uint8Array(8)],'same-event.jpg',{type:'image/jpeg'}));input.files=transfer.files;input.dispatchEvent(new Event('change',{bubbles:true}));[...document.querySelectorAll('button')].find(e=>e.textContent.trim()==='Publish gallery').click();})()",
    );
    await wait(text("same-event.jpg"));
    await wait(buttonDisabled("Publish gallery"));
    assert.equal(
      state.galleryCalls.filter((call) => call.kind === "status").length,
      statusCount,
      "Queue acquisition synchronously fences publication before disabled state flushes",
    );
    await click("Remove from queue");
    await fill("clientName", "Private fixture client (reviewed)");
    let releaseMetadata;
    state.galleryGate = {
      kind: "update",
      promise: new Promise((resolve) => {
        releaseMetadata = resolve;
      }),
    };
    const updateCount = state.galleryCalls.filter(
      (call) => call.kind === "update",
    ).length;
    try {
      await evaluate(
        "(()=>{[...document.querySelectorAll('button')].find(e=>e.textContent.trim()==='Save gallery details').click();const input=document.querySelector('input[type=file]');const transfer=new DataTransfer();transfer.items.add(new File([new Uint8Array(8)],'blocked-during-save.jpg',{type:'image/jpeg'}));input.files=transfer.files;input.dispatchEvent(new Event('change',{bubbles:true}));})()",
      );
      await until(
        () =>
          state.galleryCalls.filter((call) => call.kind === "update").length >
          updateCount,
        "held metadata request",
      );
      assert.equal(
        await evaluate("!!document.querySelector('[data-gallery-upload-queue]')"),
        false,
        "Mutation lock synchronously fences upload queue acquisition",
      );
    } finally {
      state.galleryGate = null;
      releaseMetadata();
    }
    await wait(text("Gallery details confirmed."));
    await shot("owner-draft-desktop");
    await command("Emulation.setDeviceMetricsOverride", {
      width: 390,
      height: 844,
      deviceScaleFactor: 1,
      mobile: true,
    });
    assert.equal(
      await evaluate("document.documentElement.scrollWidth <= innerWidth"),
      true,
    );
    assert.equal(
      await evaluate(
        "[...document.querySelectorAll('.gallery-workspace input:not([type=checkbox])')].every(e=>parseFloat(getComputedStyle(e).fontSize)>=16)",
      ),
      true,
    );
    await shot("owner-draft-390");
    await command("Emulation.setDeviceMetricsOverride", {
      width: 320,
      height: 760,
      deviceScaleFactor: 1,
      mobile: true,
    });
    assert.equal(
      await evaluate("document.documentElement.scrollWidth <= innerWidth"),
      true,
    );
    await shot("owner-draft-320");
    await command("Emulation.setEmulatedMedia", {
      features: [{ name: "prefers-reduced-motion", value: "reduce" }],
    });
    assert.equal(
      await evaluate("matchMedia('(prefers-reduced-motion: reduce)').matches"),
      true,
    );
    await command("Input.dispatchKeyEvent", {
      type: "keyDown",
      key: "Tab",
      code: "Tab",
      windowsVirtualKeyCode: 9,
    });
    assert.equal(
      await evaluate("document.activeElement!==document.body"),
      true,
    );
    state.galleryInterrupt = { kind: "status", mode: "503" };
    await click("Publish gallery");
    await wait(text("It may already be saved"));
    await click("Retry exact request");
    await exactRetry("status");
    await wait(text("This gallery is live"));
    assert.equal(
      await evaluate(
        "document.querySelector('[name=title]').matches(':disabled')",
      ),
      true,
    );
    assert.equal(
      await evaluate("!!document.querySelector('input[type=file]')"),
      false,
    );
    assert.equal(
      await evaluate(
        "[...document.querySelectorAll('button')].some(e=>e.textContent.trim()==='Remove photo')",
      ),
      false,
    );
    await fill("expiresInDays", "3");
    state.galleryInterrupt = { kind: "share", mode: "503" };
    await click("Generate private client link");
    await wait(text("It may already be saved"));
    await click("Retry exact request");
    await exactRetry("share");
    await wait("!!document.querySelector('.gallery-link-box input')");
    const shareCall = state.galleryCalls
      .filter((call) => call.kind === "share")
      .at(-1);
    const shareId = state.galleries.get(id).share.id;
    const expectedLink = `${origin}/g/${shareId}#${shareCall.body.token}`;
    assert.match(shareCall.body.token, /^[a-f0-9]{64}$/);
    assert.equal(shareCall.body.expiresInDays, 3);
    assert.equal(
      await evaluate("document.querySelector('.gallery-link-box input').value"),
      expectedLink,
    );
    await evaluate(
      "Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async value=>{window.fixtureCopied=value;}}})",
    );
    await click("Copy client message");
    await wait(text("Client message copied"));
    assert.equal(await evaluate("window.fixtureCopied"), `Your Albumo gallery: ${expectedLink}`);
    await evaluate(
      "Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async()=>{throw new Error('fixture blocked copy')}}})",
    );
    await click("Copy client message");
    await wait(text("Automatic copy is unavailable"));
    assert.equal(await evaluate("document.activeElement.value"), expectedLink);
    assert.equal(
      await evaluate(
        "JSON.stringify(localStorage)+JSON.stringify(sessionStorage)",
      ),
      "{}{}",
      "No private secrets persisted",
    );
    await shot("owner-live-share-320");
    state.galleries.get(id).selections = [
      {
        shareId: crypto.randomUUID(),
        version: 2,
        status: "DRAFT",
        photoIds: [state.galleries.get(id).photos[0].id],
        submittedAt: null,
      },
      {
        shareId,
        version: 4,
        status: "SUBMITTED",
        photoIds: state.galleries.get(id).photos.map((photo) => photo.id),
        submittedAt: new Date().toISOString(),
      },
    ];
    await click("Refresh photos & selections");
    await wait(text("Saved draft — not submitted"));
    await wait(text("Submitted final"));
    await check("Show selected photos only");
    await wait(
      "document.querySelectorAll('.gallery-photo-grid li').length===2",
    );
    const draftShareId = state.galleries.get(id).selections[0].shareId;
    await evaluate(
      `(()=>{const el=[...document.querySelectorAll('label')].find(e=>e.textContent.startsWith('Client selection')).querySelector('select');el.value=${JSON.stringify(draftShareId)};el.dispatchEvent(new Event('change',{bubbles:true}));})()`,
    );
    await wait(
      "document.querySelectorAll('.gallery-photo-grid li').length===1",
    );
    await go(detailRoute);
    await wait(text("secret token cannot be recovered"));
    assert.equal(
      await evaluate("!!document.querySelector('.gallery-link-box input')"),
      false,
    );
    await wait(buttonDisabled("Generate replacement link"));
    await check("Replace the previous link");
    let releaseShare;
    state.galleryGate = {
      kind: "share",
      promise: new Promise((resolve) => {
        releaseShare = resolve;
      }),
    };
    const shareCount = state.galleryCalls.filter(
      (call) => call.kind === "share",
    ).length;
    try {
      await click("Generate replacement link");
      await until(
        () =>
          state.galleryCalls.filter((call) => call.kind === "share").length >
          shareCount,
        "held share request",
      );
      state.galleries.get(id).selections[0].photoIds = [];
      state.galleries.get(id).selections[0].version = 3;
      await click("Refresh photos & selections");
      await wait(text("0 selected photos · version 3"));
    } finally {
      state.galleryGate = null;
      releaseShare();
    }
    await wait("!!document.querySelector('.gallery-link-box input')");
    await wait(text("0 selected photos · version 3"));
    assert.notEqual(state.galleries.get(id).share.id, shareId);
    assert.notEqual(
      state.galleryCalls.filter((call) => call.kind === "share").at(-1).body
        .token,
      shareCall.body.token,
    );
    state.galleryInterrupt = { kind: "revoke", mode: "unreadable" };
    await click("Revoke current link");
    await wait(text("It may already be saved"));
    await click("Retry exact request");
    await exactRetry("revoke");
    await wait(text("Revoked"));
    assert.equal(
      await evaluate("!!document.querySelector('.gallery-link-box input')"),
      false,
    );
    await check("I understand closing is permanent");
    state.galleryInterrupt = { kind: "status", mode: "unreadable" };
    await click("Close gallery permanently");
    await wait(text("It may already be saved"));
    await click("Retry exact request");
    await exactRetry("status");
    await wait(text("closed permanently"));
    assert.equal(
      await evaluate(
        "[...document.querySelectorAll('button')].some(e=>/Generate|Publish|Remove photo|Reopen/.test(e.textContent))",
      ),
      false,
    );
    await shot("owner-closed-320");
    await go(
      `/business/galleries/${fixtureGalleryId}?businessId=${fixtureBusinessId}`,
    );
    await wait(text("Fixture gallery"));
    state.denyGallery = true;
    await click("Refresh photos & selections");
    await wait(text("Business access could not be confirmed"));
    assert.equal(
      await evaluate("!!document.querySelector('.gallery-workspace')"),
      false,
    );
    state.denyGallery = false;
    state.contexts.get(fixtureBusinessId).business.status = "SUSPENDED";
    state.contexts.get(fixtureBusinessId).business.version++;
    await go(listRoute);
    await wait(text("Business access is suspended"));
    assert.equal(
      await evaluate("!!document.querySelector('.gallery-workspace')"),
      false,
    );
    state.contexts.get(fixtureBusinessId).business.status = "ACTIVE";
    state.contexts.get(fixtureBusinessId).business.version++;
    const fullId = crypto.randomUUID();
    const full = galleryFixture(
      fullId,
      fixtureBusinessId,
      "500-photo fixture gallery",
    );
    full.photos = Array.from({ length: 500 }, (_, index) => ({
      id: crypto.randomUUID(),
      filename: `capacity-${index}.jpg`,
      status: "READY",
      width: 800,
      height: 600,
      previewUrl: null,
      errorCode: null,
      createdAt: new Date().toISOString(),
    }));
    full.gallery.photoCount = 500;
    full.gallery.readyPhotoCount = 500;
    state.galleries.set(fullId, full);
    await go(`/business/galleries/${fullId}?businessId=${fixtureBusinessId}`);
    await wait(text("500 of 500 photos ready"));
    assert.equal(
      await evaluate(
        "document.querySelector('input[type=file]').matches(':disabled')",
      ),
      true,
      "At capacity the file picker is disabled",
    );
    const uploadCount = state.galleryCalls.filter(
      (call) => call.kind === "upload",
    ).length;
    await addFiles([{ name: "overflow.jpg", type: "image/jpeg" }]);
    await wait(text("at most 500 photos"));
    assert.equal(
      state.galleryCalls.filter((call) => call.kind === "upload").length,
      uploadCount,
    );
    state.members.set("fixture-owner", [fixtureBusinessId, secondBusinessId]);
    const otherId = crypto.randomUUID();
    state.galleries.set(
      otherId,
      galleryFixture(otherId, secondBusinessId, "Other business gallery"),
    );
    await go(
      `/business/galleries/${fixtureGalleryId}?businessId=${fixtureBusinessId}`,
    );
    await wait(text("Add photos"));
    await addFiles([{ name: "switch-pending.jpg", type: "image/jpeg" }]);
    let releasePut;
    state.putGate = new Promise((resolve) => {
      releasePut = resolve;
    });
    const completeBefore = state.galleryCalls.filter(
      (call) => call.kind === "complete",
    ).length;
    try {
      await click("Upload queued photos");
      await until(() => state.putCalls.length === 3, "held PUT");
      await evaluate(
        `(()=>{const el=document.querySelector('[aria-label="Switch business"]');el.value=${JSON.stringify(secondBusinessId)};el.dispatchEvent(new Event('change',{bubbles:true}));})()`,
      );
      await wait(text("Other business gallery"));
      assert.equal(
        await evaluate("!!document.querySelector('[data-gallery-upload-queue]')"),
        false,
      );
    } finally {
      state.putGate = null;
      releasePut();
    }
    await focus();
    await wait(text("Other business gallery"));
    assert.equal(
      state.galleryCalls.filter((call) => call.kind === "complete").length,
      completeBefore,
      "Business switch aborts upload before completion",
    );
    state.accountId = "other-owner";
    await focus();
    await wait(text("Other Owner"));
    assert.equal(
      await evaluate("!!document.querySelector('[data-gallery-upload-queue]')"),
      false,
    );
    await go(`/business/galleries/${id}?businessId=${fixtureBusinessId}`);
    await wait(text("This business is not available to your account"));
    assert.equal(
      await evaluate("!!document.querySelector('.gallery-workspace')"),
      false,
    );
    state.session = "guest";
    await go(listRoute);
    await wait(text("Sign in to your business"));
    assert.equal(
      await evaluate("!!document.querySelector('.gallery-workspace')"),
      false,
    );
    state.session = "ready";
    state.accountId = "fixture-owner";
    const parallelId = crypto.randomUUID();
    state.galleries.set(
      parallelId,
      galleryFixture(parallelId, fixtureBusinessId, "Parallel upload check"),
    );
    await go(`/business/galleries/${parallelId}?businessId=${fixtureBusinessId}`);
    await wait(text("Add photos"));
    await addFiles([
      { name: "parallel-one.jpg", type: "image/jpeg" },
      { name: "parallel-two.jpg", type: "image/jpeg" },
      { name: "parallel-three.jpg", type: "image/jpeg" },
    ]);
    let releaseParallel;
    state.galleryGate = {
      kind: "upload",
      promise: new Promise((resolve) => { releaseParallel = resolve; }),
    };
    const parallelBefore = state.galleryCalls.filter((call) => call.kind === "upload" && call.path.includes(parallelId)).length;
    try {
      await click("Upload queued photos");
      await until(
        () => state.galleryCalls.filter((call) => call.kind === "upload" && call.path.includes(parallelId)).length === parallelBefore + 3,
        "three uploads started before the first completed",
      );
    } finally {
      state.galleryGate = null;
      releaseParallel();
    }
    await wait(text("3 of 3 sent"));
    await go("/");
    await wait(text("Your albums"));
    assert.equal(
      await evaluate("!!document.querySelector('.studio-header')"),
      true,
    );
    assert.equal(
      state.galleryCalls.some((call) => call.path.includes("/studio/projects")),
      false,
      "Owner mutations never use personal project endpoints",
    );
  },
);
