import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import {
  handleCollection,
  collectionFixture,
  fixtureConfiguration,
  fixtureSelection,
} from "./collection-fixture.mjs";

const root = process.cwd();
const artifacts = path.join(root, ".artifacts");
await mkdir(artifacts, { recursive: true });
const originalEnv = readFileSync(path.join(root, "next-env.d.ts"), "utf8");
const originalConfig = readFileSync(path.join(root, "tsconfig.json"), "utf8");
const origin = "http://localhost:3109";
let mode = "ready";
let authDelay = 0;
let failInvitation = false;
let invitationCreates = 0;
let accountId = "fixture",
  dropCreateResponse = false;
const albums = new Map();
const creationKeys = new Map();
const calls = [];
let ownerPhotoReads = 0;
let ownerStatusReads = 0;
let photoReadDelay = 0;
const previewDownloads = [];
const cartAdds = [];
const fixture = createServer(async (req, res) => {
  calls.push(req.url);
  if (req.method === "GET" && /\/projects\/[^/]+\/photos$/.test(req.url))
    ownerPhotoReads++;
  if (req.method === "GET" && /\/projects\/[^/]+\/photos\/status$/.test(req.url))
    ownerStatusReads++;
  if (req.url === "/api/auth/me" && authDelay) await delay(authDelay);
  if (
    req.method === "GET" &&
    /\/projects\/[^/]+\/photos(?:\/status)?$/.test(req.url) &&
    photoReadDelay
  )
    await delay(photoReadDelay);
  res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader("Access-Control-Allow-Credentials", "true");
  res.setHeader(
    "Access-Control-Allow-Headers",
    "content-type,x-csrf-token,authorization",
  );
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,PATCH,PUT,OPTIONS");
  if (req.method === "OPTIONS") return res.writeHead(204).end();
  res.setHeader("Content-Type", "application/json");
  if (req.url.startsWith("/api/checkout/albums/") && req.method === "POST") {
    assert.equal(req.headers["x-csrf-token"], "fixture");
    let raw = "";
    for await (const chunk of req) raw += chunk;
    cartAdds.push({ id: req.url.split("/").at(-1), ...JSON.parse(raw) });
    return res.end(
      JSON.stringify({
        success: true,
        data: {
          cartItemId: "fixture-cart",
          revision: cartAdds.at(-1).baseRevision,
        },
      }),
    );
  }
  if (req.method === "POST" && /\/invites$/.test(req.url)) {
    invitationCreates++;
    if (failInvitation) {
      failInvitation = false;
      res.statusCode = 503;
      return res.end(
        JSON.stringify({ success: false, error: "Please try again." }),
      );
    }
  }
  if (await handleCollection(req, res, albums, accountId, origin)) return;
  if (req.url === "/api/auth/csrf-token")
    return res.end(
      JSON.stringify({ success: true, data: { csrfToken: "fixture" } }),
    );
  if (req.url === "/api/auth/me" && mode === "ready")
    return res.end(
      JSON.stringify({
        success: true,
        data: {
          id: accountId,
          name: accountId === "fixture" ? "Asha" : "Maya",
          email: "fixture@example.invalid",
        },
      }),
    );
  if (req.url.startsWith("/api/studio/projects") && mode === "ready") {
    const url = new URL(req.url, origin);
    const id = url.pathname.split("/")[4];
    const send = (data, status = 200) => {
      res.statusCode = status;
      res.end(JSON.stringify({ success: true, data }));
    };
    const fail = (status, code, error) => {
      res.statusCode = status;
      res.end(JSON.stringify({ success: false, code, error }));
    };
    if (req.method === "GET" && id === "formats")
      return send([
        {
          id: fixtureSelection.productId,
          name: "Everyday album",
          groups: Object.entries(fixtureSelection.choices).map(
            ([key, value]) => ({
              id: key,
              label: key,
              required: true,
              defaultOptionId: value,
              options: [{ id: value, label: value }],
            }),
          ),
        },
      ]);
    if (req.method === "GET" && !id)
      return send({
        items: [...albums.values()].filter(
          (row) =>
            row.owner === accountId &&
            !row.deletedAt &&
            !!row.trashedAt === (url.searchParams.get("trash") === "true") &&
            (url.searchParams.get("trash") === "true" ||
              !!row.archivedAt ===
                (url.searchParams.get("archived") === "true")),
        ),
        nextCursor: null,
      });
    if (req.method === "GET") {
      const row = albums.get(id);
      return row?.owner === accountId
        ? send(row)
        : fail(
            404,
            "STUDIO_PROJECT_NOT_FOUND",
            "This album is unavailable or does not belong to your account.",
          );
    }
    if (req.headers["x-csrf-token"] !== "fixture")
      return fail(403, "CSRF_TOKEN_MISSING", "Missing CSRF token");
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const body = JSON.parse(raw);
    if (req.method === "POST" && url.pathname.endsWith("/configure")) {
      const row = albums.get(id);
      row.configuration = fixtureConfiguration;
      row.designState = "PHOTOS";
      row.revision++;
      collectionFixture.project = row;
      return send(row);
    }
    if (req.method === "POST" && url.pathname.endsWith("/copy")) {
      const row = albums.get(id);
      const copy = {
        ...row,
        id: randomUUID(),
        title: row.title + " - copy",
        revision: 1,
        inCart: false,
        order: null,
        designState: "READY",
      };
      albums.set(copy.id, copy);
      collectionFixture.project = copy;
      return send(copy, 201);
    }
    if (req.method === "POST" && url.pathname.endsWith("/lifecycle")) {
      const row = albums.get(id);
      if (!row || row.owner !== accountId)
        return fail(404, "NOT_FOUND", "Album unavailable");
      if (body.baseRevision !== row.revision)
        return fail(409, "CONFLICT", "Refresh albums");
      if (body.action === "trash") {
        row.trashedAt = new Date().toISOString();
        row.deleteAfter = new Date(Date.now() + 15 * 86400000).toISOString();
        row.inCart = false;
      }
      if (body.action === "restore") row.trashedAt = null;
      if (body.action === "delete") row.deletedAt = new Date().toISOString();
      row.revision++;
      return send({ action: body.action });
    }
    if (req.method === "POST") {
      const key = accountId + body.requestId;
      let row = creationKeys.get(key);
      if (!row) {
        row = {
          id: randomUUID(),
          owner: accountId,
          title: body.title,
          occasion: body.occasion,
          revision: 1,
          archivedAt: null,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          ...(body.selection ? { configuration: fixtureConfiguration } : {}),
        };
        albums.set(row.id, row);
        creationKeys.set(key, row);
        if (body.selection) collectionFixture.project = row;
      }
      if (dropCreateResponse) {
        dropCreateResponse = false;
        // Simulate a gateway error after commit. Closing the socket alone can be
        // transparently retried by Chrome before the UI ever sees the failure.
        return fail(
          503,
          "RESPONSE_INTERRUPTED",
          "The response was interrupted. Please retry.",
        );
      }
      return send(row, 201);
    }
    if (req.method === "PATCH") {
      const row = albums.get(id);
      if (row?.owner !== accountId)
        return fail(
          404,
          "STUDIO_PROJECT_NOT_FOUND",
          "This album is unavailable or does not belong to your account.",
        );
      if (body.baseRevision !== row.revision)
        return fail(
          409,
          "STUDIO_REVISION_CONFLICT",
          "This album changed in another tab. Load the latest details before saving again.",
        );
      if (body.title !== undefined) row.title = body.title;
      if (body.occasion !== undefined) row.occasion = body.occasion;
      if (body.archived !== undefined)
        row.archivedAt = body.archived ? new Date().toISOString() : null;
      row.revision++;
      row.updatedAt = new Date().toISOString();
      return send(row);
    }
  }
  res.statusCode = mode === "unavailable" ? 503 : 401;
  res.end(
    JSON.stringify({ success: false, error: "Fixture session unavailable" }),
  );
});
await new Promise((resolve) => fixture.listen(4107, "127.0.0.1", resolve));
const next = spawn(
  process.execPath,
  ["node_modules/next/dist/bin/next", "dev", "--port", "3109"],
  {
    cwd: root,
    windowsHide: true,
    env: {
      ...process.env,
      NODE_ENV: "development",
      ALBUMO_TEST_MODE: "1",
      NEXT_PUBLIC_API_URL: "http://127.0.0.1:4107",
      NEXT_PUBLIC_STOREFRONT_URL: "http://localhost:3000",
    },
    stdio: ["ignore", "pipe", "pipe"],
  },
);
let log = "",
  chrome,
  socket;
next.stdout.on("data", (chunk) => (log += chunk));
next.stderr.on("data", (chunk) => (log += chunk));
async function until(fn, label, count = 480) {
  for (let i = 0; i < count; i++) {
    if (await fn()) return;
    await delay(250);
  }
  throw new Error("Timed out: " + label);
}
try {
  await until(async () => {
    try {
      return (await fetch(origin)).ok;
    } catch {
      return false;
    }
  }, "Studio server");
  const binary = [
    process.env.CHROME_PATH,
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  ].find((value) => value && existsSync(value));
  if (!binary) throw new Error("Chrome/Edge not found; set CHROME_PATH.");
  const profile = path.join(artifacts, "browser-" + Date.now());
  chrome = spawn(
    binary,
    [
      "--headless=new",
      "--disable-gpu",
      "--no-first-run",
      "--no-default-browser-check",
      "--remote-debugging-port=0",
      "--user-data-dir=" + profile,
      "about:blank",
    ],
    { windowsHide: true, stdio: "ignore" },
  );
  const portFile = path.join(profile, "DevToolsActivePort");
  let port;
  await until(
    () => {
      try {
        port = readFileSync(portFile, "utf8").split(/\r?\n/)[0];
        return /^\d+$/.test(port);
      } catch {
        return false;
      }
    },
    "Browser debugging port",
    240,
  );
  const target = await (
    await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, {
      method: "PUT",
    })
  ).json();
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, { once: true });
    socket.addEventListener("error", reject, { once: true });
  });
  let id = 0;
  const pending = new Map(),
    errors = [];
  socket.addEventListener("message", (event) => {
    const data = JSON.parse(event.data);
    if (
      data.method === "Network.requestWillBeSent" &&
      data.params.type === "Image" &&
      data.params.request.url.includes("preview-photo=")
    )
      previewDownloads.push(data.params.request.url);
    if (data.method === "Runtime.exceptionThrown")
      errors.push(
        data.params.exceptionDetails.exception?.description ||
          data.params.exceptionDetails.text,
      );
    const entry = pending.get(data.id);
    if (entry) {
      clearTimeout(entry.timer);
      pending.delete(data.id);
      if (data.error) entry.reject(new Error(data.error.message));
      else entry.resolve(data.result);
    }
  });
  function command(method, params = {}) {
    return new Promise((resolve, reject) => {
      const requestId = ++id;
      const timer = setTimeout(() => {
        pending.delete(requestId);
        reject(new Error("CDP timeout: " + method));
      }, 60_000);
      pending.set(requestId, { resolve, reject, timer });
      socket.send(JSON.stringify({ id: requestId, method, params }));
    });
  }
  async function evaluate(expression) {
    const result = await command("Runtime.evaluate", {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    if (result.exceptionDetails)
      throw new Error(
        result.exceptionDetails.exception?.description ||
          result.exceptionDetails.text,
      );
    return result.result?.value;
  }
  const waitFor = (expression, label = expression) =>
    until(() => evaluate(expression), label);
  const click = async (text) => {
    await waitFor(
      `(()=>{const el=[...document.querySelectorAll('button')].find(e=>e.textContent.trim()===${JSON.stringify(text)});return el && !el.disabled})()`,
      "Enabled button: " + text,
    );
    return evaluate(
      `(()=>{const el=[...document.querySelectorAll('button')].find(e=>e.textContent.trim()===${JSON.stringify(text)});if(!el)throw new Error('Missing button');el.click()})()`,
    );
  };
  await command("Network.enable");
  await command("Runtime.enable");
  await command("Page.enable");
  await command("Emulation.setFocusEmulationEnabled", { enabled: true });
  const startUrl =
    "/start?" +
    new URLSearchParams({
      product: fixtureSelection.productId,
      choices: JSON.stringify(fixtureSelection.choices),
      quantity: "2",
      text: "Cover text stays separate",
    });
  const setName = (value) =>
    evaluate(
      `(()=>{const input=document.querySelector('input[name=title]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,${JSON.stringify(value)});input.dispatchEvent(new Event('input',{bubbles:true}));})()`,
    );
  const screenshot = async (name) => {
    await delay(350);
    return writeFile(
      path.join(artifacts, name + ".png"),
      Buffer.from(
        (await command("Page.captureScreenshot", { format: "png" })).data,
        "base64",
      ),
    );
  };
  await command("Page.addScriptToEvaluateOnNewDocument", {
    source:
      "document.addEventListener('DOMContentLoaded',()=>{const style=document.createElement('style');style.textContent='nextjs-portal{display:none!important}';document.head.append(style);});",
  });
  await command("Emulation.setDeviceMetricsOverride", {
    width: 1440,
    height: 1000,
    deviceScaleFactor: 1,
    mobile: false,
  });
  authDelay = 1500;
  await command("Page.navigate", { url: origin + startUrl });
  await until(
    () => calls.includes("/api/auth/me"),
    "Initial account verification",
  );
  assert.equal(
    await evaluate("!!document.querySelector('input[name=title]')"),
    false,
  );
  await waitFor(
    "!!document.querySelector('[data-studio-loader]')",
    "Initial Studio loader",
  );
  await screenshot("onboarding-loader");
  await waitFor(
    "!!document.querySelector('input[name=title]')",
    "Name dialog after session and configuration validation",
  );
  authDelay = 0;
  assert(calls.indexOf("/api/auth/me") < calls.indexOf("/api/auth/csrf-token"));
  assert(
    calls.indexOf("/api/auth/csrf-token") <
      calls.indexOf("/api/studio/projects/configuration"),
  );
  assert.equal(
    await evaluate(
      "!!document.querySelector('.studio-header') || !!document.querySelector('.studio-page-heading')",
    ),
    false,
  );
  assert.equal(
    await evaluate("document.querySelector('input[name=title]').value"),
    "",
  );
  assert.equal(
    await evaluate(
      "[...document.querySelectorAll('button')].find(el=>el.textContent.trim()==='Next').disabled",
    ),
    true,
  );
  await waitFor(
    "document.querySelector('[role=dialog] img[alt=\"Albumo\"]')?.naturalWidth > 0",
    "Owner setup uses the real Albumo logo",
  );
  await screenshot("onboarding-name-desktop");
  const fieldGeometry = await evaluate(
    `(()=>{const input=document.querySelector('input[name=title]');const stage=document.querySelector('[data-flow-stage]');const content=document.querySelector('[data-flow-content]');const scroll=stage.parentElement;const info=el=>{const r=el.getBoundingClientRect();return {top:r.top,bottom:r.bottom,height:r.height,scrollHeight:el.scrollHeight,clientHeight:el.clientHeight}};window.flowDialog=document.querySelector('[role=dialog]');return {input:info(input),stage:info(stage),content:info(content),scroll:info(scroll)};})()`,
  );
  await writeFile(
    path.join(artifacts, "onboarding-geometry.json"),
    JSON.stringify(fieldGeometry, null, 2),
  );
  assert(
    fieldGeometry.input.bottom <= fieldGeometry.scroll.bottom - 2,
    "Album input and focus outline must not be clipped",
  );

  await click("Album details");
  await waitFor(
    "document.querySelector('[role=dialog]').textContent.includes('Album details')",
  );
  await click("Back");
  await setName("Our new album");
  dropCreateResponse = true;
  await click("Next");
  await waitFor(
    "!!document.querySelector('[role=alert]')",
    "Uncertain creation is recoverable",
  );
  assert.equal(albums.size, 1);
  assert.equal(
    await evaluate("document.querySelector('input[name=title]').disabled"),
    true,
  );
  dropCreateResponse = false;
  await click("Try again");
  await waitFor(
    "!!document.querySelector('input[type=file]') && location.search.includes('album=')",
    "Photo dialog and durable resume URL",
  );
  assert.equal(albums.size, 1, "Retry reuses the same album");
  assert.equal(
    await evaluate(
      "window.flowDialog===document.querySelector('[role=dialog]')",
    ),
    true,
    "One dialog persists between naming and uploads",
  );
  const projectId = collectionFixture.project.id;
  assert.equal(collectionFixture.project.title, "Our new album");
  await waitFor("!document.querySelector('input[type=file]').disabled");
  assert.equal(
    invitationCreates,
    0,
    "Sharing is optional and never creates invitations automatically",
  );
  await evaluate(
    "void(window.originalPhotoInput=document.querySelector('input[type=file]'))",
  );
  failInvitation = true;
  await click("Collect from friends");
  await waitFor(
    "document.querySelector('[aria-label=\"Collect from friends\"] [role=alert]')?.textContent.includes('Please try again')",
  );
  await click("Try again");
  await waitFor(
    "document.querySelector('img[alt=\"Scan to add photos to this album\"]')?.src.startsWith('data:image/png')",
  );
  assert.equal(invitationCreates, 2);
  await evaluate(
    "void Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async value=>{window.inviteCopied=value}}})",
  );
  await click("Copy link");
  await waitFor("!!window.inviteCopied");
  const friendUrl = await evaluate("window.inviteCopied");
  const parsedFriendUrl = new URL(friendUrl);
  assert.equal(
    parsedFriendUrl.pathname,
    "/collect/" + collectionFixture.inviteId,
  );
  assert.equal(parsedFriendUrl.hash, "#" + collectionFixture.token);
  assert.equal(
    parsedFriendUrl.search,
    "",
    "Invitation token remains in the URL fragment",
  );
  await screenshot("onboarding-friends-qr-desktop");
  await click("Hide QR");
  await click("Collect from friends");
  assert.equal(
    invitationCreates,
    2,
    "Reopening the QR preserves the invitation",
  );
  assert(
    await evaluate(
      "window.originalPhotoInput===document.querySelector('input[type=file]')",
    ),
    "QR sharing preserves the active uploader",
  );
  const qrDownloads = path.join(artifacts, "qr-download-" + Date.now());
  await mkdir(qrDownloads, { recursive: true });
  await command("Browser.setDownloadBehavior", {
    behavior: "allow",
    downloadPath: qrDownloads,
  });
  await click("Save QR");
  await until(
    () => existsSync(path.join(qrDownloads, "albumo-friends-qr.png")),
    "QR download",
  );
  assert.equal(
    readFileSync(path.join(qrDownloads, "albumo-friends-qr.png"))
      .subarray(0, 8)
      .toString("hex"),
    "89504e470d0a1a0a",
  );
  await evaluate(
    "void Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async ()=>{throw new Error('Clipboard unavailable')}}})",
  );
  await click("Copy link");
  await waitFor("!!document.querySelector('input[readonly]')");
  assert.equal(
    await evaluate("document.querySelector('input[readonly]').value"),
    friendUrl,
    "Clipboard fallback exposes a selectable invitation",
  );
  await click("Hide QR");
  await evaluate(
    `(()=>{const transfer=new DataTransfer();transfer.items.add(new File([new Uint8Array(16*1024*1024)],'oversize-private-name.jpg',{type:'image/jpeg'}));const input=document.querySelector('input[type=file]');input.files=transfer.files;input.dispatchEvent(new Event('change',{bubbles:true}));})()`,
  );
  await waitFor(
    "document.querySelector('[role=alert]')?.textContent.includes('Photo too large')",
  );
  assert.equal(
    await evaluate(
      "document.body.textContent.includes('oversize-private-name')",
    ),
    false,
  );
  const addFiles = (count) =>
    evaluate(
      `(async()=>{const blob=await(await fetch('/images/family.webp')).blob();const transfer=new DataTransfer();for(let i=0;i<${count};i++)transfer.items.add(new File([blob],'private-filename-'+i+'.webp',{type:'image/webp'}));const input=document.querySelector('input[type=file]');input.files=transfer.files;input.dispatchEvent(new Event('change',{bubbles:true}));})()`,
    );
  collectionFixture.failUploads = true;
  await addFiles(1);
  await waitFor(
    `document.querySelector('[role=dialog]').textContent.includes("A photo didn't upload.")`,
    "Failed upload remains recoverable",
  );
  assert.equal(
    await evaluate(
      "[...document.querySelectorAll('button')].find(el=>el.textContent.trim()==='Next').disabled",
    ),
    true,
  );
  collectionFixture.failUploads = false;
  await click("Retry");
  await waitFor(
    "document.querySelector('[role=dialog]').textContent.includes('1 ready')",
  );
  await addFiles(23);
  await waitFor(
    "document.querySelector('[role=dialog]').textContent.includes('24 ready')",
    "Uploaded photos ready",
  );
  assert.equal(
    await evaluate(
      "document.body.textContent.includes('private-filename') || document.body.textContent.includes(' MB')",
    ),
    false,
  );
  assert.equal(
    await evaluate("!!document.querySelector('.album-canvas')"),
    false,
    "Never auto-opens the designer",
  );
  assert(
    await evaluate(
      "!!document.querySelector('[role=dialog] img[alt=\"Albumo\"]')",
    ),
    "Owner photo window keeps the Albumo logo",
  );
  collectionFixture.rotatePreviewUrls = true;
  const forcePhotoRefresh = async () => {
    const before = ownerStatusReads;
    await evaluate("document.dispatchEvent(new Event('visibilitychange'))");
    await until(() => ownerStatusReads > before, "Fresh photo status");
    await delay(350);
  };
  await forcePhotoRefresh();
  await waitFor(
    "[...document.querySelectorAll('[aria-label=\"Your photos\"] img')].slice(0,8).every(image=>image.complete && image.naturalWidth>0)",
  );
  await delay(800);
  const imageRequestsBefore = previewDownloads.length;
  const metadataBefore = ownerPhotoReads;
  for (let attempt = 0; attempt < 3; attempt++) await forcePhotoRefresh();
  await delay(500);
  const imageRequestsAfter = previewDownloads.length;
  assert.equal(ownerPhotoReads, metadataBefore, "Unchanged status does not request photo metadata");
  assert.equal(
    imageRequestsAfter,
    imageRequestsBefore,
    "Rotating signed URLs do not download loaded photos again",
  );
  const idleReadsBefore = ownerStatusReads;
  await delay(16_000);
  const idleReads = ownerStatusReads - idleReadsBefore;
  assert(
    idleReads >= 1 && idleReads <= 2,
    "Idle collection checks occur every 15 seconds instead of every 3 seconds",
  );
  assert.equal(
    previewDownloads.length,
    imageRequestsBefore,
    "Idle status checks do not re-download previews",
  );
  const changedPhoto = collectionFixture.photos[0];
  const newVersion = new URL(changedPhoto.previewUrl);
  newVersion.searchParams.set("contentVersion", "2");
  changedPhoto.previewUrl = newVersion.href;
  await forcePhotoRefresh();
  await until(
    () => previewDownloads.length === imageRequestsBefore + 1,
    "Changed photo content fetches its new preview",
  );
  await waitFor(
    "(()=>{const image=document.querySelector('[aria-label=\"Your photos\"] img');return image.src.includes('contentVersion') && image.complete && image.naturalWidth>0})()",
  );
  collectionFixture.statusGeneration = (collectionFixture.statusGeneration ?? 0) + 1;
  await forcePhotoRefresh();
  await evaluate(
    "document.querySelector('[aria-label=\"Your photos\"] img').dispatchEvent(new Event('error'))",
  );
  await until(
    () => previewDownloads.length === imageRequestsBefore + 2,
    "Failed or expired preview retries the latest signed URL",
  );
  changedPhoto.status = "PROCESSING";
  await forcePhotoRefresh();
  const hiddenReadsBefore = ownerStatusReads;
  await evaluate(
    "Object.defineProperty(document,'hidden',{configurable:true,get:()=>true});document.dispatchEvent(new Event('visibilitychange'))",
  );
  await delay(3500);
  assert.equal(
    ownerStatusReads,
    hiddenReadsBefore,
    "Hidden tabs stop fast processing polls",
  );
  const hiddenReads = ownerStatusReads - hiddenReadsBefore;
  changedPhoto.status = "READY";
  await evaluate(
    "delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))",
  );
  await until(
    () => ownerStatusReads > hiddenReadsBefore,
    "Returning to the tab refreshes immediately",
  );
  await waitFor(
    "document.querySelector('[role=dialog]')?.textContent.includes('24 ready')",
  );
  photoReadDelay = 400;
  await evaluate(
    "window.originalPhotoTimeout=AbortSignal.timeout;AbortSignal.timeout=milliseconds=>window.originalPhotoTimeout.call(AbortSignal,milliseconds===20000?120:milliseconds)",
  );
  await forcePhotoRefresh();
  await waitFor(
    "!!document.querySelector('[role=alert]')",
    "A request timeout shows a recoverable status error",
  );
  assert(
    await evaluate(
      "[...document.querySelectorAll('button')].find(button=>button.textContent.trim()==='Next').disabled",
    ),
    "Stale status cannot advance to the editor",
  );
  photoReadDelay = 0;
  await evaluate("AbortSignal.timeout=window.originalPhotoTimeout");
  await forcePhotoRefresh();
  await waitFor(
    "!document.querySelector('[role=alert]')",
    "Timeout recovery refreshes immediately",
  );
  await writeFile(
    path.join(artifacts, "preview-network.json"),
    JSON.stringify(
      {
        loadedPreviewRequests: imageRequestsBefore,
        forcedStatusRefreshes: 3,
        repeatedImageDownloads: imageRequestsAfter - imageRequestsBefore,
        idleWindowSeconds: 16,
        idleMetadataRequests: idleReads,
        hiddenProcessingMetadataRequests: hiddenReads,
        contentChangeFetches: 1,
        expiryRecoveryFetches: 1,
        timeoutRecovery: true,
      },
      null,
      2,
    ),
  );
  await screenshot("onboarding-photos-desktop");
  await command("Emulation.setDeviceMetricsOverride", {
    width: 390,
    height: 900,
    deviceScaleFactor: 1,
    mobile: true,
  });
  await screenshot("onboarding-photos-mobile");
  assert(await evaluate("document.documentElement.scrollWidth<=innerWidth+1"));
  await click("Collect from friends");
  await screenshot("onboarding-friends-qr-mobile");
  assert(await evaluate("document.documentElement.scrollWidth<=innerWidth+1"));
  mode = "guest";
  await command("Page.navigate", { url: friendUrl });
  await waitFor("!!document.querySelector('input[name=\"guest-name\"]')");
  await waitFor(
    "document.querySelector('img[alt=\"Albumo\"]')?.naturalWidth > 0",
    "Real Albumo logo loads",
  );
  assert(
    await evaluate(
      "document.querySelector('img[alt=\"Albumo\"]').src.includes('albumo-logo')",
    ),
  );
  await screenshot("guest-name-mobile");
  assert(await evaluate("document.documentElement.scrollWidth<=innerWidth+1"));
  await command("Emulation.setDeviceMetricsOverride", {
    width: 1440,
    height: 1000,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await screenshot("guest-name-desktop");
  assert(
    await evaluate(
      "(()=>{const input=document.querySelector('input[name=\"guest-name\"]').getBoundingClientRect();const body=document.querySelector('[data-flow-stage]').parentElement.getBoundingClientRect();return input.top>=body.top && input.bottom<=body.bottom-2})()",
    ),
    "Guest name input and focus outline remain visible",
  );
  await click("Continue");
  await waitFor(
    "!!document.querySelector('input[type=file]') && !document.querySelector('input[type=file]').disabled",
  );
  assert.equal(
    await evaluate(
      "!!document.querySelector('.album-canvas') || !!document.querySelector('[aria-label=\"Your photos\"]')",
    ),
    false,
    "Friends cannot view the owner library or editor",
  );
  await addFiles(1);
  await waitFor(
    "document.querySelector('[data-guest-status]')?.textContent.includes('Added to their album')",
    "Friend contributes through generated invitation without login",
  );
  assert.equal(
    collectionFixture.photos.filter((photo) => photo.contributor === "Mira")
      .length,
    1,
  );
  assert.equal(
    await evaluate(
      "document.body.textContent.includes('private-filename') || document.body.textContent.includes(' MB')",
    ),
    false,
    "Guest upload UI hides filenames and file sizes",
  );
  await waitFor(
    "document.querySelector('[data-guest-photo] img')?.naturalWidth > 0",
    "Guest sees their processed thumbnail",
  );
  assert.equal(
    await evaluate("document.querySelectorAll('[data-guest-photo]').length"),
    1,
    "Guest gallery contains only their own uploaded photo",
  );
  await screenshot("guest-upload-desktop");
  await command("Emulation.setDeviceMetricsOverride", {
    width: 390,
    height: 900,
    deviceScaleFactor: 1,
    mobile: true,
  });
  await screenshot("guest-upload-mobile");
  assert(await evaluate("document.documentElement.scrollWidth<=innerWidth+1"));
  await command("Page.reload");
  await waitFor(
    "document.querySelector('[data-guest-status]')?.textContent.includes('1 added')",
    "Guest session resumes in the compact uploader",
  );
  mode = "ready";
  await command("Page.navigate", { url: origin + "/start?album=" + projectId });
  await waitFor(
    "document.querySelector('[role=dialog]')?.textContent.includes('25 ready')",
    "Friend photo appears in the owner upload dialog",
  );
  assert.equal(
    await evaluate("document.querySelectorAll('[data-friend-photo]').length"),
    1,
    "Only the friend contribution receives a badge",
  );
  assert(
    await evaluate(
      "document.querySelector('[data-friend-photo]').textContent.includes('From Mira')",
    ),
  );
  assert(
    await evaluate(
      "(()=>{const badge=document.querySelector('[data-friend-photo]');const image=badge.closest('figure').querySelector('[data-photo-status]');return badge.getBoundingClientRect().top>=image.getBoundingClientRect().bottom})()",
    ),
    "Contributor badge sits below the image without covering it",
  );
  await screenshot("owner-friend-badge-mobile");
  const friendPhoto = collectionFixture.photos.find((photo) => photo.isGuest);
  friendPhoto.contributor = "You";
  await command("Page.reload");
  await waitFor(
    "document.querySelector('[data-friend-photo]')?.textContent.includes('From a friend')",
    "Guest badge uses server provenance even when their name is You",
  );
  friendPhoto.contributor = "Mira";
  await click("Collect from friends");
  await waitFor(
    "!!document.querySelector('img[alt=\"Scan to add photos to this album\"]')",
  );
  await click("Close link");
  await waitFor(
    "document.querySelector('[aria-label=\"Collect from friends\"]')?.textContent.includes('Link closed.')",
  );
  assert.equal(collectionFixture.closed, true);
  await command("Page.reload");
  await waitFor(
    "document.querySelector('[role=dialog]')?.textContent.includes('25 ready')",
    "Refresh resumes saved album",
  );
  assert.equal(albums.size, 1);
  assert.equal(
    await evaluate("!!document.querySelector('input[name=title]')"),
    false,
  );
  await click("Next");
  await waitFor(
    "document.querySelector('[role=dialog]')?.textContent.includes('Manual design')",
  );
  assert.equal(
    await evaluate(
      "[...document.querySelectorAll('button')].find(el=>el.textContent.includes('AI design')).disabled",
    ),
    true,
  );
  assert(
    await evaluate(
      "document.querySelector('[role=dialog]').textContent.includes('Coming Soon')",
    ),
  );
  assert(
    await evaluate(
      "!!document.querySelector('[role=dialog] img[alt=\"Albumo\"]')",
    ),
    "Design-choice window keeps the Albumo logo",
  );
  await screenshot("onboarding-design-choice-mobile");
  await command("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-motion", value: "reduce" }],
  });
  await click("Photos");
  await click("Next");
  assert.equal(
    await evaluate(
      "document.getAnimations().some(animation=>animation.effect?.getKeyframes().some(frame=>String(frame.transform||'').includes('translateY')))",
    ),
    false,
  );
  await click("Manual design");
  await waitFor(
    "location.pathname.endsWith('/edit') && !!document.querySelector('.book-stage .album-canvas, .book-stage [data-cover-spread]')",
    "Manual design opens existing editor",
  );
  assert.equal(
    await evaluate("location.pathname"),
    `/projects/${projectId}/edit`,
  );
  await waitFor(
    "document.querySelector('.book-stage .album-canvas, .book-stage [data-cover-spread]')?.getBoundingClientRect().height > 120",
    "Editor keeps its full canvas layout",
  );
  await screenshot("onboarding-editor-mobile");
  mode = "guest";
  await command("Page.navigate", { url: origin + startUrl });
  await waitFor(
    "document.querySelector('[role=dialog]')?.textContent.includes('Sign in to continue')",
  );
  assert.equal(
    await evaluate(
      "!!document.querySelector('input[name=title]') || !!document.querySelector('.studio-header')",
    ),
    false,
  );
  const loginRequests = [];
  socket.addEventListener("message", ({ data }) => {
    const event = JSON.parse(data);
    if (event.method === "Fetch.requestPaused") {
      loginRequests.push(event.params.request.url);
      void command("Fetch.fulfillRequest", {
        requestId: event.params.requestId,
        responseCode: 200,
        responseHeaders: [{ name: "Content-Type", value: "text/html" }],
        body: Buffer.from("<h1>Sign-in fixture</h1>").toString("base64"),
      });
    }
  });
  await command("Fetch.enable", {
    patterns: [{ urlPattern: "http://localhost:3000/*" }],
  });
  await click("Sign in");
  await until(() => loginRequests.length > 0, "Sign-in return link");
  const loginUrl = new URL(loginRequests[0]);
  assert.equal(loginUrl.pathname, "/login");
  const resume = new URL(
    loginUrl.searchParams.get("redirect"),
    "http://localhost:3000",
  );
  assert.equal(resume.pathname, "/studio/return");
  assert.equal(resume.searchParams.get("path"), startUrl);
  mode = "unavailable";
  await command("Page.navigate", { url: origin + startUrl });
  await waitFor(
    "document.querySelector('[role=alert]')?.textContent.includes('connect to your account')",
  );
  assert.deepEqual(errors, [], "Unexpected browser exceptions");
  console.log(
    "PASS session-first loader, minimal name dialog, idempotent create, private preview upload UI, friend QR/retry/copy/download/guest contribution/revocation, branded compact guest UI, owner contributor badges, stable signed previews and adaptive/hidden polling, validation, retries, refresh resume, explicit Manual/AI choice, reduced motion, responsive editor, signed-out/offline gates",
  );
} finally {
  socket?.close();
  for (const child of [chrome, next]) {
    if (!child || child.exitCode !== null) continue;
    if (process.platform === "win32")
      await new Promise((resolve) => {
        const stop = spawn(
          "taskkill",
          ["/PID", String(child.pid), "/T", "/F"],
          { windowsHide: true, stdio: "ignore" },
        );
        stop.once("exit", resolve);
      });
    else child.kill();
  }
  fixture.closeAllConnections();
  await new Promise((resolve) => fixture.close(resolve));
  await writeFile(path.join(artifacts, "preview.log"), log);
  await writeFile(path.join(root, "next-env.d.ts"), originalEnv);
  await writeFile(path.join(root, "tsconfig.json"), originalConfig);
}
