// Isolated OWNER gallery browser/build harness. Never uses original build dirs.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, readFileSync } from "node:fs";
import { cp, mkdir, symlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import {
  createGalleryFixture,
  handleGalleryFixture,
} from "./galleries-fixture.mjs";
const source = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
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
async function until(fn, label, count = 240) {
  for (let i = 0; i < count; i++) {
    if (await fn()) return;
    await delay(250);
  }
  throw new Error("Timed out: " + label);
}
export async function withGallerySandbox(run) {
  const artifacts = path.join(
    source,
    ".artifacts",
    "gallery-tests",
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
    await cp(path.join(source, file), path.join(root, file), {
      recursive: true,
    });
  await symlink(
    path.join(source, "node_modules"),
    path.join(root, "node_modules"),
    process.platform === "win32" ? "junction" : "dir",
  );
  for (const name of ["business-contracts", "gallery-contracts"]) {
    const directory = path.join(artifacts, "website", "packages", name);
    await mkdir(directory, { recursive: true });
    await cp(
      path.resolve(source, "../packages", name, "index.d.ts"),
      path.join(directory, "index.d.ts"),
    );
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
    const timer = setTimeout(() => void stop(build), 240000);
    const result = await new Promise((resolve) => build.once("exit", resolve));
    clearTimeout(timer);
    await writeFile(path.join(artifacts, "build.log"), log);
    assert.equal(result, 0, "Isolated gallery production build");
    const reserve = createServer();
    await new Promise((resolve) => reserve.listen(0, "127.0.0.1", resolve));
    const port = reserve.address().port;
    await new Promise((resolve) => reserve.close(resolve));
    const server = spawn(
      process.execPath,
      [
        path.join(source, "node_modules/next/dist/bin/next"),
        "start",
        "--hostname",
        "127.0.0.1",
        "--port",
        String(port),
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
    let serverLog = "";
    server.stdout.on("data", (chunk) => {
      serverLog += chunk;
    });
    server.stderr.on("data", (chunk) => {
      serverLog += chunk;
    });
    try {
      let response;
      // Raw loopback HTML/header request only: no JS, images, cookies or API calls.
      await until(async () => {
        try {
          response = await fetch(
            `http://127.0.0.1:${port}/g/44444444-4444-4444-8444-444444444444`,
          );
          await response.text();
          return response.ok;
        } catch {
          return false;
        }
      }, "isolated production client route");
      assert.match(response.headers.get("cache-control") || "", /no-store/);
      assert.equal(response.headers.get("referrer-policy"), "no-referrer");
      await writeFile(
        path.join(artifacts, "production-headers.json"),
        JSON.stringify(Object.fromEntries(response.headers), null, 2),
      );
    } finally {
      await stop(server);
      await writeFile(path.join(artifacts, "start.log"), serverLog);
    }
    console.log(
      "PASS isolated build and production private client headers: " + artifacts,
    );
    return;
  }
  const state = createGalleryFixture();
  let origin;
  const fixture = createServer(async (req, res) => {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Credentials", "true");
    res.setHeader("Access-Control-Allow-Headers", "content-type,x-csrf-token");
    res.setHeader(
      "Access-Control-Allow-Methods",
      "GET,POST,PATCH,PUT,DELETE,OPTIONS",
    );
    if (req.method === "OPTIONS") return res.writeHead(204).end();
    res.setHeader("Content-Type", "application/json");
    try {
      await handleGalleryFixture(req, res, state);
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
  state.origin = apiOrigin;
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
  const errors = [];
  next.stdout.on("data", (chunk) => {
    log += chunk;
  });
  next.stderr.on("data", (chunk) => {
    log += chunk;
  });
  try {
    await until(async () => {
      try {
        return (await fetch(origin + "/business/galleries")).ok;
      } catch {
        return false;
      }
    }, "isolated gallery Studio");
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
    const pending = new Map();
    let seq = 0;
    const command = (method, params = {}) =>
      new Promise((resolve, reject) => {
        const id = ++seq;
        const timer = setTimeout(() => {
          pending.delete(id);
          reject(new Error("CDP timeout: " + method));
        }, 60000);
        pending.set(id, { resolve, reject, timer });
        socket.send(JSON.stringify({ id, method, params }));
      });
    socket.addEventListener("message", (event) => {
      const data = JSON.parse(event.data);
      if (data.method === "Fetch.requestPaused") {
        const local =
          data.params.request.url.startsWith(origin + "/") ||
          data.params.request.url.startsWith(apiOrigin + "/");
        void command(
          local ? "Fetch.continueRequest" : "Fetch.fulfillRequest",
          local
            ? { requestId: data.params.requestId }
            : {
                requestId: data.params.requestId,
                responseCode: 200,
                responseHeaders: [
                  { name: "Content-Type", value: "text/plain" },
                ],
                body: "",
              },
        ).catch((error) => {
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
    const evaluate = async (expression) => {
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
        `location.pathname + location.search === ${JSON.stringify(route)} && !!document.querySelector('h1')`,
        route,
      );
    };
    const click = async (value) => {
      await wait(
        `(()=>{const e=[...document.querySelectorAll('button')].find(e=>e.textContent.trim()===${JSON.stringify(value)});return e&&!e.matches(':disabled')})()`,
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
    const check = async (fragment) => {
      await evaluate(
        `(()=>{const label=[...document.querySelectorAll('label')].find(e=>e.textContent.includes(${JSON.stringify(fragment)}));label.querySelector('input[type=checkbox]').click();})()`,
      );
    };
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
    await run({
      state,
      origin,
      artifacts,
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
    });
    assert.deepEqual(errors, [], "No gallery browser runtime exceptions");
    await writeFile(
      path.join(artifacts, "results.json"),
      JSON.stringify(
        {
          success: true,
          runtimeErrors: errors,
          galleryMutations: state.galleryCalls.length,
          privatePutRequests: state.putCalls.length,
        },
        null,
        2,
      ),
    );
    console.log("PASS isolated owner gallery browser lifecycle: " + artifacts);
  } finally {
    socket?.close();
    await stop(chrome);
    await stop(next);
    fixture.closeAllConnections();
    await new Promise((resolve) => fixture.close(resolve));
    await writeFile(path.join(artifacts, "next.log"), log);
  }
}
