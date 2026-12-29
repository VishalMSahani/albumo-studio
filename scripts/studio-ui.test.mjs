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
const draftStorage = Object.create(null);
Object.defineProperties(draftStorage, {
  getItem: { value: (key) => draftStorage[key] ?? null },
  setItem: { value: (key, value) => { draftStorage[key] = String(value); } },
  removeItem: { value: (key) => { delete draftStorage[key]; } },
});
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
      URL,
      localStorage: draftStorage,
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
const { nextPreviewSource } = load("src/features/collection/preview-source.ts");
const { designDraftScope, readDesignDraft, storeDesignDraft, sameDesignDraft, removeDesignDraft } = load("src/features/design/design-drafts.ts");

test("design drafts are isolated by account and album, and stale drafts expire", () => {
  const account = designDraftScope("account-a", "/album-a");
  const other = designDraftScope("account-b", "/album-a");
  const album = designDraftScope("account-a", "/album-b");
  const design = { version: 1, template: "everyday", cover: { title: "Summer", photo: null }, pages: [] };
  const key = account + "tab-1";
  assert(storeDesignDraft(key, 3, design));
  const draft = readDesignDraft(account);
  assert.equal(draft.revision, 3);
  assert(sameDesignDraft(draft.document, { ...design, cover: { photo: null, title: "Summer" } }));
  assert.equal(readDesignDraft(other), null);
  assert.equal(readDesignDraft(album), null);
  removeDesignDraft(key, draft.updatedAt - 1);
  assert.equal(readDesignDraft(account).key, key, "Another tab cannot delete a newer draft");
  draftStorage[key] = JSON.stringify({ ...draft, updatedAt: Date.now() - 49 * 60 * 60 * 1000 });
  assert.equal(readDesignDraft(account), null);
  assert.equal(draftStorage.getItem(key), null);
});
const signedPreview = (path, signature, date = "20261125T120000Z", extra = "") =>
  `https://private.example.invalid/${path}?X-Amz-Date=${date}&X-Amz-Expires=600&X-Amz-Signature=${signature}${extra}`;

test("loaded private previews keep decoded pixels across renewed signatures without extending access", () => {
  const previous = signedPreview("album/photo/preview-v1.webp", "old");
  const incoming = signedPreview("album/photo/preview-v1.webp", "new", "20261125T120100Z");
  assert.equal(nextPreviewSource(previous, incoming, true, false, Date.parse("2026-11-25T12:20:00Z")), previous);
  assert.equal(nextPreviewSource(previous, incoming, false, false, Date.parse("2026-11-25T12:01:00Z")), previous);
  assert.equal(nextPreviewSource(previous, incoming, false, false, Date.parse("2026-11-25T12:09:30Z")), incoming, "Unloaded lazy previews renew before expiry");
  assert.equal(nextPreviewSource(previous, incoming, true, true), incoming, "A failed image retries the latest authorized URL");
});

test("private preview reuse never hides an actual object, version, host or image transformation change", () => {
  const previous = signedPreview("album/photo/preview-v1.webp", "old");
  for (const incoming of [
    signedPreview("album/photo/preview-v2.webp", "new"),
    signedPreview("album/other/preview-v1.webp", "new"),
    signedPreview("album/photo/preview-v1.webp", "new", undefined, "&versionId=changed"),
    previous.replace("private.example.invalid", "other.example.invalid"),
    "https://images.example.invalid/photo.webp?width=400",
  ]) assert.equal(nextPreviewSource(previous, incoming, true, false), incoming);
  assert.equal(nextPreviewSource("https://images.example.invalid/a?width=100", "https://images.example.invalid/a?width=200", true, false), "https://images.example.invalid/a?width=200");
});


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

test("Studio typography preserves readable primary and secondary button colors", () => {
  const primary = renderToStaticMarkup(createElement(Button, {className:"text-body-medium"}, "Continue"));
  const secondary = renderToStaticMarkup(createElement(Button, {color:"secondary",className:"text-body-medium"}, "Collect from friends"));
  assert.match(primary, /class="[^"]*\btext-white\b/);
  assert.match(primary, /class="[^"]*\btext-body-medium\b/);
  assert.match(secondary, /class="[^"]*\btext-ink\b/);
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
