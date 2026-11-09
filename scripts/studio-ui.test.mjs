import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import test from "node:test";
import ts from "typescript";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const cache = new Map();
function load(relative) {
  const filename = path.join(root, relative);
  if (cache.has(filename)) return cache.get(filename);
  const moduleRecord = { exports: {} };
  const output = ts.transpileModule(readFileSync(filename, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
    },
  }).outputText;
  vm.runInNewContext(
    output,
    {
      module: moduleRecord,
      exports: moduleRecord.exports,
      require(name) {
        if (!name.startsWith("@/")) return require(name);
        const source = "src/" + name.slice(2);
        return load(
          source +
            (existsSync(path.join(root, source + ".tsx")) ? ".tsx" : ".ts"),
        );
      },
    },
    { filename },
  );
  cache.set(filename, moduleRecord.exports);
  return moduleRecord.exports;
}
const { Button } = load("src/components/base/buttons/button.tsx");
const { AlbumSteps } = load("src/components/AlbumSteps.tsx");

test("collection fixtures count only active processing and selected READY photos", async () => {
  const { collectionFixture: state, handleCollection } =
    await import("./collection-fixture.mjs");
  const saved = {
    project: state.project,
    photos: state.photos,
    design: state.design,
  };
  try {
    state.project = {
      id: "11111111-1111-4111-8111-111111111111",
      owner: "fixture",
      archivedAt: null,
    };
    state.design = null;
    state.photos = Array.from({ length: 24 }, (_, index) => ({
      id: String(index),
      status: "READY",
      selected: true,
    }));
    state.photos.push(
      { id: "unselected-ready", status: "READY", selected: false },
      { id: "failed", status: "FAILED", selected: true },
      { id: "cancelled", status: "CANCELLED", selected: true },
      { id: "pending", status: "PROCESSING", selected: false },
    );
    let payload;
    const request = {
      url: `/api/studio/projects/${state.project.id}/photos`,
      method: "GET",
      headers: {},
    };
    const response = {
      statusCode: 200,
      end(value) {
        payload = JSON.parse(value).data;
      },
    };
    await handleCollection(
      request,
      response,
      new Map(),
      "fixture",
      "http://localhost:3109",
    );
    assert.equal(payload.ready, 24);
    assert.equal(payload.processing, 1);
    assert.equal(payload.canDesign, true);
    state.project.archivedAt = "2026-11-04T09:00:00Z";
    await handleCollection(
      request,
      response,
      new Map(),
      "fixture",
      "http://localhost:3109",
    );
    assert.equal(payload.canDesign, false);
  } finally {
    Object.assign(state, saved);
  }
});

test("pending Studio buttons expose busy semantics on the real native button", () => {
  const html = renderToStaticMarkup(
    createElement(
      Button,
      { isLoading: true, type: "submit" },
      "Opening your album…",
    ),
  );
  assert.match(html, /<button[^>]*aria-busy="true"/);
  assert.match(html, /data-loading="true"/);
  assert.match(html, /data-color="primary"/);
  assert.match(html, /Opening your album…/);
  // React Aria intentionally makes a pending submit a non-submit button.
  assert.match(html, /type="button"/);
});

test("idle Studio buttons preserve native submit type without claiming busy", () => {
  const html = renderToStaticMarkup(
    createElement(Button, { type: "submit", color: "secondary" }, "Continue"),
  );
  assert.match(html, /type="submit"/);
  assert.match(html, /data-color="secondary"/);
  assert.doesNotMatch(html, /aria-busy/);
});

test("custom renderers receive native busy props, attributes and original state", () => {
  let received;
  const html = renderToStaticMarkup(
    createElement(
      Button,
      {
        isLoading: true,
        id: "custom-native-button",
        name: "album-action",
        onPress() {},
        render(nativeProps, state) {
          received = { nativeProps, state };
          return createElement("button", nativeProps);
        },
      },
      "Working",
    ),
  );
  assert.equal(received.nativeProps["aria-busy"], true);
  assert.equal(received.state.isPending, true);
  assert.equal(received.nativeProps.id, "custom-native-button");
  assert.equal(received.nativeProps.name, "album-action");
  assert.match(html, /aria-busy="true"/);
});

test("the storefront entry starts with Details before Photos and Design", () => {
  const html = renderToStaticMarkup(
    createElement(AlbumSteps, { current: "Details" }),
  );
  assert.match(html, /aria-label="Album progress"/);
  assert.match(html, /Step 1 of 5: Details/);
  assert.ok(html.indexOf("Details") < html.indexOf("Photos"));
  assert.ok(html.indexOf("Photos") < html.indexOf("Design"));
  assert.equal((html.match(/aria-current="step"/g) || []).length, 1);
  assert.doesNotMatch(html, /data-complete="true"/);
});

test("Photos marks Details complete without changing compatible editor stages", () => {
  const photos = renderToStaticMarkup(
    createElement(AlbumSteps, { current: "Photos" }),
  );
  const preview = renderToStaticMarkup(
    createElement(AlbumSteps, { current: "Preview" }),
  );
  assert.match(photos, /Step 2 of 5: Photos/);
  assert.equal((photos.match(/data-complete="true"/g) || []).length, 1);
  assert.match(preview, /Step 4 of 5: Preview/);
  assert.equal((preview.match(/data-complete="true"/g) || []).length, 3);
  assert.equal((preview.match(/aria-current="step"/g) || []).length, 1);
});
