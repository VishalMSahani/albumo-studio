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
  const previewImageRequests=[];
  socket.addEventListener("message", (event) => {
    const data = JSON.parse(event.data);
    if(data.method === "Network.requestWillBeSent" && data.params.type === "Image" && data.params.request.url.includes("preview-photo=")) previewImageRequests.push(data.params.requestId);
    if (data.method === 'Fetch.requestPaused') {
      void command('Fetch.fulfillRequest', { requestId: data.params.requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'text/html' }], body: Buffer.from('<html><body>Checkout handoff verified</body></html>').toString('base64') });
    }

    if (data.method === "Runtime.consoleAPICalled") {
      const message=data.params.args.map(arg=>arg.value||arg.description||"").join(" ");
      if (message.includes("If you do not provide a visible label") && !errors.includes(message)) {
        errors.push(message);
      }
      if(message.includes("textValue") && message.includes("ListBoxItem")) errors.push(message);
      if (message.includes("<Pressable> child must")) errors.push(message);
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
    // Existing photo-management assertions explicitly exercise the optional library.
    if (/^\/projects\/[^/]+\/photos$/.test(route)) route += "?view=library";
    await command("Page.navigate", { url: origin + route });
    const destination = route.replace(/^(\/projects\/[^/]+)\/edit\?preview=1$/, "$1/preview");
    await waitFor(
      `location.pathname + location.search === ${JSON.stringify(destination)} && !!document.querySelector('main h1')`,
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
  async function verifyLayoutTools(configuredId) {
  const originalLibrarySize=collectionFixture.photos.length;
  await go(`/projects/${configuredId}/edit`);
  await click('Next →');
  await click('Layouts');
  await waitFor("!!document.querySelector('[aria-label=\"Choose a layout\"] img')");
  assert(await evaluate("[...document.querySelectorAll('[aria-label=\"Choose a layout\"] img')].every(img=>img.getAttribute('src')==='/images/layout-landscape.svg')"),'Layout thumbnails use only the common landscape sample');
  assert(await evaluate("!document.querySelector('[aria-label=\"Choose a layout\"] details').open"),'Page options start neatly collapsed');

  await evaluate("document.querySelector('[aria-label=\"Photos per page\"]').closest('label').querySelector('button').click()");
  await waitFor("!!document.querySelector('[role=option][data-key=\"4\"]')");
  await command('Input.dispatchKeyEvent',{type:'keyDown',key:'6',code:'Digit6',text:'6',windowsVirtualKeyCode:54});
  await command('Input.dispatchKeyEvent',{type:'keyUp',key:'6',code:'Digit6',windowsVirtualKeyCode:54});
  await waitFor("document.activeElement?.getAttribute('data-key')==='6'",'Typing selects the matching photo-count option');

  await evaluate("document.querySelector('[role=option][data-key=\"4\"]').click()");
  await waitFor("!!document.querySelector('[aria-label=\"Apply Four favourites\"]:not(:disabled)')");
  await evaluate("document.querySelector('[aria-label=\"Apply Four favourites\"]').click()");
  await waitFor("document.querySelectorAll('.open-book > .book-page:first-child [data-photo-frame]').length===4");
  await writeFile(path.join(artifacts,'studio-layouts-panel.png'),Buffer.from((await command('Page.captureScreenshot',{format:'png'})).data,'base64'));
  await evaluate("document.querySelector('[aria-label=\"Choose a layout\"] details summary').click()");
  await click('Lock page');
  assert(await evaluate("[...document.querySelectorAll('[aria-label=\"Page layout editing\"] button')].find(button => button.textContent.trim() === 'Page layout').disabled"), 'Locked page disables the layout popover trigger');
  assert(await evaluate("document.querySelector('[aria-label=\"Apply Four favourites\"]').disabled"), 'Locked page cannot change layout');
  await click('Unlock page');
  await click('Text');
  await click('Add text box');
  await waitFor("!!document.querySelector('[data-text-id]')");
  await evaluate("(()=>{const e=document.querySelector('[data-studio-text-editor] textarea');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(e,'Our Paris story');e.dispatchEvent(new Event('input',{bubbles:true}));})()");

  const shortcut=async(key,shift=false)=>{
    await command('Input.dispatchKeyEvent',{type:'keyDown',key,code:'Key'+key.toUpperCase(),windowsVirtualKeyCode:key.toUpperCase().charCodeAt(0),modifiers:2|(shift?8:0)});
    await command('Input.dispatchKeyEvent',{type:'keyUp',key,code:'Key'+key.toUpperCase(),windowsVirtualKeyCode:key.toUpperCase().charCodeAt(0),modifiers:0});
  };
  const focusText=()=>evaluate("document.querySelector('[aria-label=\"Text box\"]').focus()");
  await evaluate("(()=>{const e=document.querySelector('[aria-label=\"Font size (pt)\"]');e.focus();e.select();})()");
  await command('Input.insertText',{text:'1'});
  assert.equal(await evaluate("document.querySelector('[aria-label=\"Font size (pt)\"]').value"),'1','Font-size typing keeps intermediate values');
  await command('Input.insertText',{text:'8'});
  await evaluate("document.querySelector('[aria-label=\"Font size (pt)\"]').blur()");
  assert.equal(await evaluate("document.querySelector('[aria-label=\"Font size (pt)\"]').value"),'18');
  await focusText();await shortcut('b');await shortcut('i');await shortcut('u');
  await evaluate("document.querySelector('[aria-label=Strikethrough]').click()");
  assert(await evaluate("(()=>{const text=document.querySelector('[data-text-id]');const css=getComputedStyle(text);return css.fontStyle==='italic'&&Number(css.fontWeight)>=700&&css.textDecorationLine.includes('underline')&&css.textDecorationLine.includes('line-through')})()"),'Text toolbar and shortcuts render all supported formatting');
  await focusText();await shortcut('d');await waitFor("document.querySelectorAll('.open-book [data-text-id]').length===2");
  await shortcut('z');await waitFor("document.querySelectorAll('.open-book [data-text-id]').length===1");
  await shortcut('z',true);await waitFor("document.querySelectorAll('.open-book [data-text-id]').length===2");
  await shortcut('z');await waitFor("document.querySelectorAll('.open-book [data-text-id]').length===1");
  await evaluate("document.querySelector('[aria-label=\"Text box\"]').click()");
  await focusText();await shortcut('c');await shortcut('x');await waitFor("!document.querySelector('.open-book [data-text-id]')");
  await shortcut('v');await waitFor("document.querySelector('.open-book [data-text-id]')?.textContent==='Our Paris story'");
  await evaluate("document.querySelector('[data-studio-text-editor] textarea').focus()");
  await command('Input.dispatchKeyEvent',{type:'keyDown',key:'Delete',code:'Delete',windowsVirtualKeyCode:46});
  await command('Input.dispatchKeyEvent',{type:'keyUp',key:'Delete',code:'Delete',windowsVirtualKeyCode:46});
  assert.equal(await evaluate("document.querySelectorAll('.open-book [data-text-id]').length"),1,'Delete inside a text field preserves its text box');
  await shortcut('z');assert.equal(await evaluate("document.querySelectorAll('.open-book [data-text-id]').length"),1,'Text-field undo does not undo a canvas object operation');
  await shortcut('b');await shortcut('b');

  await evaluate("(()=>{const e=document.querySelector('[data-studio-text-editor] textarea');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(e,'Our Paris story');e.dispatchEvent(new Event('input',{bubbles:true}));e.blur();})()");
  await writeFile(path.join(artifacts,'studio-text-format-toolbar.png'),Buffer.from((await command('Page.captureScreenshot',{format:'png'})).data,'base64'));
  await click('Elements');
  assert(await evaluate("![...document.querySelectorAll('.editor-inspector button')].some(button=>button.textContent.trim()==='Remove photo')"),'Elements does not show unrelated photo controls');

  await waitFor("!!document.querySelector('[aria-label=\"Studio elements\"] img')");
  await writeFile(path.join(artifacts,'studio-elements-library.png'),Buffer.from((await command('Page.captureScreenshot',{format:'png'})).data,'base64'));
  await waitFor("!!document.querySelector('[aria-label=\"Add Paris illustration element\"]:not(:disabled)')");
  await evaluate("document.querySelector('[aria-label=\"Add Paris illustration element\"]').click()");
  await waitFor("!!document.querySelector('[data-element-id] img')");
  // The text box added earlier overlaps the middle of the illustration.
  // Grab its exposed top edge on the canvas, clear of the corner handles.
  const illustrationPoint = async () => {
    const point = await evaluate(`(() => {
      const target = document.querySelector('.open-book [aria-label=Element]');
      const rect = target.getBoundingClientRect();
      const x = rect.x + rect.width / 2, y = rect.y + 6;
      return document.elementFromPoint(x, y) === target ? { x, y } : null;
    })()`);
    assert(point, "Pointer targets the illustration");
    return point;
  };
  const { x, y } = await illustrationPoint();
  const oldLeft=await evaluate("document.querySelector('.open-book [data-element-id]').getBoundingClientRect().left");
  await command('Input.dispatchMouseEvent',{type:'mousePressed',x,y,button:'left',buttons:1,clickCount:1});
  await command('Input.dispatchMouseEvent',{type:'mouseMoved',x:x-30,y:y+18,button:'left',buttons:1});
  assert(await evaluate(`document.querySelector('.open-book [data-element-id]').getBoundingClientRect().left < ${oldLeft-15}`),'Artwork follows the pointer before release');
  await command('Input.dispatchMouseEvent',{type:'mouseReleased',x:x-30,y:y+18,button:'left',clickCount:1});
  await waitFor("document.body.textContent.includes('All changes saved')");
  assert(collectionFixture.design.pages[0].elements[0].x<65,'Drag persists geometry');
  await click('Undo');await waitFor("document.querySelector('[data-element-id]').style.left==='65%'");
  await click('Redo');
  await waitFor("document.querySelector('[data-element-id]').style.left!=='65%'");
  assert.equal(await evaluate("document.querySelectorAll('.selected-slot').length"),0,'Element selection clears photo outline');

  await waitFor("document.body.textContent.includes('All changes saved')");
  assert.equal(collectionFixture.design.pages[0].layout,'four-grid');
  assert.equal(collectionFixture.design.pages[0].textBlocks[0].text,'Our Paris story');
  assert.equal(collectionFixture.design.pages[0].elements[0].assetId,'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');

  // Sidebar navigation belongs to the user; selections update only the contextual bar.
  const panelIs=name=>evaluate("!!document.querySelector('.editor-inspector.panel-"+name+"')");
  const inputValue=async(label,value)=>evaluate(`(()=>{const e=[...document.querySelectorAll('[role=dialog] input')].find(e=>e.closest('div')?.parentElement?.textContent.includes(${JSON.stringify(label)})) || document.querySelector('[role=dialog] input');e.focus();Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,${JSON.stringify(String(value))});e.dispatchEvent(new Event('input',{bubbles:true}));e.blur();})()`);
  const dismissPopover=async()=>{await evaluate("document.querySelector('[role=dialog] input,[role=dialog] button')?.focus()");await command('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await command('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await waitFor("!document.querySelector('[role=dialog]')");};
  await click('Layouts');
  await evaluate("document.querySelector('[aria-label=\"Text box\"]').click()");
  assert(await panelIs('layout'),'Selecting text keeps the Layouts tab open');
  await evaluate("document.querySelector('button[aria-label=\"Text colour\"]').click()");
  await waitFor("!!document.querySelector('[role=dialog][aria-label=\"Text colour\"] input')");
  await dismissPopover();
  await evaluate("document.querySelector('[aria-label=\"Edit selected text\"]').click()");
  await waitFor("!!document.querySelector('[role=dialog] textarea')");
  assert(await panelIs('layout'),'Editing text in its dialog keeps the chosen tab');
  await click('Done');await waitFor("!document.querySelector('[role=dialog]')");
  await evaluate("document.querySelector('[aria-label=\"Select page 1 photo space 2\"]').click()");
  await waitFor("!!document.querySelector('[role=toolbar][aria-label=\"Photo editing\"]')");
  assert(await panelIs('layout'),'Selecting a photo keeps the Layouts tab open');
  await click('Crop');await waitFor("!!document.querySelector('[role=dialog][aria-label=Crop] input')");
  await inputValue('Zoom (%)',125);await dismissPopover();await waitFor("document.body.textContent.includes('All changes saved')");
  assert.equal(collectionFixture.design.pages[0].photos.find(p=>p.slot===1).zoom,1.25,'Crop controls update the selected photo');
  await click('Undo');
  await click('Position');await waitFor("!!document.querySelector('[role=dialog][aria-label=Position] input')");
  await inputValue('X (%)',17);await dismissPopover();await waitFor("document.body.textContent.includes('All changes saved')");
  assert.equal(collectionFixture.design.pages[0].frames[1].x,17,'Position controls update the selected photo frame');
  await click('Margins');await waitFor("!!document.querySelector('[role=dialog][aria-label=Margins] input')");
  await inputValue('Page margin (%)',8);await dismissPopover();await waitFor("document.body.textContent.includes('All changes saved')");
  assert.equal(collectionFixture.design.pages[0].appearance.margin,8);assert.notEqual(collectionFixture.design.pages[0].frames[1].x,17,'Margins also update manually positioned frames');
  await click('Undo');await click('Undo');
  const fullPagePhoto=collectionFixture.design.pages[0].photos.find(p=>p.slot===1).assetId;
  await click('Full-page photo');await waitFor("document.querySelectorAll('.open-book > .book-page:first-child [data-photo-frame]').length===1");
  await waitFor("document.body.textContent.includes('All changes saved')");
  assert.equal(collectionFixture.design.pages[0].photos[0].assetId,fullPagePhoto,'Full-page action retains the selected photo');assert.equal(collectionFixture.design.pages[0].appearance.margin,0);
  await click('Undo');await waitFor("document.querySelectorAll('.open-book > .book-page:first-child [data-photo-frame]').length===4");
  await evaluate("[...document.querySelectorAll('[role=toolbar] button')].find(e=>e.textContent.trim()==='Page layout').click()");
  await waitFor("!!document.querySelector('[aria-label=\"Choose quick page layout\"] img')");
  assert(await evaluate("[...document.querySelectorAll('[role=dialog] [aria-label=\"Choose quick page layout\"] img')].every(img=>img.getAttribute('src')==='/images/layout-landscape.svg')"),"Top layout choices have common landscape previews");
  await evaluate("document.querySelector('[role=dialog] [aria-label=\"Apply Side by side\"]').click()");await dismissPopover();
  await waitFor("document.querySelectorAll('.open-book > .book-page:first-child [data-photo-frame]').length===2");await click('Undo');
  await evaluate("document.querySelector('[aria-label=Element]').click()");
  await waitFor("!!document.querySelector('[role=toolbar][aria-label=\"Element editing\"]')");assert(await panelIs('layout'),'Selecting an element keeps the Layouts tab open');
  await click('Opacity');await waitFor("!!document.querySelector('[role=dialog][aria-label=Opacity] input')");await inputValue('Opacity (%)',50);await dismissPopover();
  await evaluate("document.querySelector('[aria-label=\"Flip element horizontally\"]').click()");await waitFor("document.body.textContent.includes('All changes saved')");
  assert.equal(collectionFixture.design.pages[0].elements[0].opacity,.5);assert.equal(collectionFixture.design.pages[0].elements[0].flipX,true);
  await writeFile(path.join(artifacts,'studio-element-editing-bar.png'),Buffer.from((await command('Page.captureScreenshot',{format:'png'})).data,'base64'));
  await click('Undo');await click('Undo');
  await evaluate("document.querySelector('[aria-label=\"Text box\"]').click()");
  await evaluate("(()=>{const e=document.querySelector('[aria-label=\"Text font\"]');(e.matches('button')?e:e.querySelector('button')).click()})()");
  await waitFor("!!document.querySelector('[role=option][data-key=lora]')");
  assert.equal(await evaluate("document.querySelectorAll('[role=option]').length"),21,"Text picker has 18 added fonts and 3 existing styles");
  await evaluate("document.querySelector('[role=option][data-key=lora]').click()");
  await waitFor("document.body.textContent.includes('All changes saved')");
  assert.equal(collectionFixture.design.pages[0].textBlocks[0].font,'lora','New font persists in the saved design');
  assert(await evaluate("(async()=>{const faces=await document.fonts.load('18px \"Albumo Lora\"','Our Paris story');return faces.length>0&&faces.every(face=>face.status==='loaded')})()"),"The real self-hosted font is loaded");
  assert(await evaluate("getComputedStyle(document.querySelector('.open-book [data-text-id]')).fontFamily.includes('Albumo Lora')"),"Canvas uses the selected font");
  await click('Photos');
  assert(await evaluate("![...document.querySelectorAll('.editor-inspector summary,.editor-inspector button')].some(e=>['Position & size','Bring forward','Send backward','Remove photo'].includes(e.textContent.trim()))"),"Photo sidebar has no duplicated object tools");
  for(const selector of ['[aria-label="Text box"]','[aria-label=Element]','[aria-label="Select page 1 photo space 1"]']){await evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);assert(await panelIs('photos'),'Photo tab stays open across object selections');}
  await click('Text');await evaluate("document.querySelector('[aria-label=Element]').click()");assert(await panelIs('text'),'Text tab stays open when selecting an element');
  await click('Elements');await evaluate("document.querySelector('[aria-label=\"Text box\"]').click()");assert(await panelIs('elements'),'Elements tab stays open when selecting text');
  await waitFor("document.body.textContent.includes('All changes saved')");

  const openElementMenu=async()=>{
    const point = await illustrationPoint();
    await command('Input.dispatchMouseEvent',{type:'mousePressed',...point,button:'right',clickCount:1});
    await command('Input.dispatchMouseEvent',{type:'mouseReleased',...point,button:'right',clickCount:1});
    await waitFor("!!document.querySelector('[role=menu][aria-label=\"element actions\"]')");
  };
  await openElementMenu();
  await delay(250);
  await writeFile(path.join(artifacts,'studio-object-context-menu.png'),Buffer.from((await command('Page.captureScreenshot',{format:'png'})).data,'base64'));
  await evaluate("[...document.querySelectorAll('[role=menuitem]')].find(e=>e.textContent.trim()==='Information').click()");
  await waitFor("document.querySelector('[role=dialog]')?.textContent.includes('Paris illustration')");
  await click('Done');await waitFor("!document.querySelector('[role=dialog]')");
  await openElementMenu();await evaluate("[...document.querySelectorAll('[role=menuitem]')].find(e=>e.textContent.trim().startsWith('Delete')).click()");
  await waitFor("!document.querySelector('[role=menu]')&&!document.querySelector('.open-book [data-element-id]')");
  await shortcut('z');await waitFor("!!document.querySelector('.open-book [data-element-id]')");
  assert.equal(collectionFixture.photos.length,originalLibrarySize,'Page deletions preserve the original library');
  const originalPlacedPhotos=collectionFixture.design.pages[0].photos.length;
  const openPhotoMenu=async()=>{
    await evaluate("document.querySelector('[aria-label=\"Select page 1 photo space 1\"]').focus()");
    await command('Input.dispatchKeyEvent',{type:'keyDown',key:'F10',code:'F10',windowsVirtualKeyCode:121,modifiers:8});
    await command('Input.dispatchKeyEvent',{type:'keyUp',key:'F10',code:'F10',windowsVirtualKeyCode:121,modifiers:0});
    await waitFor("!!document.querySelector('[role=menu][aria-label=\"photo actions\"]')");
  };
  await openPhotoMenu();await evaluate("[...document.querySelectorAll('[role=menuitem]')].find(e=>e.textContent.trim()==='Information').click()");
  await waitFor("document.querySelector('[role=dialog]')?.textContent.includes('Original dimensions')");await click('Done');await waitFor("!document.querySelector('[role=dialog]')");
  await openPhotoMenu();await evaluate("[...document.querySelectorAll('[role=menuitem]')].find(e=>e.textContent.trim().startsWith('Remove photo from page')).click()");
  await waitFor("!document.querySelector('[role=menu]')&&!document.querySelector('.open-book > .book-page:first-child [data-photo-frame=\"0\"] img')");
  assert.equal(collectionFixture.photos.length,originalLibrarySize,'Photo removal leaves library originals intact');
  await shortcut('z');await waitFor("!!document.querySelector('.open-book > .book-page:first-child [data-photo-frame=\"0\"] img')");
  await waitFor("document.body.textContent.includes('All changes saved')");assert.equal(collectionFixture.design.pages[0].photos.length,originalPlacedPhotos);

  await writeFile(path.join(artifacts,'studio-elements-layout.png'),Buffer.from((await command('Page.captureScreenshot',{format:'png'})).data,'base64'));
  await go(`/projects/${configuredId}/edit`);
  await click('Next →');
  await waitFor("document.querySelector('[data-text-id]')?.textContent==='Our Paris story' && !!document.querySelector('[data-element-id] img')");
  await click('Preview book');
  await waitFor("!!document.querySelector('.is-preview') && !document.querySelector('[aria-label=Element]')");
  assert(await evaluate("!!document.querySelector('[data-element-id] img')"),'Preview retains decorative artwork');
  const savedPreview=JSON.stringify(collectionFixture.design);await evaluate("document.querySelector('.book-stage').focus()");await shortcut('z');
  assert.equal(JSON.stringify(collectionFixture.design),savedPreview,'Preview ignores editing shortcuts');
  assert(await evaluate("!document.querySelector('[role=toolbar][aria-label=\"Text formatting\"]')"),'Preview hides formatting controls');

  console.log('PASS multiple photo layouts, page locks, editable text, PNG elements and saved preview');
  }
  if(process.argv.includes("--gestures")){
    await command('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
    const project={id:randomUUID(),owner:accountId,title:'Gesture workshop',occasion:'TRAVEL',revision:1,archivedAt:null,configuration:fixtureConfiguration};
    albums.set(project.id,project);collectionFixture.project=project;
    collectionFixture.photos=Array.from({length:24},(_,i)=>({id:randomUUID(),requestId:randomUUID(),filename:'memory.jpg',status:'READY',selected:true,contributor:'You',isGuest:false,width:2000,height:2500,previewUrl:origin+'/images/'+(i%2?'coast.webp':'family.webp'),errorCode:null}));
    collectionFixture.design={version:1,template:'travel',cover:{title:project.title,photo:{assetId:collectionFixture.photos[0].id,x:50,y:50}},pages:Array.from({length:20},(_,i)=>({id:randomUUID(),layout:'duo',caption:'',photos:[0,1].map(n=>({assetId:collectionFixture.photos[(i+n)%24].id,x:50,y:50}))}))};
    await go(`/projects/${project.id}/edit`);
    await evaluate("[...document.querySelectorAll('button')].find(e=>e.textContent.trim().startsWith('Next')).click()");
    const {verifyGestures}=await import('./gesture-browser-checks.mjs');
    await verifyGestures({command,evaluate,waitFor,click,fixture:collectionFixture,artifacts});
    assert.equal(errors.length,0,errors.join('\n'));
  } else if(process.argv.includes("--network")){
    await command('Network.enable');await command('Network.setCacheDisabled',{cacheDisabled:true});
    await command('Page.addScriptToEvaluateOnNewDocument',{source:`(() => {
      const interval=window.setTimeout.bind(window),clear=window.clearTimeout.bind(window);
      window.__previewTimers=new Map();
      window.setTimeout=(fn,delay,...args)=>{const tracked=[3000,15000].includes(delay);const id=interval(()=>{window.__previewTimers.delete(id);fn(...args)},delay);if(tracked)window.__previewTimers.set(id,{fn:()=>{clear(id);window.__previewTimers.delete(id);fn(...args)},delay});return id;};
      window.clearTimeout=id=>{window.__previewTimers.delete(id);clear(id);};
      window.__runPreviewRefresh=()=>[...window.__previewTimers.values()][0]?.fn();
    })();`});
    await command('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
    const project={id:randomUUID(),owner:accountId,title:'Network workshop',occasion:'TRAVEL',revision:1,archivedAt:null,createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),configuration:fixtureConfiguration,pageCount:100,minimumPhotos:24,recommendedPhotos:26};
    albums.set(project.id,project);collectionFixture.project=project;collectionFixture.rotatePreviewUrls=true;
    collectionFixture.indexedMedia=true;
    collectionFixture.photos=Array.from({length:200},(_,i)=>({id:randomUUID(),requestId:randomUUID(),filename:'memory.jpg',status:'READY',selected:true,contributor:'You',isGuest:false,width:2000,height:2500,previewUrl:origin+'/images/'+(i%2?'coast.webp':'family.webp'),errorCode:null}));
    const pendingPhoto={...collectionFixture.photos[0],id:randomUUID(),requestId:randomUUID(),status:'PROCESSING'};collectionFixture.photos.push(pendingPhoto);
    collectionFixture.design={version:1,template:'travel',cover:{title:project.title,photo:{assetId:collectionFixture.photos[0].id,x:50,y:50}},pages:Array.from({length:100},(_,i)=>({id:randomUUID(),layout:'duo',caption:'',photos:[0,1].map(n=>({assetId:collectionFixture.photos[i*2+n].id,x:50,y:50}))}))};
    await go(`/projects/${project.id}/edit`);
    const imagesLoaded="[...document.querySelectorAll('.page-strip img,.book-object img')].every(img=>img.complete&&img.naturalWidth>0)";
    await waitFor("!!document.querySelector('.page-strip img')");await waitFor(imagesLoaded);await delay(1000);
    const thumbnailCount=await evaluate("document.querySelectorAll('.page-strip [data-page-artwork]').length");
    assert(thumbnailCount<60,'Offscreen pages do not eagerly mount the whole 100-page album');
    assert(previewImageRequests.length<110,'Initial load is limited to the visible strip, book and first library page');
    await waitFor("[...window.__previewTimers.values()].some(t=>t.delay===3000)");
    pendingPhoto.status='READY';
    await evaluate('window.__runPreviewRefresh()');
    await waitFor("[...window.__previewTimers.values()].some(t=>t.delay===15000)");
    await delay(400);const beforeRefresh=previewImageRequests.length;
    const beforeMetadata = calls.filter(call=>call.includes('/design/photos')).length;
    const beforeDesign = calls.filter(call=>call.includes('/design?media=')).length;
    for(let i=0;i<3;i++){await evaluate('window.__runPreviewRefresh()');await delay(300);}
    assert.equal(previewImageRequests.length,beforeRefresh,'Three status checks do not redownload loaded thumbnails or photos');
    assert.equal(calls.filter(call=>call.includes('/design/photos')).length,beforeMetadata,'Unchanged status does not request design photo metadata');
    assert.equal(calls.filter(call=>call.includes('/design?media=')).length,beforeDesign,'After the initial load, status checks never request the full design');
    assert(calls.some(call=>call.includes('/design/media?size=thumbnail')),'Small media are signed in batches');
    assert(calls.some(call=>call.includes('/design/media?size=preview')),'The cover has a separate canvas preview');
    const metadataRefreshes=3;
    await evaluate("document.querySelector('.page-strip').scrollLeft=100000");await delay(400);await waitFor(imagesLoaded);await delay(300);
    const afterScroll=previewImageRequests.length;assert(afterScroll>beforeRefresh,'Scrolling loads newly visible thumbnails');
    await evaluate("document.querySelector('.page-strip').scrollLeft=0");await delay(400);await waitFor(imagesLoaded);await delay(300);
    assert.equal(previewImageRequests.length,afterScroll,'Scrolling back reuses previously loaded thumbnail images');
    await click('Preview book');await delay(400);await waitFor(imagesLoaded);await delay(400);const afterPreview=previewImageRequests.length;
    assert(afterPreview-afterScroll<=20,'Preview only loads extra thumbnails exposed by its wider rail');
    await click('Back to editing');await delay(400);
    assert.equal(previewImageRequests.length,afterPreview,'Returning from preview keeps loaded library images');
    await evaluate("document.querySelector('[aria-label=\"Pages 13 and 14\"]').click()");await waitFor(imagesLoaded);await delay(800);
    const pageTurnRequests=previewImageRequests.length-afterPreview;assert(pageTurnRequests<=8,'A page turn loads only its spread and animation, not the whole strip');
    const afterTurn=previewImageRequests.length;
    await evaluate("document.querySelector('[aria-label=\"Select page 13 photo space 1\"]').click()");await delay(400);
    assert.equal(previewImageRequests.length,afterTurn,'Selecting an image does not redownload it');
    const metrics={albumPages:100,libraryPhotos:201,mountedThumbnailPages:thumbnailCount,initialImageRequests:beforeRefresh,metadataRefreshes,redownloadsAfterRefresh:0,pageTurnRequests};
    await writeFile(path.join(artifacts,'studio-preview-network.json'),JSON.stringify(metrics,null,2));
    await command("Page.navigate", { url: origin + `/projects/${project.id}/edit?preview=1` });
    await waitFor("location.pathname.endsWith('/preview') && !!document.querySelector('[data-saved-book-preview]')");
    assert(await evaluate("!document.querySelector('.book-library')"),'Direct preview does not mount the unused editing library');
    await click('Back to editing');await waitFor("!!document.querySelector('.book-library:not([hidden])')");
    await click('Preview book');await waitFor("!!document.querySelector('.book-library[hidden][inert]')");

    await click('Back to editing');
    await evaluate("document.querySelector('[aria-label=\"Pages 1 and 2\"]').click()");await delay(400);
    for(const width of [1440,390,320]){
      await command('Emulation.setDeviceMetricsOverride',{width,height:1000,deviceScaleFactor:1,mobile:width<800});await delay(350);
      await click('Page layout');await waitFor("!!document.querySelector('[aria-label=\"Choose quick page layout\"] img')");await delay(250);
      assert(await evaluate(`innerWidth<=${width+1}&&document.documentElement.scrollWidth<=innerWidth+1`),'Layout gallery fits actual viewport '+width);
      await writeFile(path.join(artifacts,'studio-layout-gallery-'+width+'.png'),Buffer.from((await command('Page.captureScreenshot',{format:'png'})).data,'base64'));
      await evaluate("document.querySelector('[role=dialog]').focus()");
      await command('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
      await command('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
      await waitFor("!document.querySelector('[role=dialog]')");
    }
    await click("Single page");
    await waitFor("document.querySelectorAll('.book-stage [data-page-canvas]').length === 1");
    const first = await evaluate("document.querySelector('.page-navigation [role=status]').textContent");
    await click("Next →");
    await waitFor(`document.querySelector('.page-navigation [role=status]').textContent !== ${JSON.stringify(first)}`);
    await click("Focus");
    await waitFor("getComputedStyle(document.querySelector('.book-library')).display === 'none'");
    await click("Exit focus");
    await command('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
    collectionFixture.failSaves = true;
    await waitFor("innerWidth === 1440 && !!document.querySelector('[aria-label=\"Full-page photo\"]')");
    await evaluate("document.querySelector('[aria-label=\"Full-page photo\"]').click()");
    await waitFor("Object.keys(localStorage).some(key => key.startsWith('albumo:design-draft:v1:'))");
    await waitFor("document.body.innerText.includes('Your changes are saved on this device.')");
    await evaluate("window.addEventListener('beforeunload', event => event.stopImmediatePropagation(), { capture: true, once: true })");
    collectionFixture.failSaves = false;
    project.revision++;
    await go(`/projects/${project.id}/edit`);
    await waitFor("document.body.innerText.includes('newer saved version')");
    await click("Restore my edits");
    await waitFor("!Object.keys(localStorage).some(key => key.startsWith('albumo:design-draft:v1:'))");
    assert(collectionFixture.design.pages.some(page=>page.appearance?.margin === 0),'Recovered edits are saved against the latest acknowledged revision');
    const fontCatalog=JSON.parse(readFileSync(path.join(root,'../packages/studio-design/fonts/manifest.json'),'utf8'));
    const fontResults=await evaluate(`Promise.all(${JSON.stringify(fontCatalog.map(font=>font.label))}.map(async name=>{const faces=await document.fonts.load('italic 700 18px "Albumo '+name+'"','Happy memories');return {name,loaded:faces.length>0&&faces.every(face=>face.status==='loaded')};}))`);
    assert(fontResults.every(font=>font.loaded),'Every added font family loads real self-hosted font data');
    await writeFile(path.join(artifacts,'studio-font-loading.json'),JSON.stringify(fontResults,null,2));
    assert.equal(errors.length,0,errors.join('\n'));console.log('PASS private preview network reuse: '+JSON.stringify(metrics));
  } else   if(process.env.STUDIO_LAYOUTS_ONLY || process.argv.includes("--layouts") || process.argv.includes("--text") || process.argv.includes("--review") || process.argv.includes("--covers") || process.argv.includes("--planning")){
    await command('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
    const project={id:randomUUID(),owner:accountId,title:'Layout workshop',occasion:'TRAVEL',revision:1,archivedAt:null,createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),configuration:fixtureConfiguration,pageCount:20,minimumPhotos:24,recommendedPhotos:26};
    albums.set(project.id,project);collectionFixture.project=project;
    collectionFixture.photos=Array.from({length:24},(_,i)=>({id:randomUUID(),requestId:randomUUID(),filename:'memory.jpg',status:'READY',selected:true,contributor:'You',isGuest:false,width:2000,height:2500,previewUrl:origin+'/images/'+(i%2?'coast.webp':'family.webp'),errorCode:null}));
    collectionFixture.design={version:1,template:'travel',cover:{title:project.title,photo:{assetId:collectionFixture.photos[0].id,x:50,y:50}},pages:Array.from({length:20},(_,i)=>({id:randomUUID(),layout:'duo',caption:'',photos:[0,1].map(n=>({assetId:collectionFixture.photos[(i+n)%24].id,x:50,y:50}))}))};
    if (process.argv.includes("--planning")) {
      await command("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
      collectionFixture.design.pages[1].locked = true;
      for (const [index, photo] of collectionFixture.photos.entries()) photo.previewUrl += `?organizer=${index}`;
      const ids = collectionFixture.design.pages.map((page) => page.id);
      const route = `/projects/${project.id}/edit`;
      const tiles = '[role="dialog"] [data-page-tile]';
      const getCenter = (selector) => evaluate(`(() => {
        const box = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
        return { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 };
      })()`);
      const ariaClick = (label) => evaluate(`document.querySelector('[role="dialog"] button[aria-label="' + ${JSON.stringify(label)} + '"]').click()`);
      const buttonAt = (index) => `${tiles}[data-page-index="${index}"] button`;
      const handleAt = (index) => `${tiles}[data-page-index="${index}"] [data-page-drag-handle]`;
      await go(route);
      await waitFor("!!document.querySelector('.book-stage')");
      await evaluate("document.querySelectorAll('.page-strip button')[1].click()");
      const photoTarget = '.book-stage [aria-label="Select page 1 photo space 1"]';
      await waitFor(`!!document.querySelector(${JSON.stringify(photoTarget)})`);
      await evaluate(`document.querySelector(${JSON.stringify(photoTarget)}).click()`);
      const viewport = (width, height) => command("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
      for (const [width, height] of [[1280, 720], [1024, 768], [820, 1080]]) {
        await viewport(width, height);
        await waitFor(`innerWidth === ${width} && !!document.querySelector('[role=toolbar][aria-label="Photo editing"]')`);
        const layout = await evaluate(`(() => {
          const header = document.querySelector('[data-designer-header]');
          const toolbar = document.querySelector('[role=toolbar][aria-label="Photo editing"]');
          const pageActions = toolbar.querySelector('[data-editor-page-actions]');
          const copy = toolbar.querySelector('button[aria-label="Duplicate selected object"]');
          return {
            historyInHeader: header.querySelectorAll('[data-editor-history] button').length,
            oldRow: !!document.querySelector('.canvas-toolbar'),
            grouped: pageActions.parentElement.contains(copy),
            toolbarHeight: toolbar.getBoundingClientRect().height,
            canvasHeight: document.querySelector('.book-stage').getBoundingClientRect().height,
            actionsWidth: pageActions.getBoundingClientRect().width,
            actionsFit: copy.getBoundingClientRect().right <= innerWidth && document.documentElement.scrollWidth <= innerWidth + 1,
          };
        })()`);
        assert.equal(layout.historyInHeader, 2, `History is in the top bar at ${width}px`);
        assert.equal(layout.oldRow, false, `The separate toolbar row is gone at ${width}px`);
        assert(layout.grouped && layout.actionsFit && layout.toolbarHeight <= 54 && layout.canvasHeight >= 400, `Viewport ${width}x${height} ${JSON.stringify(layout)}`);
        if (width <= 1024) assert(layout.actionsWidth < 100, "Tablet shows compact page-action badges");
        if (width !== 1024) {
          await writeFile(path.join(artifacts, `studio-compact-editor-${width}.png`), Buffer.from((await command("Page.captureScreenshot", {format:"png"})).data, "base64"));
        }
      }
      await viewport(1440, 1000);
      await click("Suggest arrangements");
      await waitFor(`document.querySelectorAll(${JSON.stringify(tiles)}).length === 20`);
      assert(await evaluate("document.querySelector('[role=dialog]').getBoundingClientRect().width > 1000"), "Desktop uses the wide modal");
      assert(await evaluate("!document.querySelector('[role=dialog]').textContent.includes('Next pages')"), "All pages share one grid");
      await click("Spacious");
      await waitFor("document.querySelector('[role=dialog]')?.textContent.includes('19 photos across 19 unlocked pages')");
      const orderedPhotos = () => evaluate(`[...document.querySelectorAll(${JSON.stringify(tiles)})].filter(node => node.dataset.pageIndex !== "1").flatMap(node => [...node.querySelectorAll('img')].map(img => img.getAttribute('src')))`);
      await waitFor(`document.querySelector(${JSON.stringify(tiles + ' img')})?.naturalWidth > 0`);
      const oldOrder = await orderedPhotos();
      await writeFile(path.join(artifacts, "studio-arrangement-grid.png"), Buffer.from((await command("Page.captureScreenshot", {format:"png"})).data, "base64"));
      await click("Shuffle");
      await waitFor(`JSON.stringify([...document.querySelectorAll(${JSON.stringify(tiles)})].filter(node => node.dataset.pageIndex !== "1").flatMap(node => [...node.querySelectorAll('img')].map(img => img.getAttribute('src')))) !== ${JSON.stringify(JSON.stringify(oldOrder))}`);
      assert.equal(collectionFixture.design.pages[0].layout, "duo", "Shuffling is read-only until applied");
      assert.deepEqual((await orderedPhotos()).sort(), oldOrder.sort(), "Shuffle keeps the arranged photos");
      await click("Apply arrangement");
      await waitFor("!document.querySelector('[role=dialog]') && document.body.textContent.includes('All changes saved')");
      assert.equal(collectionFixture.design.pages[0].photos.length, 1);
      assert.equal(collectionFixture.design.pages[1].layout, "duo");
      await click("Undo");
      await waitFor("document.body.textContent.includes('All changes saved')");
      assert.equal(collectionFixture.design.pages[0].layout, "duo");
      await click("Redo");
      await waitFor("document.body.textContent.includes('All changes saved')");
      assert.equal(collectionFixture.design.pages[0].photos.length, 1);
      await click("Organize pages");
      await waitFor(`document.querySelectorAll(${JSON.stringify(tiles)}).length === 20`);
      assert(await evaluate(`document.querySelector(${JSON.stringify(buttonAt(1))}).getAttribute("aria-label").includes("Locked")`));
      const from = await getCenter(buttonAt(0));
      const locked = await getCenter(buttonAt(1));
      const valid = await getCenter(buttonAt(2));
      const mouse = (type, point, buttons) => command('Input.dispatchMouseEvent', {type, ...point, buttons, ...(type === 'mouseMoved' ? {} : {button:'left', clickCount:1})});
      await mouse('mouseMoved', from, 0);
      await mouse('mousePressed', from, 1);
      await mouse('mouseMoved', locked, 1);
      await until(() => evaluate("!!document.querySelector('[data-dragging]')"), "Mouse activates a page drag", 35);
      assert.equal(await evaluate("!!document.querySelector('[data-drop-target]')"), false, "Locked page does not accept a drop");
      await mouse('mouseMoved', valid, 1);
      await until(() => evaluate("document.querySelector('[data-drop-target]')?.dataset.pageIndex === '2'"), "Valid target highlighted", 35);
      await mouse('mouseReleased', valid, 0);
      await waitFor("document.querySelector('[role=dialog]').textContent.includes('Page 1 moved to position 3.')");
      await evaluate("document.querySelector('[role=dialog] button[aria-label=\"Move earlier\"]').focus()");
      for (const type of ["keyDown", "keyUp"]) await command("Input.dispatchKeyEvent", { type, key:" ", code:"Space", windowsVirtualKeyCode:32, ...(type === "keyDown" ? {text:" "} : {}) });
      await waitFor("document.querySelector('[role=dialog]').textContent.includes('Page 3 moved to position 1.')");
      await ariaClick("Move later");
      await waitFor("document.querySelector('[role=dialog]').textContent.includes('Page 1 moved to position 3.')");
      await click("Open page");
      await waitFor("!document.querySelector('[role=dialog]') && document.querySelector('.book-stage [data-page-index=\"2\"]') && document.body.textContent.includes('All changes saved')");
      assert.equal(collectionFixture.design.pages[2].id, ids[0]);
      assert.equal(collectionFixture.design.pages[1].id, ids[1]);
      assert.equal(collectionFixture.design.pages.length, ids.length);
      await click("Organize pages");
      await waitFor("!!document.querySelector('[role=dialog] button[aria-label=\"Copy page\"]')");
      assert(await evaluate("!document.querySelector('[role=dialog]').textContent.includes('Copy page into')"));
      await ariaClick("Copy page");
      await waitFor("document.querySelector('[role=dialog]')?.textContent.includes('Copy page into')");
      await evaluate(`[...document.querySelectorAll('[role=dialog] [data-label]')].find(label => label.textContent.trim() === "Copy page into").parentElement.querySelector("button").click()`);
      await waitFor(`[...document.querySelectorAll('[role=option]')].some(option => option.textContent.trim() === "Page 4")`);
      await evaluate(`[...document.querySelectorAll('[role=option]')].find(option => option.textContent.trim() === "Page 4").click()`);
      await click("Replace with copy");
      await click("Open page");
      await waitFor("!document.querySelector('[role=dialog]') && document.body.textContent.includes('All changes saved')");
      assert.deepEqual(collectionFixture.design.pages[3].photos, collectionFixture.design.pages[2].photos);
      assert.equal(collectionFixture.design.pages[3].id, ids[3], "Copy preserves the destination slot identity");
      assert.equal(collectionFixture.design.pages.length, ids.length);
      await command('Emulation.setDeviceMetricsOverride',{width:390,height:545,deviceScaleFactor:1,mobile:true});
      await command("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
      await click("Organize pages");
      await waitFor(`!!document.querySelector(${JSON.stringify(handleAt(3))})`);
      assert(await evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), "Organizer fits mobile");
      assert(await evaluate(`(() => {
        const viewport = document.querySelector(${JSON.stringify(tiles)}).closest('ul').parentElement;
        return viewport.clientHeight < viewport.scrollHeight;
      })()`), "Long grid scrolls inside the modal");
      await writeFile(path.join(artifacts, "studio-organizer-grid-mobile.png"), Buffer.from((await command("Page.captureScreenshot", {format:"png"})).data, "base64"));
      await waitFor("!document.querySelector('[data-entering] [role=dialog]')");
      const touchStart = await getCenter(handleAt(3));
      const touchTarget = await getCenter(buttonAt(4));
      const touch = (type, point) => command("Input.dispatchTouchEvent", {type, touchPoints: point ? [{...point, id:1}] : []});
      await evaluate(`(() => {
        window.organizerTouch = [];
        for (const type of ["pointerdown", "pointermove", "pointercancel", "pointerup", "gotpointercapture", "lostpointercapture"]) {
          window.addEventListener(type, event => window.organizerTouch.push({
            type, pointer: event.pointerType,
            page: event.target.closest("[data-page-tile]")?.dataset.pageIndex,
            grip: !!event.target.closest("[data-page-drag-handle]"),
            x: event.clientX, y: event.clientY
          }), true);
        }
      })()`);
      await touch("touchStart", touchStart);
      await touch("touchMove", {x:touchStart.x - 12,y:touchStart.y + 2});
      await touch("touchMove", touchTarget);
      try {
        await until(() => evaluate("document.querySelector('[data-drop-target]')?.dataset.pageIndex === '4'"), "Touch target highlighted", 24);
      } catch (error) {
        console.log("Touch trace", await evaluate("window.organizerTouch"));
        throw error;
      }
      await touch("touchEnd");
      await until(() => evaluate("document.querySelector('[role=dialog]').textContent.includes('Page 4 moved to position 5.')"), "Touch move committed", 24);
      await click("Open page");
      await waitFor("!document.querySelector('[role=dialog]') && document.body.textContent.includes('All changes saved')");
      assert.equal(collectionFixture.design.pages[4].id, ids[3]);
      assert.equal(errors.length, 0, errors.join("\n"));
      console.log("PASS responsive toolbar and edit history, compact continuous grid, shuffle preview, mouse and touch reordering, locked slots, keyboard controls and page copy");
    } else if (process.argv.includes("--covers")) {
      project.configuration = { ...fixtureConfiguration, productName: "Bali Photo Book" };
      collectionFixture.design = null;
      const coverTheme = (id, title, background, ink) => ({ id, title, category: "World", background, ink, icon: id, font: "display" });
      collectionFixture.coverThemes = [
        coverTheme("bali", "Bali", "#f4a8aa", "#bd1e37"),
        coverTheme("paris", "Paris", "#eccbd6", "#793549"),
      ];
      const route = `/projects/${project.id}/edit`;
      const side = name => `[data-cover-spread] [data-cover-side="${name}"]`;
      await go(route);
      await waitFor(`document.querySelector(${JSON.stringify(side("front"))})?.textContent.includes("Bali")`);
      assert(await evaluate(`[...document.querySelectorAll("[data-cover-spread] [data-cover-side]")].map(el => el.dataset.coverSide).join(",") === "back,spine,front"`));
      assert(await evaluate(`document.querySelector(${JSON.stringify(side("front"))}).style.backgroundColor === "rgb(244, 168, 170)"`));
      await waitFor(`document.querySelector(${JSON.stringify(side("front") + " img")})?.naturalWidth > 0`);
      await waitFor("document.body.textContent.includes('All changes saved')");
      assert.equal(collectionFixture.design.cover.wrap.spine, "Bali");
      assert.equal(collectionFixture.design.cover.photo, null);
      assert.equal(collectionFixture.design.pages.length, 20);
      const pages = collectionFixture.design.pages.map(page => page.id);
      await click("Change cover theme");
      await click("Paris");
      await waitFor(`document.querySelector(${JSON.stringify(side("spine"))})?.textContent === "Paris"`);
      assert.equal(await evaluate("document.querySelectorAll('[data-cover-spread] [data-safe-guide]').length"), 2);
      const coverField = async (label, value, context = false) => {
        const button = JSON.stringify(`button[aria-label="Edit ${label.toLowerCase()}"]`);
        if (context) {
          await evaluate(`document.querySelector(${button}).dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, clientX: 900, clientY: 350 }))`);
          await waitFor("!!document.querySelector('[role=menuitem]')");
          await evaluate("document.querySelector('[role=menuitem]').click()");
        } else await evaluate(`document.querySelector(${button}).dispatchEvent(new MouseEvent("dblclick", { bubbles: true }))`);
        const input = JSON.stringify(`[data-cover-spread] [data-inline-field="${label}"] input`);
        await waitFor(`!!document.querySelector(${input})`);
        await evaluate(`(() => {
          const el = document.querySelector(${input});
          el.focus();
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, ${JSON.stringify(value)});
          el.dispatchEvent(new Event("input", { bubbles: true }));
        })()`);
        for (const type of ["keyDown","keyUp"]) await command("Input.dispatchKeyEvent",{type,key:"Enter",code:"Enter",windowsVirtualKeyCode:13});
        await waitFor(`!document.querySelector(${input})`);
      };
      await coverField("Cover title", "Paris in spring");
      await coverField("Subtitle or year", "2027", true);
      await coverField("Spine text", "Spring 2027");
      await evaluate(`document.querySelector('button[aria-label="Done formatting cover text"]').click()`);
      await evaluate(`(() => {
        const label = [...document.querySelectorAll('[data-label]')].find(label => label.textContent.trim() === "Back cover layout");
        label.parentElement.querySelector("button").click();
      })()`);
      await waitFor("!!document.querySelector('[role=option][data-key=pair]')");
      await evaluate("document.querySelector('[role=option][data-key=pair]').click()");
      await click("Choose photos");
      const library = '.library-photos button[aria-label^="Place"]';
      await waitFor(`document.querySelector(${JSON.stringify(library)})?.offsetWidth > 0`);
      await evaluate(`document.querySelectorAll(${JSON.stringify(library)})[0].click()`);
      await evaluate(`document.querySelector('button[aria-label="Back cover photo 2"]').click()`);
      await evaluate(`document.querySelectorAll(${JSON.stringify(library)})[1].click()`);
      await waitFor("document.querySelectorAll('[data-cover-spread] [data-photo-frame] img').length === 2");
      await click("Crop back photo");
      await waitFor("!!document.querySelector('[data-cover-spread] [aria-label=\"Drag photo inside frame\"]')");
      await click("Crop settings");
      const inputValue = async (selector, value) => {
        await waitFor(`!!document.querySelector(${JSON.stringify(selector)})`);
        await evaluate(`(() => {
          const el = document.querySelector(${JSON.stringify(selector)});
          el.focus();
          el.select();
        })()`);
        await command("Input.insertText", { text: value });
      };
      const keypress = async (key, code) => {
        for (const type of ["keyDown","keyUp"])
          await command("Input.dispatchKeyEvent", { type, key, code: key, windowsVirtualKeyCode: code });
      };
      await inputValue('[aria-label="Crop settings"] input[type=number]', "145");
      await evaluate("document.activeElement.blur()");
      await waitFor("document.querySelector('[data-cover-spread] [data-photo-frame=\"1\"] img').style.transform === 'scale(1.45)'");
      await evaluate("document.querySelector('[aria-label=\"Crop settings\"] input[type=number]').focus()");
      await keypress("Escape", 27);
      await waitFor("!document.querySelector('[role=dialog]')");
      await click("Finish crop");
      const selectText = async (label, toolbar) => {
        await evaluate(`document.querySelector('button[aria-label="Edit ' + ${JSON.stringify(label)} + '"]').click()`);
        await waitFor(`!!document.querySelector('[role=toolbar][aria-label="' + ${JSON.stringify(toolbar)} + '"]')`);
      };
      await selectText("cover title", "Cover title formatting");
      assert(await evaluate("!!document.querySelector('.editor-inspector.panel-photos')"), "Cover text formatting keeps the user's sidebar tab");
      const formatting = '[role=toolbar][aria-label="Cover title formatting"]';
      await evaluate(`document.querySelector(${JSON.stringify(formatting + ' button[aria-haspopup=listbox]')}).click()`);
      await waitFor("!!document.querySelector('[role=option][data-key=lora]')");
      await evaluate("document.querySelector('[role=option][data-key=lora]').click()");
      await evaluate(`document.querySelector(${JSON.stringify(formatting + ' button[aria-label="Text colour"]')}).click()`);
      await inputValue('[role=dialog][aria-label="Text colour"] input:not([type=range])', "#294873");
      await keypress("Enter", 13);
      await waitFor("getComputedStyle(document.querySelector('[data-cover-spread] [data-cover-type=title]')).color === 'rgb(41, 72, 115)'");
      await keypress("Escape", 27);
      await waitFor("!document.querySelector('[role=dialog]')");
      for (const label of ["Italic", "Increase font size", "Align left"]) {
        await evaluate(`document.querySelector(${JSON.stringify(formatting + ' button[aria-label="' + label + '"]')}).click()`);
      }
      await selectText("subtitle or year", "Subtitle or year formatting");
      assert(await evaluate("document.querySelector('[data-cover-spread] [data-cover-type=subtitle]').style.color !== 'rgb(41, 72, 115)'"), "Title formatting leaves the subtitle alone");
      await selectText("spine text", "Spine text formatting");
      await evaluate(`document.querySelector('[role=toolbar][aria-label="Spine text formatting"] button[aria-label="Edit selected text"]').click()`);
      await waitFor(`!!document.querySelector('[data-inline-field="Spine text"] input')`);
      await keypress("Escape", 27);
      await evaluate(`document.querySelector('button[aria-label="Done formatting cover text"]').click()`);
      await click("Book");
      await waitFor("!!document.querySelector('.editor-inspector.panel-details')");
      assert(await evaluate(`![...document.querySelectorAll('.panel-details label, .panel-details [data-label]')].some(label => label.getClientRects().length && ['Cover font','Cover title','Spine text'].includes(label.textContent.trim()))`), "Text formatting is absent from the Book panel");
      await click("Elements");
      await waitFor("!!document.querySelector('button[aria-label=\"Add Paris illustration element\"]')");
      await evaluate("document.querySelector('button[aria-label=\"Add Paris illustration element\"]').click()");
      await waitFor("document.body.textContent.includes('All changes saved')");
      assert.equal(collectionFixture.design.cover.wrap.themeId, "paris");
      assert.equal(collectionFixture.design.cover.wrap.spine, "Spring 2027");
      assert.equal(collectionFixture.design.cover.wrap.subtitle, "2027");
      assert.equal(collectionFixture.design.cover.title, "Paris in spring");
      assert.equal(collectionFixture.design.cover.photo.assetId, collectionFixture.photos[0].id);
      assert.equal(collectionFixture.design.cover.wrap.backPhotos[0].assetId, collectionFixture.photos[1].id);
      assert.equal(collectionFixture.design.cover.wrap.backPhotos[0].zoom, 1.45);
      assert.deepEqual(collectionFixture.design.cover.wrap.textStyles.title, {
        font: "lora", color: "#294873", italic: true, fontSize: 105, align: "left",
      });
      assert.equal(collectionFixture.design.cover.wrap.textStyles.subtitle, undefined);
      assert.equal(collectionFixture.design.cover.wrap.textStyles.spine, undefined);
      assert.equal(collectionFixture.design.cover.wrap.frontElementId, "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb");
      assert.deepEqual(collectionFixture.design.pages.map(page => page.id), pages);
      await go(route + "?preview=1");
      await waitFor(`document.querySelector(${JSON.stringify(side("spine"))})?.textContent === "Spring 2027"`);
      assert(await evaluate(`(() => {
        const front = document.querySelector('[data-cover-spread] [data-cover-side=front]');
        const title = front.querySelector('[data-cover-type=title]');
        const subtitle = front.querySelector('[data-cover-type=subtitle]');
        const art = front.querySelector('[data-cover-illustration]');
        return getComputedStyle(title).fontFamily.includes("Albumo Lora") && getComputedStyle(title).fontStyle === "italic" && getComputedStyle(title).textAlign === "left" &&
          title.getBoundingClientRect().bottom <= subtitle.getBoundingClientRect().top + 1 &&
          subtitle.getBoundingClientRect().bottom <= art.getBoundingClientRect().top;
      })()`), "The custom font and title/subtitle/art order persist in preview");
      for (const [button, page] of [["Inside front cover and page 1", 0], ["Page 20 and inside back cover", 19]]) {
        await evaluate(`document.querySelector('button[aria-label="' + ${JSON.stringify(button)} + '"]').click()`);
        await waitFor(`!!document.querySelector('.open-book > [data-blank-endpaper]') && !!document.querySelector('.open-book > [data-page-index="${page}"]')`);
        assert(await evaluate("document.querySelector('.open-book > [data-blank-endpaper]').childElementCount === 0"));
      }
      await command("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
      await evaluate("document.querySelector('button[aria-label=Cover]').click()");
      await waitFor(`document.querySelector(${JSON.stringify(side("front"))})?.getBoundingClientRect().width > 100`);
      assert(await evaluate(`(() => {
        const front = document.querySelector(${JSON.stringify(side("front"))}).getBoundingClientRect();
        const art = document.querySelector(${JSON.stringify(side("front") + " img")}).getBoundingClientRect();
        return art.top > front.top && art.bottom < front.bottom;
      })()`), "Illustration fits inside the front cover");
      assert(await evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), "The cover spread fits mobile");
      await writeFile(path.join(artifacts, "cover-spread-mobile.png"), Buffer.from((await command("Page.captureScreenshot", { format: "png" })).data, "base64"));
      console.log("PASS catalogue cover defaults, theme edits, photo and logo, saved preview and blank endpapers");
    } else if(process.argv.includes("--review")){
      await go(`/projects/${project.id}/edit`);
      const {verifyApproval}=await import('./approval-browser-checks.mjs');
      await verifyApproval({command,evaluate,waitFor,click,fixture:collectionFixture,calls,cartAdds,project,artifacts});
      await go(`/projects/${project.id}/edit?preview=1`);
      await waitFor("!!document.querySelector('.book-workspace.is-preview')");
      const progressTrigger = 'button[aria-label^="Album progress"]';
      const pressKey = async (key, windowsVirtualKeyCode) => {
        for (const type of ['keyDown', 'keyUp']) {
          await command('Input.dispatchKeyEvent', { type, key, code: key, windowsVirtualKeyCode });
        }
      };
      await evaluate(`document.querySelector(${JSON.stringify(progressTrigger)}).focus()`);
      await pressKey('Enter', 13);
      await waitFor("!!document.querySelector('[role=dialog][aria-label=\"Album progress\"]')");
      await pressKey('Escape', 27);
      await waitFor("!document.querySelector('[role=dialog]')");
      assert(await evaluate(`document.activeElement.matches(${JSON.stringify(progressTrigger)})`), 'Closing progress returns focus to its trigger');
      await click('Back to editing');
      await waitFor("!!document.querySelector('.book-workspace:not(.is-preview)')");
    }else if(process.argv.includes("--text")){
      await go(`/projects/${project.id}/edit`);
      const {verifyTextStyles}=await import('./text-styles-browser-checks.mjs');
      await verifyTextStyles({command,evaluate,waitFor,click,fixture:collectionFixture,artifacts});
    }else{
    await verifyLayoutTools(project.id);
    await click('Back to editing');await click('Elements');
    await command('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
    await delay(300);assert(await evaluate('document.documentElement.scrollWidth<=innerWidth+1'),'Element controls fit mobile');
    await writeFile(path.join(artifacts,'studio-elements-mobile.png'),Buffer.from((await command('Page.captureScreenshot',{format:'png'})).data,'base64'));
    await evaluate("document.querySelector('[aria-label=\"Text box\"]').click()");
    await waitFor("!!document.querySelector('[role=toolbar][aria-label=\"Text formatting\"]')");
    for(const width of [390,320]){
      await command('Emulation.setDeviceMetricsOverride',{width,height:844,deviceScaleFactor:1,mobile:true});await delay(300);
      assert(await evaluate('document.documentElement.scrollWidth<=innerWidth+1'),'Text toolbar fits '+width);
      assert(await evaluate("document.querySelector('.book-object').getBoundingClientRect().height>40"),'Text formatting leaves a visible book '+width);
      await writeFile(path.join(artifacts,'studio-text-toolbar-mobile-'+width+'.png'),Buffer.from((await command('Page.captureScreenshot',{format:'png'})).data,'base64'));
    }
    for(const width of [390,320]){
      await command('Emulation.setDeviceMetricsOverride',{width,height:844,deviceScaleFactor:1,mobile:true});
      for(const [name,selector] of [['photo','[aria-label="Select page 1 photo space 1"]'],['element','[aria-label=Element]']]){
        await evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);await delay(250);
        assert(await evaluate('document.documentElement.scrollWidth<=innerWidth+1'),name+' toolbar fits '+width);
        assert(await evaluate("document.querySelector('.book-object').getBoundingClientRect().height>40"),name+' toolbar leaves a visible album '+width);
        assert(await evaluate("!!document.querySelector('.editor-inspector.panel-elements')"),'Mobile selection keeps the selected Elements tab');
        await writeFile(path.join(artifacts,'studio-'+name+'-toolbar-mobile-'+width+'.png'),Buffer.from((await command('Page.captureScreenshot',{format:'png'})).data,'base64'));
      }
      await click('Layouts');await delay(250);
      assert(await evaluate('document.documentElement.scrollWidth<=innerWidth+1'),'Page toolbar fits '+width);
      await click('Elements');
    }
    }
    assert.equal(errors.length,0,errors.join('\n'));
  } else {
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
  await waitFor("!!document.querySelector('input[name=title]')", 'Verified album-name dialog');
  await click('Album details');
  assert(await evaluate("document.body?.textContent.includes('24 photos minimum') && document.body?.textContent.includes('Hardcover')"));
  await click('Back');
  await evaluate(`(()=>{const input=document.querySelector('input[name=title]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'Our summer');input.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  await click('Next');
  await waitFor("location.search.includes('album=') && !!document.querySelector('input[type=file]')", 'Configured project created');
  const configuredId = collectionFixture.project.id;
  await go(`/projects/${configuredId}/photos`);
  const addFiles = (count, prefix) => evaluate(`(async()=>{const blob=await(await fetch('/images/family.webp')).blob(); const transfer=new DataTransfer(); for(let i=0;i<${count};i++)transfer.items.add(new File([blob], ${JSON.stringify(prefix)}+i+'.webp',{type:'image/webp'}));const input=document.querySelector('input[type=file]');input.files=transfer.files;input.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  await waitFor("!document.querySelector('input[type=file]').disabled");
  collectionFixture.failUploads = true;
  await addFiles(23, 'owner-');
  await waitFor("document.querySelectorAll('.studio-upload-queue small').length === 23 && [...document.querySelectorAll('.studio-upload-queue small')].every(el=>el.textContent.includes('did not finish'))", 'Interrupted batch retained');
  const uploadOwner = accountId;
  accountId = 'queue-isolation-account';
  await go(`/projects/${configuredId}/photos`);
  await waitFor("document.body?.textContent.toLowerCase().includes('unavailable')");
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
  await waitFor("document.body?.textContent.includes('Continue')", 'Guest invite page');
  await click('Continue');
  await waitFor("!!document.querySelector('input[type=file]')", 'Guest upload-only session');
  assert.equal(await evaluate('location.hash'), '');
  assert.equal(await evaluate("document.querySelectorAll('.sidebar,.session-pill,.studio-photo-grid').length"), 0);
  assert.equal(calls.filter(url => url === '/api/auth/me').length, authCalls, 'Guest page does not bootstrap cookie auth');
  await waitFor("!document.querySelector('input[type=file]').disabled");
  collectionFixture.failUploads = true;
  await addFiles(1, 'friend-');
  await waitFor("document.querySelector('[role=alert]')?.textContent.includes('upload')");
  collectionFixture.failUploads = false;
  await command('Page.reload');
  await waitFor("document.querySelector('[data-guest-status]')?.textContent.includes('Added to their album')", 'Guest processing status');
  await command('Emulation.setDeviceMetricsOverride', { width: 390, height: 1000, deviceScaleFactor: 1, mobile: true });
  assert(await evaluate('document.documentElement.scrollWidth <= innerWidth+1'));
  await writeFile(path.join(artifacts, 'guest-mobile.png'), Buffer.from((await command('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  await command('Page.navigate', { url: origin + `/projects/${configuredId}/photos?auto=1` });
  await waitFor("document.querySelector('[role=dialog]')?.textContent.includes('24 ready')", 'Guest photo synced in owner flow');
  await click('Next');
  await click('Manual design');
  await waitFor("location.pathname.endsWith('/edit') && !!document.querySelector('[data-cover-spread]')", 'Explicit manual design opens the cover spread');
  await waitFor("document.body?.textContent.includes('All changes saved')", 'Initial auto-layout saved');
  assert.equal(collectionFixture.design.pages.length, 20);
  assert(collectionFixture.design.cover.wrap, 'New albums start with a wrapped cover');
  // The remaining compatibility assertions exercise an album saved before cover wraps existed.
  collectionFixture.design = {
    ...collectionFixture.design,
    cover: { title: fixtureConfiguration.personalText, photo: { assetId: collectionFixture.photos[0].id, x: 50, y: 50 } },
  };
  await go(`/projects/${configuredId}/edit`);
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
  await evaluate("document.querySelector('[aria-label=\"Theme\"]').closest('label').querySelector('button').click()");
  await waitFor("!!document.querySelector('[role=option][data-key=travel]')");
  await evaluate("document.querySelector('[role=option][data-key=travel]').click()");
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
  await click('Preview book');
  await waitFor("!!document.querySelector('.is-preview')");
  assert.equal(collectionFixture.design.cover.appearance.font,'serif','Preview waits for the latest design save');
  assert.equal(await evaluate("document.querySelector('.album-steps [aria-current=step]')?.textContent"), '4Preview');
  await waitFor("!!document.querySelector('.is-preview') && !document.querySelector('.design-controls')");
  await command('Fetch.enable', { patterns: [{ urlPattern: 'http://localhost:3000/cart', requestStage: 'Request' }] });
  assert.equal(await evaluate("document.querySelector('[role=dialog]')"), null, 'Preview opens without obscuring the book');
  await click('Review & continue');
  await waitFor("!!document.querySelector('[role=dialog] .proof-confirm input')");
  assert(await evaluate("!!document.querySelector('[role=dialog] img[alt=Albumo]')"), 'Review uses the real logo');
  assert(await evaluate("(()=>{const d=document.querySelector('[role=dialog]').getBoundingClientRect();return d.top>=0 && d.bottom<=innerHeight+1 && d.left>=0 && d.right<=innerWidth+1})()"), 'Review fits the mobile viewport');
  await writeFile(path.join(artifacts,'studio-review-mobile.png'),Buffer.from((await command('Page.captureScreenshot',{format:'png'})).data,'base64'));
  await command('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await command('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await waitFor("!document.querySelector('[role=dialog]')");
  await click('Review & continue');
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
  await waitFor("document.querySelectorAll('.open-book > .book-page')[1].querySelector('.album-caption')?.textContent==='A day worth keeping'");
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
  await command('Emulation.setDeviceMetricsOverride',{width:1366,height:768,deviceScaleFactor:1,mobile:false});
  await click('Focus view');
  await waitFor("!!document.querySelector('.designer.focus-mode')");
  await evaluate("document.querySelector('[aria-label=\"Zoom in\"]').click()");
  await waitFor("document.querySelector('.book-stage').classList.contains('is-zoomed')");
  await evaluate("document.querySelector('[aria-label=\"Fit book to workspace\"]').click()");
  await waitFor("!document.querySelector('.book-stage').classList.contains('is-zoomed')");
  await evaluate("window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}))");
  await waitFor("!!document.querySelector('.designer:not(.focus-mode)') && !document.querySelector('.studio-header')");
  for (const [width,height] of [[1366,768],[1280,600],[844,390],[390,667]]) {
    await command('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<700});
    await delay(250);
    assert(await evaluate('document.documentElement.scrollHeight<=innerHeight+1 && document.documentElement.scrollWidth<=innerWidth+1'),'Contained workspace '+width+'x'+height);
    const fits = "(()=>{const r=document.querySelector('.book-object').getBoundingClientRect();const stage=document.querySelector('.book-stage').getBoundingClientRect();return r.width>40 && r.height>40 && r.top>=stage.top && r.bottom<=stage.bottom+1})()";
    for (let frame=0; frame<40 && !await evaluate(fits); frame++) await delay(100);
    await writeFile(path.join(artifacts,`workspace-${width}x${height}.png`),Buffer.from((await command('Page.captureScreenshot',{format:'png'})).data,'base64'));
    assert(await evaluate(fits), 'Fit book on short screens '+width+'x'+height+' '+JSON.stringify(await evaluate("(()=>{const rect=s=>document.querySelector(s).getBoundingClientRect().toJSON();return {book:rect('.book-object'),stage:rect('.book-stage')}})()")));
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
  await verifyLayoutTools(configuredId);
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
  await waitFor("!!document.querySelector('.album-management summary')");
  await evaluate("document.querySelector('.album-management summary').click()");
  await click('Duplicate album');
  await waitFor("location.pathname.endsWith('/edit') && !!document.querySelector('.is-preview')");
  assert.notEqual(collectionFixture.project.id, copySource.id); assert.equal(collectionFixture.project.order, null);
  await go(`/projects/${copySource.id}`);
  await waitFor("!!document.querySelector('.album-management summary')");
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
  }
} finally {
  socket?.close();
  for (const child of [chrome, next]) {
    if (!child || child.exitCode !== null) continue;
    if (process.platform === "win32") await new Promise(resolve => {
      const stop = spawn("taskkill", ["/PID", String(child.pid), "/T", "/F"], {windowsHide:true,stdio:"ignore"});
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
