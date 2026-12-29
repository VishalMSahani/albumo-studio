// Disposable app copy and in-memory API only; never uses real galleries/storage.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, readFileSync } from "node:fs";
import { cp, mkdir, symlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";

const source = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const artifacts = path.join(
  source,
  ".artifacts",
  "client-gallery-tests",
  "run-" + Date.now(),
);
const root = path.join(artifacts, "website", "studio_album");
await mkdir(root, { recursive: true });
for (const file of [
  "src",
  "public",
  "vendor",
  "package.json",
  "tsconfig.json",
  "next-env.d.ts",
  "next.config.ts",
  "postcss.config.mjs",
])
  await cp(path.join(source, file), path.join(root, file), { recursive: true });
await symlink(
  path.join(source, "node_modules"),
  path.join(root, "node_modules"),
  process.platform === "win32" ? "junction" : "dir",
);
for (const name of ["business-contracts", "gallery-contracts"]) {
  const destination = path.join(artifacts, "website", "packages", name);
  await mkdir(destination, { recursive: true });
  await cp(
    path.resolve(source, "../packages", name, "index.d.ts"),
    path.join(destination, "index.d.ts"),
  );
}
const shareId = "11111111-1111-4111-8111-111111111111",
  token = "a".repeat(64);
const ids = [
  "22222222-2222-4222-8222-222222222222",
  "33333333-3333-4333-8333-333333333333",
];
let origin,
  apiOrigin,
  revoked = false,
  passwordRequired = false,
  loseSave = true,
  loseSubmit = true,
  previewEpoch = 0,
  failPreview = false;
const galleryPassword = "family-album-2026";
let selection = {
  shareId,
  version: 1,
  status: "DRAFT",
  photoIds: [],
  submittedAt: null,
};
const calls = [],
  requests = [],
  receipts = new Map();
const snapshot = () => ({
  gallery: {
    id: "44444444-4444-4444-8444-444444444444",
    title: "Fixture client gallery",
    studioName: "Fixture photographer",
    version: 8,
    photoCount: 2,
  },
  photos: ids.map((id, index) => ({
    id,
    filename: `Fixture photo ${index + 1}.jpg`,
    status: "READY",
    width: 800,
    height: 600,
    previewUrl: apiOrigin + "/preview/" + index + "?revision=" + previewEpoch,
    errorCode: null,
    createdAt: "2026-11-03T00:00:00Z",
  })),
  selection: structuredClone(selection),
});
const fixture = createServer(async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader("Access-Control-Allow-Headers", "content-type,authorization,x-gallery-password");
  res.setHeader("Access-Control-Allow-Methods", "GET,PATCH,POST,OPTIONS");
  if (req.method === "OPTIONS") return res.writeHead(204).end();
  requests.push({ method: req.method, path: req.url });
  if (req.url.startsWith("/preview/")) {
    if (failPreview) return res.writeHead(403).end();
    res.setHeader("Content-Type", "image/svg+xml");
    return res.end(
      `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect width="800" height="600" fill="#ede8e2"/><path d="M0 500L240 170L470 440L650 230L800 500V600H0Z" fill="#8c9189"/><circle cx="610" cy="120" r="42" fill="#d5bf99"/><text x="28" y="565" font-family="Arial" font-size="24" fill="#fff">Fixture preview ${req.url.startsWith("/preview/0") ? "01" : "02"}</text></svg>`,
    );
  }
  const send = (data, status = 200, code = "FIXTURE_ERROR") => {
    res.setHeader("Content-Type", "application/json");
    res.statusCode = status;
    res.end(
      JSON.stringify(
        status < 400
          ? { success: true, data }
          : { success: false, error: data, code },
      ),
    );
  };
  try {
    assert.equal(
      req.headers.cookie,
      undefined,
      "Client transport must omit cookies",
    );
    assert.equal(req.headers["x-csrf-token"], undefined);
    if (req.headers.authorization !== "GalleryLink " + token)
      return send("This link is unavailable.", 403, "GALLERY_LINK_UNAVAILABLE");
    assert(req.url.startsWith("/api/v1/client/galleries/" + shareId));
    if (revoked)
      return send("This link is unavailable.", 403, "GALLERY_LINK_UNAVAILABLE");
    if (passwordRequired && !req.headers["x-gallery-password"])
      return send("Enter the gallery password.", 401, "GALLERY_PASSWORD_REQUIRED");
    if (passwordRequired && req.headers["x-gallery-password"] !== galleryPassword)
      return send("That password did not match.", 403, "GALLERY_PASSWORD_INVALID");
    if (req.method === "GET") return send(snapshot());
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const body = JSON.parse(raw);
    calls.push({ path: req.url, method: req.method, body });
    if (receipts.has(body.requestId)) return send(receipts.get(body.requestId));
    if (body.baseVersion !== selection.version || body.galleryVersion !== 8)
      return send("Selection changed.", 409, "VERSION_CONFLICT");
    if (selection.status === "SUBMITTED")
      return send("Selection already submitted.", 409, "SELECTION_SUBMITTED");
    if (req.method === "PATCH") {
      assert(body.photoIds.every((id) => ids.includes(id)));
      selection = {
        ...selection,
        version: selection.version + 1,
        photoIds: body.photoIds,
      };
    } else {
      assert(selection.photoIds.length);
      selection = {
        ...selection,
        version: selection.version + 1,
        status: "SUBMITTED",
        submittedAt: "2026-11-03T10:00:00Z",
      };
    }
    receipts.set(body.requestId, structuredClone(selection));
    if (
      (req.method === "PATCH" && loseSave) ||
      (req.method === "POST" && loseSubmit)
    ) {
      const unreadable = req.method === "PATCH" && loseSave === "unreadable";
      if (req.method === "PATCH") loseSave = false;
      else loseSubmit = false;
      if (unreadable) {
        res.setHeader("Content-Type", "application/json");
        return res.end("unreadable fixture response");
      }
      return send("Response interrupted after fixture commit.", 503);
    }
    send(selection);
  } catch (error) {
    send(error.message, 500);
  }
});
await new Promise((resolve) => fixture.listen(0, "127.0.0.1", resolve));
apiOrigin = "http://127.0.0.1:" + fixture.address().port;
const reserve = createServer();
await new Promise((resolve) => reserve.listen(0, "127.0.0.1", resolve));
const port = reserve.address().port;
await new Promise((resolve) => reserve.close(resolve));
origin = "http://localhost:" + port;
const next = spawn(
  process.execPath,
  [
    path.join(source, "node_modules/next/dist/bin/next"),
    "dev",
    "--webpack",
    "--port",
    String(port),
  ],
  {
    cwd: root,
    windowsHide: true,
    env: {
      ...process.env,
      NODE_ENV: "development",
      ALBUMO_TEST_MODE: "1",
      NEXT_PUBLIC_API_URL: apiOrigin,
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
async function until(check, label, count = 300) {
  for (let i = 0; i < count; i++) {
    if (await check()) return;
    await delay(250);
  }
  throw new Error("Timed out: " + label);
}
async function stop(child) {
  if (!child || child.exitCode !== null) return;
  if (process.platform === "win32")
    await new Promise((resolve) => {
      const killer = spawn(
        "taskkill",
        ["/PID", String(child.pid), "/T", "/F"],
        { windowsHide: true, stdio: "ignore" },
      );
      killer.once("exit", resolve);
    });
  else child.kill("SIGTERM");
}
try {
  await until(async () => {
    try {
      return (await fetch(origin + "/g/" + shareId)).ok;
    } catch {
      return false;
    }
  }, "isolated client gallery");
  const response = await fetch(origin + "/g/" + shareId);
  assert.equal(response.headers.get("referrer-policy"), "no-referrer");
  // Next's dev server always replaces document caching with no-cache.
  assert(/no-cache|no-store/.test(response.headers.get("cache-control")));
  const binary = [
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  ].find(existsSync);
  assert(binary, "Chrome or Edge is required");
  const profile = path.join(artifacts, "chrome");
  chrome = spawn(
    binary,
    [
      "--headless=new",
      "--disable-gpu",
      "--disable-extensions",
      "--disable-background-networking",
      "--disable-default-apps",
      "--no-first-run",
      "--no-default-browser-check",
      "--remote-debugging-port=0",
      "--user-data-dir=" + profile,
      "about:blank",
    ],
    { windowsHide: true, stdio: "ignore" },
  );
  let debugPort;
  await until(() => {
    try {
      debugPort = readFileSync(
        path.join(profile, "DevToolsActivePort"),
        "utf8",
      ).split(/\r?\n/)[0];
      return /^\d+$/.test(debugPort);
    } catch {
      return false;
    }
  }, "fixture browser");
  const target = await (
    await fetch(`http://127.0.0.1:${debugPort}/json/new?about:blank`, {
      method: "PUT",
    })
  ).json();
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, { once: true });
    socket.addEventListener("error", reject, { once: true });
  });
  let sequence = 0;
  const pending = new Map(),
    errors = [];
  function command(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = ++sequence;
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error("CDP timeout: " + method));
      }, 60000);
      pending.set(id, { resolve, reject, timer });
      socket.send(JSON.stringify({ id, method, params }));
    });
  }
  socket.addEventListener("message", (event) => {
    const message = JSON.parse(event.data);
    if (message.method === "Runtime.exceptionThrown")
      errors.push(
        message.params.exceptionDetails.exception?.description ||
          message.params.exceptionDetails.text,
      );
    if (message.method === "Fetch.requestPaused") {
      const url = message.params.request.url;
      void command(
        url.startsWith(origin + "/") || url.startsWith(apiOrigin + "/")
          ? "Fetch.continueRequest"
          : "Fetch.failRequest",
        url.startsWith(origin + "/") || url.startsWith(apiOrigin + "/")
          ? { requestId: message.params.requestId }
          : {
              requestId: message.params.requestId,
              errorReason: "BlockedByClient",
            },
      );
    }
    const item = pending.get(message.id);
    if (!item) return;
    pending.delete(message.id);
    clearTimeout(item.timer);
    if (message.error) item.reject(new Error(message.error.message));
    else item.resolve(message.result);
  });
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
  const wait = (expression) =>
    until(() => evaluate(`Boolean(${expression})`), expression);
  const text = "document.querySelector('main')?.textContent";
  const navigate = async (fragment) => {
    await command("Page.navigate", {
      url: origin + "/g/" + shareId + fragment,
    });
  };
  const click = async (label) => {
    assert(
      await evaluate(
        `(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(label)});if(!b||b.matches(':disabled'))return false;b.click();return true})()`,
      ),
      "Enabled button missing: " + label,
    );
  };
  const shot = async (name) => {
    await evaluate("document.fonts.ready.then(()=>true)");
    const { data } = await command("Page.captureScreenshot", {
      format: "png",
      captureBeyondViewport: true,
    });
    await writeFile(
      path.join(artifacts, name + ".png"),
      Buffer.from(data, "base64"),
    );
  };
  await command("Runtime.enable");
  await command("Page.enable");
  await command("Network.enable");
  await command("Fetch.enable", { patterns: [{ urlPattern: "*" }] });
  await command("Network.setCookie", {
    name: "fixture-session",
    value: "must-not-be-sent",
    url: apiOrigin,
  });
  await command("Emulation.setDeviceMetricsOverride", {
    width: 1440,
    height: 1000,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await navigate("");
  await wait(`${text}?.includes('Open your complete gallery link')`);
  assert.equal(calls.length, 0);
  await navigate("#" + token);
  await wait("document.querySelectorAll('input[type=checkbox]').length === 2");
  assert.equal(await evaluate("document.querySelectorAll('header').length"), 1);
  assert.equal(
    await evaluate(
      "document.querySelector('header').textContent.includes('Fixture photographer')",
    ),
    true,
  );
  assert(
    await evaluate(
      "getComputedStyle(document.querySelector('h1')).fontFamily.includes('DM Sans')",
    ),
  );
  await shot("client-desktop");
  await evaluate("document.querySelector('input[type=checkbox]').focus()");
  await command("Input.dispatchKeyEvent", {
    type: "keyDown",
    key: " ",
    code: "Space",
    windowsVirtualKeyCode: 32,
  });
  await command("Input.dispatchKeyEvent", {
    type: "keyUp",
    key: " ",
    code: "Space",
    windowsVirtualKeyCode: 32,
  });
  await wait("document.querySelector('input[type=checkbox]').checked");
  await evaluate(
    "(()=>{[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Save selection').click();document.querySelectorAll('input[type=checkbox]')[1].click();return true})()",
  );
  await wait(`${text}.includes('Confirm your saved selection')`);
  assert.equal(
    await evaluate(
      "document.querySelectorAll('input[type=checkbox]')[1].checked",
    ),
    false,
    "A synchronous save lock must fence new choices",
  );
  assert(
    await evaluate(
      "[...document.querySelectorAll('input[type=checkbox]')].every(e=>e.disabled)",
    ),
  );
  await click("Retry save");
  await wait(`${text}.includes('Your selection is saved.')`);
  assert.deepEqual(calls[0], calls[1]);
  await evaluate(
    "document.querySelectorAll('input[type=checkbox]')[1].click()",
  );
  await click("Show selected photos");
  await wait("document.querySelectorAll('input[type=checkbox]').length === 2");
  await click("Show all photos");
  assert(
    await evaluate(
      "(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Review & submit');return getComputedStyle(b.querySelector('[data-text]')).color==='rgb(255, 255, 255)'})()",
    ),
    "Primary action text must stay white",
  );
  await click("Review & submit");
  await wait(`${text}.includes('cannot be edited after submission')`);
  await click("Submit final selection");
  await wait(`${text}.includes('Confirm your submission')`);
  const patches = calls.filter((call) => call.method === "PATCH").length;
  await click("Retry submission");
  await wait(`${text}.includes('Your final selection has been sent')`);
  assert.equal(calls.filter((call) => call.method === "PATCH").length, patches);
  const submissions = calls.filter((call) => call.method === "POST");
  assert.equal(submissions.length, 2);
  assert.deepEqual(submissions[0], submissions[1]);
  assert(
    await evaluate(
      "[...document.querySelectorAll('input[type=checkbox]')].every(e=>e.disabled)",
    ),
  );
  await shot("client-submitted");
  selection = {
    ...selection,
    status: "DRAFT",
    submittedAt: null,
    version: 10,
    photoIds: [ids[0]],
  };
  await command("Page.reload", { ignoreCache: true });
  await wait(
    "document.querySelector('input[type=checkbox]')?.checked && !document.querySelector('input[type=checkbox]').disabled",
  );
  await evaluate(
    "document.querySelectorAll('input[type=checkbox]')[1].click()",
  );
  selection = { ...selection, version: 11, photoIds: [ids[1]] };
  await click("Refresh gallery");
  await wait(`${text}.includes('Keep my choices')`);
  await click("Keep my choices");
  await click("Save selection");
  await wait(`${text}.includes('Your selection is saved.')`);
  assert.equal(calls.at(-1).body.baseVersion, 11);
  assert.equal(selection.photoIds.length, 2);
  selection = { ...selection, version: 13, photoIds: [ids[0]] };
  await click("Refresh gallery");
  await wait(`${text}.includes('Use latest saved selection')`);
  await click("Use latest saved selection");
  await wait(
    "document.querySelector('input[type=checkbox]').checked && !document.querySelectorAll('input[type=checkbox]')[1].checked",
  );
  await click("Show selected photos");
  await wait("document.querySelectorAll('input[type=checkbox]').length === 1");
  await click("Show all photos");
  await wait("document.querySelectorAll('input[type=checkbox]').length === 2");
  loseSave = "unreadable";
  await evaluate(
    "document.querySelectorAll('input[type=checkbox]')[1].click()",
  );
  await click("Save selection");
  await wait(`${text}.includes('Confirm your saved selection')`);
  const interrupted = calls.at(-1);
  await click("Retry save");
  await wait(`${text}.includes('Your selection is saved.')`);
  assert.deepEqual(calls.at(-1), interrupted);
  failPreview = true;
  previewEpoch++;
  await click("Refresh gallery");
  await wait(`${text}.includes('Preview unavailable.')`);
  failPreview = false;
  previewEpoch++;
  await click("Refresh gallery");
  await wait(
    "document.querySelector('main img')?.complete && document.querySelector('main img').naturalWidth > 0",
  );
  for (const width of [390, 320]) {
    await command("Emulation.setDeviceMetricsOverride", {
      width,
      height: 844,
      deviceScaleFactor: 1,
      mobile: true,
    });
    await wait(`innerWidth===${width}`);
    assert(await evaluate("document.documentElement.scrollWidth<=innerWidth"));
    await shot("client-phone-" + width);
  }
  revoked = true;
  await click("Refresh gallery");
  await wait(`${text}.includes('This gallery link is unavailable')`);
  assert.equal(
    await evaluate(
      "document.querySelectorAll('input[type=checkbox],main img').length",
    ),
    0,
  );
  assert.equal(
    await evaluate(`${text}.includes('Fixture client gallery')`),
    false,
  );
  revoked = false;
  await navigate("#" + token);
  await command("Page.reload", { ignoreCache: true });
  await wait("document.querySelectorAll('input[type=checkbox]').length === 2");
  await evaluate("window.location.hash='invalid-fragment'");
  await wait(`${text}?.includes('Open your complete gallery link')`);
  assert.equal(
    await evaluate("document.querySelectorAll('main img').length"),
    0,
  );
  await evaluate("window.location.hash=" + JSON.stringify("b".repeat(64)));
  await wait(`${text}?.includes('This gallery link is unavailable')`);
  assert.equal(
    await evaluate(`${text}.includes('Fixture client gallery')`),
    false,
  );
  passwordRequired = true;
  await navigate("#" + token);
  await command("Page.reload", { ignoreCache: true });
  await wait("!!document.querySelector('#gallery-password')");
  const enterPassword = async (value) => evaluate(`(()=>{const field=document.querySelector('#gallery-password');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(field,${JSON.stringify(value)});field.dispatchEvent(new Event('input',{bubbles:true}));return true})()`);
  await enterPassword("incorrect-password");
  await click("Open gallery");
  await wait(`${text}.includes('That password didn’t match')`);
  await enterPassword(galleryPassword);
  await click("Open gallery");
  await wait("document.querySelectorAll('input[type=checkbox]').length === 2");
  assert.equal(await evaluate("document.querySelector('#gallery-password')"), null);
  assert(
    requests
      .filter((request) => request.path.startsWith("/api/"))
      .every((request) => request.path.startsWith("/api/v1/client/galleries/")),
    "No session or CSRF endpoint dependencies",
  );
  assert(
    requests.every((request) => !request.path.includes(token)),
    "Access tokens never appear in request URLs",
  );
  assert.equal(errors.length, 0, errors.join("\n"));
  await writeFile(
    path.join(artifacts, "results.json"),
    JSON.stringify({ passed: true, calls, requests, errors }, null, 2),
  );
  console.log(
    "PASS: private link/no cookies, keyboard selection, saved draft, exact interrupted save/submission retries, reviewed conflicts, immutable submission, 390px/320px layouts and revocation privacy. Artifacts: " +
      artifacts,
  );
} finally {
  socket?.close();
  await stop(chrome);
  await stop(next);
  fixture.closeAllConnections();
  await new Promise((resolve) => fixture.close(resolve));
  await writeFile(path.join(artifacts, "next.log"), log);
}
