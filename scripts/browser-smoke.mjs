import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { handleCollection, collectionFixture, fixtureConfiguration, fixtureSelection } from './collection-fixture.mjs';

const root = process.cwd();
const artifacts = path.join(root, ".artifacts");
await mkdir(artifacts, { recursive: true });
const originalEnv = readFileSync(path.join(root, "next-env.d.ts"), "utf8");
const originalConfig = readFileSync(path.join(root, "tsconfig.json"), "utf8");
const origin = "http://localhost:3109";
let mode = "ready";
let accountId = "fixture",
  dropCreateResponse = false;
const albums = new Map();
const creationKeys = new Map();
const calls = [];
const cartAdds = [];
const fixture = createServer(async (req, res) => {
  calls.push(req.url);
  res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader("Access-Control-Allow-Credentials", "true");
  res.setHeader("Access-Control-Allow-Headers", "content-type,x-csrf-token,authorization");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,PATCH,PUT,OPTIONS");
  if (req.method === "OPTIONS") return res.writeHead(204).end();
  res.setHeader("Content-Type", "application/json");
  if (req.url.startsWith('/api/checkout/albums/') && req.method === 'POST') {
    assert.equal(req.headers['x-csrf-token'], 'fixture');
    let raw = ''; for await (const chunk of req) raw += chunk;
    cartAdds.push({ id: req.url.split('/').at(-1), ...JSON.parse(raw) });
    return res.end(JSON.stringify({ success: true, data: { cartItemId: 'fixture-cart', revision: cartAdds.at(-1).baseRevision } }));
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
    if (req.method === "GET" && id === 'formats') return send([{ id: fixtureSelection.productId, name: 'Everyday album', groups: Object.entries(fixtureSelection.choices).map(([key, value]) => ({ id: key, label: key, required: true, defaultOptionId: value, options: [{ id: value, label: value }] })) }]);
    if (req.method === "GET" && !id)
      return send({
        items: [...albums.values()].filter(
          (row) =>
            row.owner === accountId && !row.deletedAt && !!row.trashedAt === (url.searchParams.get("trash") === "true") &&
            (url.searchParams.get("trash") === "true" || !!row.archivedAt === (url.searchParams.get("archived") === "true")),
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
    if (req.method === "POST" && url.pathname.endsWith('/configure')) {
      const row = albums.get(id); row.configuration = fixtureConfiguration; row.designState = 'PHOTOS'; row.revision++; collectionFixture.project = row; return send(row);
    }
    if (req.method === "POST" && url.pathname.endsWith('/copy')) {
      const row = albums.get(id); const copy = { ...row, id: randomUUID(), title: row.title + ' - copy', revision: 1, inCart: false, order: null, designState: 'READY' };
      albums.set(copy.id, copy); collectionFixture.project = copy; return send(copy, 201);
    }
    if (req.method === "POST" && url.pathname.endsWith('/lifecycle')) {
      const row = albums.get(id);
      if (!row || row.owner !== accountId) return fail(404, 'NOT_FOUND', 'Album unavailable');
      if (body.baseRevision !== row.revision) return fail(409, 'CONFLICT', 'Refresh albums');
      if (body.action === 'trash') { row.trashedAt = new Date().toISOString(); row.deleteAfter = new Date(Date.now()+15*86400000).toISOString(); row.inCart = false; }
      if (body.action === 'restore') row.trashedAt = null;
      if (body.action === 'delete') row.deletedAt = new Date().toISOString();
      row.revision++; return send({ action: body.action });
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
        return fail(503, "RESPONSE_INTERRUPTED", "The response was interrupted. Please retry.");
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
async function until(fn, label, count = 120) {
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
  await until(() => {
    try { port = readFileSync(portFile, "utf8").split(/\r?\n/)[0]; return /^\d+$/.test(port); }
    catch { return false; }
  }, "Browser debugging port", 240);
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
    if (data.method === 'Fetch.requestPaused') {
      void command('Fetch.fulfillRequest', { requestId: data.params.requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'text/html' }], body: Buffer.from('<html><body>Checkout handoff verified</body></html>').toString('base64') });
    }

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
  const go = async (route) => {
    await command("Page.navigate", { url: origin + route });
    await waitFor(
      `location.pathname + location.search === ${JSON.stringify(route)} && !!document.querySelector('main h1')`,
      route,
    );
    await delay(700);
  };
  const click = async (text) => {
    await waitFor(`(()=>{const el=[...document.querySelectorAll('button')].find(e=>e.textContent.trim()===${JSON.stringify(text)});return el && !el.disabled})()`, 'Enabled button: ' + text);
    return evaluate(
      `(()=>{const el=[...document.querySelectorAll('button')].find(e=>e.textContent.trim()===${JSON.stringify(text)});if(!el)throw new Error('Missing button');el.click()})()`,
    );
  };
  await command("Runtime.enable");
  await command("Page.enable");
  await command("Emulation.setFocusEmulationEnabled", { enabled: true });
  if (!process.env.STUDIO_FLOW_ONLY) {
  for (const width of [1440, 768, 390, 320]) {
    await command("Emulation.setDeviceMetricsOverride", {
      width,
      height: 1000,
      deviceScaleFactor: 1,
      mobile: width < 800,
    });
    for (const route of ["/", "/workspace", "/new"]) {
      await go(route);
      await waitFor(
        "document.querySelector('.session-pill')?.textContent.includes('Asha')",
        "Shared backend session",
      );
      await waitFor(
        "Array.from(document.images).every(i=>i.complete && i.naturalWidth>0)",
        "Images loaded",
      );
      assert(
        await evaluate("document.documentElement.scrollWidth <= innerWidth+1"),
        "No overflow at " + width + route,
      );
      assert.equal(await evaluate("document.querySelectorAll('h1').length"), 1);
      assert.equal(await evaluate("document.querySelectorAll('.sidebar').length"), 0, "No sidebar navigation");
      const shot = await command("Page.captureScreenshot", {
        format: "png",
        captureBeyondViewport: false,
      });
      await writeFile(
        path.join(
          artifacts,
          (route === "/" ? "home" : route.slice(1)) + "-" + width + ".png",
        ),
        Buffer.from(shot.data, "base64"),
      );
    }
    await go("/workspace");
    await waitFor("document.querySelector('.session-pill')?.textContent.includes('Asha')", "Workspace hydrated");
    await click("A little adventure");
    await waitFor("document.querySelector('.sample-photo img').getAttribute('src').includes('coast')", "Changed sample spread");
    await evaluate(
      "document.querySelector('[aria-label=\"Zoom in\"]').click()",
    );
    await waitFor("document.querySelector('.zoom-controls').textContent.includes('110%')", "Zoom updated");
    await click("Reset");
    await waitFor("document.querySelector('.zoom-controls').textContent.includes('100%')", "Zoom reset");
    console.log(
      "PASS responsive routes, session and preview controls at " + width,
    );
  }
  const fill = (name, value) =>
    evaluate(
      `(()=>{const el=document.querySelector('[name="${name}"]'); const proto=el.tagName==='SELECT'?HTMLSelectElement.prototype:HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(proto,'value').set.call(el,${JSON.stringify(value)}); el.dispatchEvent(new Event(el.tagName==='SELECT'?'change':'input',{bubbles:true}));})()`,
    );
  await go("/new");
  await waitFor(
    `!!document.querySelector('input[name="title"]')`,
    "New album form",
  );
  await fill("title", "Monsoon memories");
  await fill("occasion", "TRAVEL");
  dropCreateResponse = true;
  await click("Create my album");
  await waitFor(
    `document.body?.textContent.includes('Retry creating album')`,
    "Lost response recovery",
  );
  assert.equal(albums.size, 1);
  await click("Retry creating album");
  await waitFor(
    `location.pathname.startsWith('/projects/') && document.querySelector('input[name="title"]')?.value==='Monsoon memories'`,
    "Created project",
  );
  assert.equal(
    albums.size,
    1,
    "Lost-response retry does not create another draft",
  );
  const albumId = [...albums.keys()][0];
  assert.equal(await evaluate("document.querySelector('.album-details-form').open"), false, 'Metadata is secondary');
  await evaluate("document.querySelector('.album-details-form summary').click()");
  await fill("title", "Our monsoon story");
  await click("Save details");
  await waitFor(
    `document.querySelector('[role="status"]')?.textContent.includes('saved') || document.body?.textContent.includes('Your album details are saved.')`,
    "Save",
  );
  await until(
    () => albums.get(albumId).title === "Our monsoon story",
    "Persisted rename",
  );
  await go("/projects/" + albumId);
  await waitFor(
    `document.querySelector('input[name="title"]')?.value==='Our monsoon story'`,
    "Refresh restores persisted title",
  );
  await evaluate("document.querySelector('.album-details-form summary').click()");
  albums.get(albumId).revision++;
  albums.get(albumId).title = "Another tab saved this";
  await fill("title", "Keep my typed changes");
  await click("Save details");
  await waitFor(
    `document.body?.textContent.includes('Load latest details')`,
    "Revision conflict",
  );
  assert.equal(
    await evaluate(`document.querySelector('input[name="title"]').value`),
    "Keep my typed changes",
  );
  await click("Load latest details");
  await waitFor(
    `document.body?.textContent.includes('Latest saved details loaded')`,
    "Conflict recovery",
  );
  assert.equal(
    await evaluate(`document.querySelector('input[name="title"]').value`),
    "Keep my typed changes",
  );
  await click("Save details");
  await until(
    () => albums.get(albumId).title === "Keep my typed changes",
    "Recovered save",
  );
  await evaluate("document.querySelector('.album-management summary').click()");
  await click('Move to Trash');
  await waitFor("location.pathname === '/' && !!document.querySelector('#albums-title')");
  await click('Trash');
  await waitFor("document.querySelector('.studio-album-card h3')?.textContent === 'Keep my typed changes'");
  assert.equal(await evaluate("document.querySelectorAll('[role=dialog]').length"), 0);
  await click('Restore album');
  await waitFor("document.body?.textContent.includes('Album restored.')");
  assert.equal(albums.get(albumId).trashedAt, null);
  // Preserve access to older archived albums as well.
  albums.get(albumId).archivedAt = new Date().toISOString();
  await go('/projects/' + albumId); await click('Restore album');
  await waitFor("document.body?.textContent.includes('on your shelf again')");
  assert.equal(albums.get(albumId).archivedAt, null);
  for (const width of [1440, 390, 320]) {
    await command("Emulation.setDeviceMetricsOverride", {
      width,
      height: 1000,
      deviceScaleFactor: 1,
      mobile: width < 800,
    });
    assert(
      await evaluate("document.documentElement.scrollWidth <= innerWidth+1"),
      "Project detail overflow at " + width,
    );
    const shot = await command("Page.captureScreenshot", {
      format: "png",
      captureBeyondViewport: false,
    });
    await writeFile(
      path.join(artifacts, `project-${width}.png`),
      Buffer.from(shot.data, "base64"),
    );
  }
  accountId = "second-fixture";
  await evaluate(`window.dispatchEvent(new Event('focus'))`);
  await waitFor(
    `document.querySelector('.session-pill')?.textContent.includes('Maya') && document.body?.textContent.includes('does not belong')`,
    "Account change clears private project",
  );
  assert(
    !(await evaluate(
      `document.body?.textContent.includes('Keep my typed changes')`,
    )),
  );
  console.log(
    "PASS create/lost-response retry, reload, rename/conflict recovery, trash/restore, legacy archive recovery, account isolation, mobile detail",
  );
  }
  accountId = "second-fixture";
  const legacy = { id: randomUUID(), owner: accountId, title: 'An older memory', occasion: 'TRAVEL', revision: 1, archivedAt: null, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
  albums.set(legacy.id, legacy);
  await go(`/projects/${legacy.id}`);
  await waitFor("[...document.querySelectorAll('a')].some(el=>el.textContent.trim()==='Choose album format')");
  await evaluate("[...document.querySelectorAll('a')].find(el=>el.textContent.trim()==='Choose album format').click()");
  await waitFor("location.pathname.endsWith('/configure') && !!document.querySelector('option[value=clalbumoproduct000000000001]')");
  await evaluate("(()=>{const el=document.querySelector('select');el.value='clalbumoproduct000000000001';el.dispatchEvent(new Event('change',{bubbles:true}));})()");
  await waitFor("document.body?.textContent.includes('24 photos minimum')");
  await command('Emulation.setDeviceMetricsOverride', { width: 390, height: 1000, deviceScaleFactor: 1, mobile: true });
  assert(await evaluate('document.documentElement.scrollWidth <= innerWidth+1'));
  await writeFile(path.join(artifacts, 'configure-mobile.png'), Buffer.from((await command('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  await click('Save format & add photos');
  await waitFor(`location.pathname === '/projects/${legacy.id}/photos'`);
  assert.equal(legacy.title, 'An older memory'); assert.equal(legacy.occasion, 'TRAVEL');
  albums.delete(legacy.id);
  console.log('PASS older draft configures in place with name and occasion preserved');
  const startUrl = '/start?' + new URLSearchParams({ product: fixtureSelection.productId, choices: JSON.stringify(fixtureSelection.choices), quantity: '2', text: 'Our summer' });
  await command('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  await command('Page.navigate', { url: origin + startUrl });
  await waitFor("document.body?.textContent.includes('Continue to photos')", 'Validated configuration');
  assert(await evaluate("document.body?.textContent.includes('24 photos minimum') && document.body?.textContent.includes('Hardcover')"));
  await click('Continue to photos');
  await waitFor("location.pathname.endsWith('/photos') && !!document.querySelector('input[type=file]')", 'Configured project created');
  const configuredId = collectionFixture.project.id;
  const addFiles = (count, prefix) => evaluate(`(async()=>{const blob=await(await fetch('/images/family.webp')).blob(); const transfer=new DataTransfer(); for(let i=0;i<${count};i++)transfer.items.add(new File([blob], ${JSON.stringify(prefix)}+i+'.webp',{type:'image/webp'}));const input=document.querySelector('input[type=file]');input.files=transfer.files;input.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  await waitFor("!document.querySelector('input[type=file]').disabled");
  collectionFixture.failUploads = true;
  await addFiles(23, 'owner-');
  await waitFor("document.querySelectorAll('.studio-upload-queue small').length === 23 && [...document.querySelectorAll('.studio-upload-queue small')].every(el=>el.textContent.includes('did not finish'))", 'Interrupted batch retained');
  const uploadOwner = accountId;
  accountId = 'queue-isolation-account';
  await go(`/projects/${configuredId}/photos`);
  await waitFor("document.body?.textContent.includes('Album unavailable')");
  assert.equal(await evaluate("document.querySelectorAll('.studio-upload-queue li').length"), 0, 'Another account cannot recover these files');
  accountId = uploadOwner;
  collectionFixture.failUploads = false;
  await command('Page.reload');
  await waitFor("document.querySelector('.studio-ready-count strong')?.textContent==='23'", '23 owner photos ready');
  assert.equal(collectionFixture.photos.length, 23, 'Reload recovery reuses upload tickets');
  assert((await evaluate('location.pathname')).endsWith('/photos'), 'Cannot advance below minimum');
  assert.equal(await evaluate("document.querySelector('.album-steps [aria-current=step]')?.textContent"), '2Photos');
  await evaluate("document.querySelector('.studio-invitation summary').click()");
  await click('Create a private QR');
  await waitFor("!!document.querySelector('.invite-qr')", 'Locally generated QR');
  const inviteUrl = await evaluate("document.querySelector('.studio-invitation input[readonly]').value");
  assert(inviteUrl.includes('#' + collectionFixture.token));
  await writeFile(path.join(artifacts, 'collection-desktop.png'), Buffer.from((await command('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  const authCalls = calls.filter(url => url === '/api/auth/me').length;
  await command('Page.navigate', { url: inviteUrl });
  await waitFor("document.body?.textContent.includes('Add my moments')", 'Guest invite page');
  await click('Add my moments');
  await waitFor("!!document.querySelector('input[type=file]')", 'Guest upload-only session');
  assert.equal(await evaluate('location.hash'), '');
  assert.equal(await evaluate("document.querySelectorAll('.sidebar,.session-pill,.studio-photo-grid').length"), 0);
  assert.equal(calls.filter(url => url === '/api/auth/me').length, authCalls, 'Guest page does not bootstrap cookie auth');
  await waitFor("!document.querySelector('input[type=file]').disabled");
  collectionFixture.failUploads = true;
  await addFiles(1, 'friend-');
  await waitFor("document.querySelector('.studio-upload-queue')?.textContent.includes('did not finish')");
  collectionFixture.failUploads = false;
  await command('Page.reload');
  await waitFor("document.querySelector('.guest-status')?.textContent.includes('Added to their album')", 'Guest processing status');
  await command('Emulation.setDeviceMetricsOverride', { width: 390, height: 1000, deviceScaleFactor: 1, mobile: true });
  assert(await evaluate('document.documentElement.scrollWidth <= innerWidth+1'));
  await writeFile(path.join(artifacts, 'guest-mobile.png'), Buffer.from((await command('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  await command('Page.navigate', { url: origin + `/projects/${configuredId}/photos?auto=1` });
  await waitFor("document.body?.textContent.includes('From Mira')", 'Guest photo synced in owner library');
  await waitFor("location.pathname.endsWith('/edit') && !!document.querySelector('.album-canvas')", 'Minimum reached auto-opens designer');
  await waitFor("document.body?.textContent.includes('All changes saved')", 'Initial auto-layout saved');
  assert.equal(collectionFixture.design.pages.length, 20);
  assert.equal(await evaluate("document.querySelector('.album-steps [aria-current=step]')?.textContent"), '3Design');
  assert.equal(await evaluate("getComputedStyle(document.querySelector('.page-strip')).flexDirection"), 'row');
  const coverTitle = value => evaluate(`(()=>{const input=document.querySelector('.design-controls input:not([type=range])');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,${JSON.stringify(value)});input.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  await click('Text');
  await coverTitle('A summer to keep');
  await waitFor("document.querySelector('.album-cover-title h2')?.textContent==='A summer to keep'");
  await click('Undo');
  await waitFor("document.querySelector('.album-cover-title h2')?.textContent==='Our summer'");
  await click('Redo');
  await waitFor("document.querySelector('.album-cover-title h2')?.textContent==='A summer to keep'");
  await click('Layouts');
  await evaluate("(()=>{const select=document.querySelector('.template-control select');select.value='travel';select.dispatchEvent(new Event('change',{bubbles:true}));})()");
  await waitFor("document.querySelector('.album-canvas').classList.contains('template-travel')");
  await waitFor("document.body?.textContent.includes('All changes saved')", 'Edits auto-saved');
  assert.equal(collectionFixture.design.cover.title, 'A summer to keep');
  assert.equal(collectionFixture.design.template, 'travel');
  await go(`/projects/${configuredId}/edit`);
  await waitFor("document.querySelector('.album-cover-title h2')?.textContent==='A summer to keep'", 'Saved document reload');
  for (const width of [1440, 768, 390, 320]) {
    await command('Emulation.setDeviceMetricsOverride', { width, height: 1000, deviceScaleFactor: 1, mobile: width < 800 });
    await delay(200);
    assert(await evaluate('document.documentElement.scrollWidth <= innerWidth+1'), 'Editor fits at ' + width);
    assert(await evaluate('document.documentElement.scrollHeight <= innerHeight+1'), 'Editor has no outer scrolling at ' + width);
    await writeFile(path.join(artifacts, `designer-${width}.png`), Buffer.from((await command('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
    assert(await evaluate("(()=>{const panel=document.querySelector('.editor-inspector').getBoundingClientRect();const tabs=document.querySelector('.editor-tool-tabs').getBoundingClientRect();return panel.height>50 && panel.bottom<=innerHeight+1 && (innerWidth>700 ? panel.left>=tabs.right-1 : panel.top>=tabs.bottom-1)})()"), 'Tool panel fits beside or below its navigation');
    assert(await evaluate("(()=>{const stage=document.querySelector('.book-stage').getBoundingClientRect();const book=document.querySelector('.book-object').getBoundingClientRect();const strip=document.querySelector('.page-strip').getBoundingClientRect();return book.width>40 && book.height>40 && book.top>=stage.top && book.bottom<=stage.bottom+1 && strip.bottom<=innerHeight})()"), 'Book and filmstrip remain inside workspace at ' + width);
    await writeFile(path.join(artifacts, `designer-${width}.png`), Buffer.from((await command('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  }
  await click('Layouts');
  await click('Full page');
  await waitFor("document.querySelector('.book-page').classList.contains('borderless')");
  await click('Text');
  await evaluate("(()=>{const el=document.querySelector('[aria-label=\"Text font\"]');el.value='serif';el.dispatchEvent(new Event('change',{bubbles:true}));})()");
  await waitFor("getComputedStyle(document.querySelector('.album-cover-title')).fontFamily.includes('Georgia')");
  await waitFor("document.body.textContent.includes('All changes saved')");
  await click('Preview book');
  assert.equal(await evaluate("document.querySelector('.album-steps [aria-current=step]')?.textContent"), '4Preview');
  await waitFor("!!document.querySelector('.is-preview') && !document.querySelector('.design-controls')");
  await command('Fetch.enable', { patterns: [{ urlPattern: 'http://localhost:3000/cart', requestStage: 'Request' }] });
  await waitFor("!!document.querySelector('.proof-confirm input')");
  assert(await evaluate("Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()==='Add to cart')?.disabled"),'Proof approval required');
  await evaluate("document.querySelector('.proof-confirm input').click()");
  await click('Approve this design');
  await waitFor("document.querySelector('.print-checks')?.textContent.includes('approved by you')");
  await click('Add to cart');
  await waitFor("location.href === 'http://localhost:3000/cart' && document.body?.textContent.includes('Checkout handoff verified')");
  assert.equal(cartAdds.length, 1); assert.equal(cartAdds[0].id, configuredId); assert.equal(cartAdds[0].baseRevision, albums.get(configuredId).revision);
  await command('Fetch.disable');
  await go(`/projects/${configuredId}/edit`); await click('Preview book');
  await click('Next →');
  await waitFor("document.querySelector('.page-navigation').textContent.includes('Pages 1–2 of 20')");
  await waitFor("document.querySelectorAll('.open-book > .book-page').length===2 && !document.querySelector('.book-library') && !document.querySelector('.book-page button')");
  await evaluate("(()=>{const stage=document.querySelector('.book-stage');stage.focus();stage.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));})()");
  await waitFor("document.querySelector('.page-navigation').textContent.includes('Pages 3–4')");
  await command('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  await new Promise(resolve=>setTimeout(resolve,800));
  await writeFile(path.join(artifacts,'book-spread-preview.png'),Buffer.from((await command('Page.captureScreenshot',{format:'png'})).data,'base64'));

  await click('Back to editing');
  await evaluate("document.querySelector('[aria-label=\"Select page 4 photo space 1\"]').click()");
  await click('Text');
  await waitFor("document.querySelector('.tool-modes').textContent.includes('Page 4')");
  await evaluate("(()=>{const el=document.querySelector('.text-control input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,'A day worth keeping');el.dispatchEvent(new Event('input',{bubbles:true}));})()");
  await waitFor("document.querySelectorAll('.open-book > .book-page .album-caption')[1].textContent==='A day worth keeping'");
  await click('Layouts');
  await click('Full page');
  await waitFor("document.querySelectorAll('.open-book > .book-page')[1].classList.contains('borderless') && !document.querySelectorAll('.open-book > .book-page')[0].classList.contains('borderless')");
  await waitFor("document.body.textContent.includes('All changes saved')");
  assert(await evaluate("(()=>{const page=document.querySelectorAll('.open-book > .book-page')[1];const photo=page.querySelector('.album-photos');return Math.abs(page.getBoundingClientRect().height-photo.getBoundingClientRect().height)<1})()"),'Full-page image occupies the entire page even with a caption');
  assert.equal(collectionFixture.design.pages[3].appearance.margin,0);
  assert.equal(collectionFixture.design.cover.appearance.font,'serif');
  await click('Photos');
  await evaluate('window.scrollTo(0,0)');
  await writeFile(path.join(artifacts,'book-spread-editor.png'),Buffer.from((await command('Page.captureScreenshot',{format:'png'})).data,'base64'));
  await click('Focus view');
  await waitFor("getComputedStyle(document.querySelector('.studio-header')).display==='none'");
  await evaluate("document.querySelector('[aria-label=\"Zoom in\"]').click()");
  await waitFor("document.querySelector('.book-stage').classList.contains('is-zoomed')");
  await evaluate("document.querySelector('[aria-label=\"Fit book to workspace\"]').click()");
  await waitFor("!document.querySelector('.book-stage').classList.contains('is-zoomed')");
  await evaluate("window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}))");
  await waitFor("getComputedStyle(document.querySelector('.studio-header')).display!=='none'");
  for (const [width,height] of [[1366,768],[1280,600],[844,390],[390,667]]) {
    await command('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<700});
    await delay(250);
    assert(await evaluate('document.documentElement.scrollHeight<=innerHeight+1 && document.documentElement.scrollWidth<=innerWidth+1'),'Contained workspace '+width+'x'+height);
    assert(await evaluate("(()=>{const r=document.querySelector('.book-object').getBoundingClientRect();const stage=document.querySelector('.book-stage').getBoundingClientRect();return r.width>40 && r.height>40 && r.top>=stage.top && r.bottom<=stage.bottom+1})()"),'Fit book on short screens');
    await writeFile(path.join(artifacts,`workspace-${width}x${height}.png`),Buffer.from((await command('Page.captureScreenshot',{format:'png'})).data,'base64'));
  }
  await command('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});
  assert.equal(await evaluate("document.querySelectorAll('.spread-thumbnail').length"),11);
  const dimension=fixtureConfiguration.options.find(o=>o.kind==='dimension');
  for(const [width,height] of [[6,9],[12,8]]) {
    dimension.width=width;dimension.height=height;
    await go(`/projects/${configuredId}/edit`);
    await click('Next →');
    await waitFor("document.querySelectorAll('.open-book > .book-page').length===2");
    const ratio=await evaluate("(()=>{const r=document.querySelector('.open-book > .book-page').getBoundingClientRect();return r.width/r.height})()");
    assert(Math.abs(ratio-width/height)<0.01,'Book respects physical dimensions');
  }
  dimension.width=8;dimension.height=8;
  assert(collectionFixture.saveCount >= 2);
  await go(`/projects/${configuredId}/photos`);
  await waitFor("!!document.querySelector('.studio-photo-card input:disabled')");
  await waitFor("!document.querySelector('input[type=file]').disabled");
  const beforeReconnect = collectionFixture.photos.length;
  await command('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await evaluate("(()=>{const transfer=new DataTransfer();transfer.items.add(new File([new Uint8Array([1,2,3])],'reconnect.jpg',{type:'image/jpeg'}));const input=document.querySelector('input[type=file]');input.files=transfer.files;input.dispatchEvent(new Event('change',{bubbles:true}));})()");
  await waitFor("document.querySelector('.studio-upload-panel')?.textContent.includes('Offline.')");
  await command('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await waitFor("document.querySelector('.studio-upload-queue')?.textContent.includes('Upload complete')", 'Reconnect resumes queued photo');
  assert.equal(collectionFixture.photos.length, beforeReconnect + 1);
  const usedPhoto = collectionFixture.design.cover.photo.assetId;
  await go(`/projects/${configuredId}/edit?photo=${usedPhoto}`);
  await waitFor("!!document.querySelector('.design-controls')");
  await go(`/projects/${configuredId}/photos`);
  await evaluate("document.querySelector('.studio-invitation summary').click()");
  await click('Close all invitation links');
  await waitFor("document.body?.textContent.includes('All invitation links are closed.')");
  await command('Page.navigate', { url: inviteUrl });
  await waitFor("document.querySelector('[role=alert]')?.textContent.includes('unavailable')");
  console.log('PASS configured handoff, real browser file upload transport, QR guest isolation, library sync, photo threshold, auto-layout, autosave, undo/redo, reload and responsive preview');
  const configured = albums.get(configuredId);
  configured.designState = 'DESIGN'; await go('/');
  await waitFor("document.querySelector('.shelf-card-actions a')?.textContent === 'Continue design'");
  configured.designState = 'READY'; await go('/');
  await waitFor("document.querySelector('.shelf-card-actions a')?.textContent === 'Review album'");
  assert((await evaluate("document.querySelector('.shelf-card-actions a').getAttribute('href')")).endsWith('?preview=1'));
  await evaluate("document.querySelector('.shelf-card-actions a').click()");
  await waitFor("!!document.querySelector('.is-preview')");
  configured.inCart = true; await go('/');
  await waitFor("document.querySelector('.album-status')?.textContent === 'Added to cart'");
  assert.equal(await evaluate("document.querySelector('.shelf-card-actions a').textContent"), 'View cart');
  configured.inCart = false; configured.order = { id: 'fixture-order', status: 'PENDING_PAYMENT' }; await go('/');
  await waitFor("document.querySelector('.shelf-card-actions a')?.textContent === 'Complete payment'");
  configured.order.status = 'PAID'; await go('/');
  await waitFor("document.querySelector('.album-status')?.textContent === 'Ordered'");
  await evaluate("document.querySelector('.album-management summary').click()"); await click('Move to Trash');
  await waitFor("document.body?.textContent.includes('Moved to Trash')"); await click('Trash');
  await waitFor("!!document.querySelector('.album-management summary')");
  await evaluate("document.querySelector('.album-management summary').click()"); await click('Delete permanently');
  await waitFor("document.body?.textContent.includes('Album deleted.')");
  assert(configured.deletedAt); assert.equal(await evaluate("document.querySelectorAll('[role=dialog]').length"), 0);
  console.log('PASS contextual draft/review/cart/payment/order actions and inline permanent deletion');
  // Use an independent source so the existing lifecycle assertions remain isolated.
  const copySource = { ...configured, id: randomUUID(), deletedAt: null, trashedAt: null, revision: 1 };
  albums.set(copySource.id, copySource); collectionFixture.project = copySource;
  await go(`/projects/${copySource.id}`);
  await evaluate("document.querySelector('.album-management summary').click()");
  await click('Duplicate album');
  await waitFor("location.pathname.endsWith('/edit') && !!document.querySelector('.is-preview')");
  assert.notEqual(collectionFixture.project.id, copySource.id); assert.equal(collectionFixture.project.order, null);
  await go(`/projects/${copySource.id}`);
  await evaluate("document.querySelector('.album-management summary').click()");
  await click('Reorder this album');
  await waitFor("location.pathname.endsWith('/edit') && !!document.querySelector('.is-preview')");
  assert.notEqual(collectionFixture.project.id, copySource.id);
  console.log('PASS interrupted owner/guest uploads recover on reload, photo guards and duplicate/reorder review flow');
  mode = "guest";
  await go("/");
  await waitFor(
    "document.querySelector('.session-pill')?.textContent.includes('Sign in')",
    "Signed-out state",
  );
  assert.equal(
    await evaluate(
      "document.querySelector('.session-pill').getAttribute('href')",
    ),
    "http://localhost:3000/login",
  );
  mode = "unavailable";
  await go("/");
  await waitFor(
    "document.querySelector('.session-pill')?.textContent.includes('Account unavailable')",
    "Offline backend fallback",
  );
  await go("/missing");
  assert(
    await evaluate(
      "document.querySelector('h1').textContent.includes('isn’t here')",
    ),
  );
  assert.equal(errors.length, 0, errors.join("\n"));
  assert(
    calls.every(
      (url) =>
        url.startsWith("/api/auth/") || url.startsWith("/api/studio/projects") || url.startsWith('/api/studio/guest') || url.startsWith('/fixture-upload/') || url.startsWith('/api/checkout/albums/'),
    ),
    "Only authentication and project APIs are called",
  );
  console.log(
    "PASS guest/offline account states, 404 and no runtime exceptions",
  );
} finally {
  socket?.close();
  chrome?.kill();
  next.kill();
  fixture.closeAllConnections();
  await new Promise((resolve) => fixture.close(resolve));
  await writeFile(path.join(artifacts, "preview.log"), log);
  await writeFile(path.join(root, "next-env.d.ts"), originalEnv);
  await writeFile(path.join(root, "tsconfig.json"), originalConfig);
}
