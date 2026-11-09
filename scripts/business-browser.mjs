// Isolated fixture coverage, using the existing browser-smoke CDP approach.
// No npm installs, production APIs, shared build directories or user servers.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, readFileSync } from "node:fs";
import { cp, mkdir, symlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import {
  createBusinessFixture,
  handleBusinessFixture,
  applicationFixture,
  completeProfile,
  fixtureBusinessId,
  secondBusinessId,
} from "./business-fixture.mjs";

const source = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const artifacts = path.join(
  source,
  ".artifacts",
  "business-tests",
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
  const contracts = path.join(artifacts, "website", "packages", name);
  await mkdir(contracts, { recursive: true });
  await cp(
    path.resolve(source, "../packages", name, "index.d.ts"),
    path.join(contracts, "index.d.ts"),
  );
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
async function until(fn, label, count = 180) {
  for (let i = 0; i < count; i++) {
    if (await fn()) return;
    await delay(250);
  }
  throw new Error("Timed out: " + label);
}
if (process.argv.includes("--build")) {
  const build = spawn(
    process.execPath,
    [
      path.join(source, "node_modules/next/dist/bin/next"),
      "build",
      "--webpack",
    ],
    {
      cwd: root,
      windowsHide: true,
      env: {
        ...process.env,
        NODE_ENV: "production",
        ALBUMO_TEST_MODE: "1",
        NEXT_PUBLIC_API_URL: "https://api.example.invalid",
        NEXT_PUBLIC_STOREFRONT_URL: "https://shop.example.invalid",
      },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  let log = "";
  build.stdout.on("data", (chunk) => {
    log += chunk;
    process.stdout.write(chunk);
  });
  build.stderr.on("data", (chunk) => {
    log += chunk;
    process.stderr.write(chunk);
  });
  const timer = setTimeout(() => void stop(build), 240_000);
  const result = await new Promise((resolve) => build.once("exit", resolve));
  clearTimeout(timer);
  await writeFile(path.join(artifacts, "build.log"), log);
  assert.equal(result, 0, "Isolated production build");
  console.log(
    "PASS isolated build; original .next and configs untouched. Artifacts: " +
      artifacts,
  );
  process.exit(0);
}

const state = createBusinessFixture();
let origin;
const fixture = createServer(async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader("Access-Control-Allow-Credentials", "true");
  res.setHeader("Access-Control-Allow-Headers", "content-type,x-csrf-token");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,PATCH,OPTIONS");
  if (req.method === "OPTIONS") return res.writeHead(204).end();
  res.setHeader("Content-Type", "application/json");
  try {
    await handleBusinessFixture(req, res, state);
  } catch (error) {
    console.error(error);
    res.statusCode = 500;
    res.end(JSON.stringify({ success: false, error: String(error) }));
  }
});
await new Promise((resolve) => fixture.listen(0, "127.0.0.1", resolve));
const reserve = createServer();
await new Promise((resolve) => reserve.listen(0, "127.0.0.1", resolve));
const port = reserve.address().port;
await new Promise((resolve) => reserve.close(resolve));
origin = "http://localhost:" + port;
const apiOrigin = "http://127.0.0.1:" + fixture.address().port;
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
  socket,
  command,
  evaluate;
next.stdout.on("data", (chunk) => {
  log += chunk;
});
next.stderr.on("data", (chunk) => {
  log += chunk;
});
try {
  await until(async () => {
    try {
      return (await fetch(origin + "/business")).ok;
    } catch {
      return false;
    }
  }, "isolated Studio server");
  const binary = [
    process.env.CHROME_PATH,
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  ].find((file) => file && existsSync(file));
  if (!binary) throw new Error("Chrome/Edge not found; set CHROME_PATH.");
  const profile = path.join(artifacts, "chrome");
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
  }, "browser debug port");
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
  const pending = new Map(),
    errors = [];
  let seq = 0;
  socket.addEventListener("message", (event) => {
    const data = JSON.parse(event.data);
    if (data.method === "Fetch.requestPaused") {
      const url = data.params.request.url;
      // Block all real hosts, including font/CDN and storefront navigation.
      const local =
        url.startsWith(origin + "/") || url.startsWith(apiOrigin + "/");
      void command(
        local ? "Fetch.continueRequest" : "Fetch.fulfillRequest",
        local
          ? { requestId: data.params.requestId }
          : {
              requestId: data.params.requestId,
              responseCode: 200,
              responseHeaders: [{ name: "Content-Type", value: "text/plain" }],
              body: "",
            },
      ).catch((error) => {
        // A navigation may cancel a previously paused request.
        if (!/Invalid InterceptionId/.test(error.message))
          errors.push(error.message);
      });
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
  command = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = ++seq;
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error("CDP timeout: " + method));
      }, 60_000);
      pending.set(id, { resolve, reject, timer });
      socket.send(JSON.stringify({ id, method, params }));
    });
  evaluate = async (expression) => {
    const result = await command("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (result.exceptionDetails)
      throw new Error(
        result.exceptionDetails.exception?.description ||
          result.exceptionDetails.text,
      );
    return result.result?.value;
  };
  const wait = (expression, label = expression) =>
    until(() => evaluate(expression), label);
  const text = (value) =>
    `document.body.textContent.includes(${JSON.stringify(value)})`;
  const go = async (route) => {
    await command("Page.navigate", { url: origin + route });
    await wait(
      `location.pathname + location.search === ${JSON.stringify(route)} && !!document.querySelector('.business-main h1')`,
      route,
    );
  };
  const click = async (value) => {
    await wait(
      `(()=>{const e=[...document.querySelectorAll('button')].find(e=>e.textContent.trim()===${JSON.stringify(value)});return e&&!e.disabled})()`,
      "enabled " + value,
    );
    await evaluate(
      `([...document.querySelectorAll('button')].find(e=>e.textContent.trim()===${JSON.stringify(value)})).click()`,
    );
  };
  const fill = async (name, value) => {
    await evaluate(
      `(()=>{const el=document.querySelector('[name="${name}"]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,${JSON.stringify(value)});el.dispatchEvent(new Event('input',{bubbles:true}));})()`,
    );
  };
  const value = (name) =>
    evaluate(`document.querySelector('[name="${name}"]')?.value`);
  const focus = () => evaluate("window.dispatchEvent(new Event('focus'))");
  const shot = async (name) =>
    writeFile(
      path.join(artifacts, name + ".png"),
      Buffer.from(
        (
          await command("Page.captureScreenshot", {
            format: "png",
            captureBeyondViewport: true,
          })
        ).data,
        "base64",
      ),
    );
  await command("Runtime.enable");
  await command("Page.enable");
  await command("Fetch.enable", { patterns: [{ urlPattern: "*" }] });
  await command("Emulation.setFocusEmulationEnabled", { enabled: true });
  await command("Emulation.setDeviceMetricsOverride", {
    width: 1440,
    height: 1000,
    deviceScaleFactor: 1,
    mobile: false,
  });

  state.session = "guest";
  await go("/business/onboarding?businessId=" + fixtureBusinessId);
  await wait(text("Sign in to your business"));
  assert.equal(
    await evaluate("document.querySelector('.business-link-button').href"),
    "http://localhost:3000/login?redirect=/business/application",
  );
  assert.equal(await evaluate("document.querySelectorAll('input').length"), 0);
  state.session = "unavailable";
  await focus();
  await wait(text("We couldn’t reach your account"));
  state.session = "ready";
  state.failMe = true;
  await focus();
  await wait(text("Business access could not be confirmed"));
  state.failMe = false;
  state.members.set(state.accountId, []);
  await click("Try again");
  await wait(text("Start your photographer business"));
  for (const [status, expected] of [
    ["DRAFT", "Continue application"],
    ["SUBMITTED", "View application status"],
    ["CHANGES_REQUESTED", "Update application"],
    ["DECLINED", "View application status"],
    ["APPROVED", "View application status"],
  ]) {
    state.application = applicationFixture(status);
    await go("/business");
    await wait(
      `document.querySelector('.business-link-button')?.textContent===${JSON.stringify(expected)}`,
    );
    assert.equal(
      await evaluate("document.querySelector('.business-link-button').href"),
      "http://localhost:3000/business/application",
    );
    assert.equal(
      await evaluate("document.querySelectorAll('input').length"),
      0,
    );
  }
  console.log(
    "PASS guest/account errors, zero businesses and all application states",
  );

  state.application = null;
  state.members.set(state.accountId, [fixtureBusinessId, secondBusinessId]);
  await go("/business");
  await wait(text("Choose your business"));
  await go("/business?businessId=unknown");
  await wait(text("This business is not available to your account"));
  await go("/business?businessId=" + fixtureBusinessId);
  await wait(text("Complete your business setup"));
  assert.equal(
    await evaluate(
      "document.querySelector('.business-notice .business-link-button').href",
    ),
    origin + "/business/onboarding?businessId=" + fixtureBusinessId,
  );
  await go("/business/onboarding?businessId=" + fixtureBusinessId);
  await wait("!!document.querySelector('[name=billingName]')");
  assert.equal(await value("contactName"), completeProfile.contactName);
  assert.equal(
    await evaluate("document.querySelectorAll('.studio-header').length"),
    0,
  );
  await evaluate("document.querySelector('[name=displayName]').focus()");
  await command("Input.dispatchKeyEvent", {
    type: "keyDown",
    key: "Tab",
    code: "Tab",
    windowsVirtualKeyCode: 9,
  });
  await command("Input.dispatchKeyEvent", {
    type: "keyUp",
    key: "Tab",
    code: "Tab",
    windowsVirtualKeyCode: 9,
  });
  assert.equal(
    await evaluate("document.activeElement.name"),
    "contactName",
    "Keyboard tab follows labelled fields",
  );
  assert(
    await evaluate(
      "[...document.querySelectorAll('.business-field input')].every(e=>!!document.querySelector('label[for=\"'+e.id+'\"]') && parseFloat(getComputedStyle(e).fontSize)>=16 && e.getBoundingClientRect().height>=44)",
    ),
  );
  await click("Save details");
  await wait(text("Check the highlighted fields"));
  assert.equal(await evaluate("document.activeElement.name"), "billingName");
  await fill("billingName", completeProfile.billingName);
  await fill("billingAddress.line1", completeProfile.billingAddress.line1);
  await fill("billingAddress.pincode", "012345");
  await click("Save details");
  await wait(text("valid 6-digit Indian pincode"));
  await fill("billingAddress.pincode", completeProfile.billingAddress.pincode);
  await evaluate("document.querySelector('[name=gstRegistered]').click()");
  await fill("gstin", "bad");
  await click("Save details");
  await wait(text("valid 15-character GSTIN"));
  await fill("gstin", "27ABCDE1234F1Z5");
  state.fieldError = true;
  let releaseSave;
  state.mutationGate = new Promise(resolve => { releaseSave = resolve; });
  try {
    await click("Save details");
    await wait(
      "!!document.querySelector('.business-form[aria-busy=true] button[data-loading]')",
      "Announced save loading state",
    );
  } finally {
    releaseSave();
    state.mutationGate = null;
  }
  await wait(text("Use your business email address."));
  assert.equal(await value("billingName"), completeProfile.billingName);
  await fill("email", "billing@example.invalid");
  state.interrupt = "photographer-profile";
  await click("Save details");
  await wait(text("Save not confirmed"));
  assert.equal(await value("email"), "billing@example.invalid");
  assert(
    await evaluate(
      "document.querySelector('[name=email]').matches(':disabled')",
    ),
  );
  const savedKey = state.mutations.at(-1).body.requestId;
  await click("Retry same save");
  await wait(text("Business details saved."));
  assert.equal(state.mutations.at(-1).body.requestId, savedKey);
  assert.equal(state.contexts.get(fixtureBusinessId).profile.version, 2);
  console.log(
    "PASS labelled form, India/GST validation, 422 errors and retry-safe save",
  );

  const first = state.contexts.get(fixtureBusinessId);
  first.profile.version++;
  first.profile.billingName = "Other session billing name";
  await fill("billingName", "Keep entered billing name");
  await click("Save details");
  await wait(text("These details changed elsewhere"));
  assert.equal(await value("billingName"), "Keep entered billing name");
  await click("Review latest saved details");
  await wait(text("Other session billing name"));
  assert.equal(await value("billingName"), "Keep entered billing name");
  await click("Keep my entries using latest version");
  await click("Save details");
  await wait(text("Business details saved."));
  assert.equal(first.profile.billingName, "Keep entered billing name");
  first.business.version++;
  await click("Activate business");
  await wait(text("These details changed elsewhere"));
  await click("Review latest saved details");
  await wait(
    text("Keeping your entries uses") +
      " || " +
      text("Review your entries against"),
  );
  await click("Keep my entries using latest version");
  state.interrupt = "activate";
  await click("Activate business");
  await wait(text("Activation not confirmed"));
  const activationKey = state.mutations.at(-1).body.requestId;
  await click("Retry activation");
  await wait(
    "location.pathname==='/business' && !!document.querySelector('#profile-summary')",
  );
  assert.equal(state.mutations.at(-1).body.requestId, activationKey);
  assert.equal(first.business.status, "ACTIVE");
  assert(await evaluate(text("Keep entered billing name")));
  assert.equal(
    await evaluate("document.querySelectorAll('.business-main button').length"),
    0,
    "No fictional business feature actions",
  );
  await shot("active-desktop");
  console.log(
    "PASS explicit conflict review, preserved entries, activation conflict/replay and real workspace",
  );

  for (const width of [390, 320]) {
    await command("Emulation.setDeviceMetricsOverride", {
      width,
      height: 1000,
      deviceScaleFactor: 1,
      mobile: true,
    });
    await go("/business/settings/profile?businessId=" + fixtureBusinessId);
    await wait("!!document.querySelector('[name=billingName]')");
    assert(
      await evaluate("document.documentElement.scrollWidth<=innerWidth+1"),
      "No overflow at " + width,
    );
    assert(
      await evaluate(
        "[...document.querySelectorAll('.business-form-actions button')].every(e=>e.getBoundingClientRect().height>=48)",
      ),
    );
    await shot("profile-" + width);
  }
  await command("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-motion", value: "reduce" }],
  });
  assert(
    await evaluate("matchMedia('(prefers-reduced-motion: reduce)').matches"),
  );
  await fill("billingName", "Private unsaved first business");
  await evaluate(
    `(()=>{const e=document.querySelector('[aria-label="Switch business"]');e.value=${JSON.stringify(secondBusinessId)};e.dispatchEvent(new Event('change',{bubbles:true}));})()`,
  );
  await wait(
    "document.querySelector('[name=email]')?.value==='second@example.invalid'",
  );
  assert.equal(await value("billingName"), completeProfile.billingName);
  await fill("billingName", "Private second business entry");
  state.accountId = "other-owner";
  await focus();
  await wait(
    "document.querySelector('.business-account')?.textContent.includes('Other Owner') && document.querySelector('[name=billingName]')?.value==='Fixture Photography'",
  );
  assert(!(await evaluate(text("Private second business entry"))));
  await fill("billingName", "Account private draft");
  state.session = "guest";
  await focus();
  await wait(text("Sign in to your business"));
  assert.equal(await evaluate("document.querySelectorAll('input').length"), 0);
  state.session = "ready";
  state.accountId = "fixture-owner";
  await go("/business/settings/profile?businessId=" + fixtureBusinessId);
  await wait("!!document.querySelector('[name=billingName]')");
  await fill("billingName", "Private draft before suspension");
  first.business = {
    ...first.business,
    status: "SUSPENDED",
    version: first.business.version + 1,
  };
  await focus();
  await wait(text("Business access is suspended"));
  assert.equal(await evaluate("document.querySelectorAll('input').length"), 0);
  assert(!(await evaluate(text("Private draft before suspension"))));
  await shot("suspended-mobile");
  first.business.status = "ACTIVE";
  state.denyProfile = true;
  await go("/business/settings/profile?businessId=" + fixtureBusinessId);
  await wait(text("Business access could not be confirmed"));
  assert.equal(await evaluate("document.querySelectorAll('input').length"), 0);
  await command("Page.navigate", { url: origin + "/" });
  await wait(
    "!!document.querySelector('#albums-title') && !!document.querySelector('.project-tabs')",
    "Existing customer album shelf",
  );
  assert.equal(
    await evaluate("document.querySelectorAll('.business-shell').length"),
    0,
  );
  assert.equal(
    await evaluate("document.querySelectorAll('.studio-header').length"),
    1,
  );
  assert.equal(errors.length, 0, errors.join("\n"));
  console.log(
    "PASS 390/320px, reduced motion, business/account switch, session expiry, suspension, API-authoritative denial and customer shell preservation",
  );
  await writeFile(
    path.join(artifacts, "results.json"),
    JSON.stringify(
      { passed: true, mutations: state.mutations, calls: state.calls, errors },
      null,
      2,
    ),
  );
  console.log("Fixture artifacts: " + artifacts);
} catch (error) {
  if (evaluate)
    console.error(
      "DOM at failure:",
      await evaluate("document.body.innerText").catch(() => "unavailable"),
    );
  console.error(log.slice(-6000));
  if (command)
    await writeFile(
      path.join(artifacts, "failure.png"),
      Buffer.from(
        (await command("Page.captureScreenshot", { format: "png" })).data,
        "base64",
      ),
    ).catch(() => {});
  throw error;
} finally {
  socket?.close();
  await stop(chrome);
  await stop(next);
  await new Promise((resolve) => fixture.close(resolve));
  await writeFile(path.join(artifacts, "next.log"), log);
}
