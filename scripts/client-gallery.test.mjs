import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { webcrypto } from "node:crypto";
import test from "node:test";
import ts from "typescript";

const cache = new Map();
function load(file) {
  if (cache.has(file)) return cache.get(file);
  const source = readFileSync(new URL("../" + file, import.meta.url), "utf8");
  const js = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  const exports = {};
  cache.set(file, exports);
  vm.runInNewContext(js, {
    exports,
    require: (name) =>
      load(
        name.startsWith("@/")
          ? "src/" + name.slice(2) + ".ts"
          : path.posix.join(path.posix.dirname(file), name + ".ts"),
      ),
    process: { env: { NODE_ENV: "test" } },
    fetch,
    Headers,
    AbortSignal,
    AbortController,
    URL,
    URLSearchParams,
    crypto: webcrypto,
  });
  return exports;
}
const { ApiError } = load("src/lib/api-client.ts");
const {
  createClientGalleryApi,
  validateClientGallery,
  validateSelection,
  safePreviewUrl,
} = load("src/features/client-gallery/api.ts");
const { createSelectionWorkflow, samePhotoIds } = load(
  "src/features/client-gallery/selection-workflow.ts",
);
const shareId = "11111111-1111-4111-8111-111111111111";
const first = "22222222-2222-4222-8222-222222222222",
  second = "33333333-3333-4333-8333-333333333333";
const token = "a".repeat(64);
const snapshot = () => ({
  gallery: {
    id: "44444444-4444-4444-8444-444444444444",
    title: "Fixture gallery",
    studioName: "Fixture studio",
    version: 8,
    photoCount: 2,
  },
  photos: [first, second].map((id) => ({
    id,
    filename: id + ".jpg",
    status: "READY",
    width: 800,
    height: 600,
    previewUrl:
      "https://private.example.invalid/preview.webp?signature=fixture",
    errorCode: null,
    createdAt: "2026-11-03T00:00:00.000Z",
  })),
  selection: {
    shareId,
    version: 1,
    status: "DRAFT",
    photoIds: [],
    submittedAt: null,
  },
});
const plain = (value) => JSON.parse(JSON.stringify(value));
const ok = (data) => new Response(JSON.stringify({ success: true, data }));

// This transport uses only mock fetchers: no live links, auth, storage or provider calls.
test("client gallery transport never sends cookies, CSRF or a token in the URL/body", async () => {
  const calls = [];
  const api = createClientGalleryApi(
    "https://api.example.invalid",
    async (url, options) => {
      calls.push({ url, options });
      return ok(
        url.endsWith("/selection")
          ? { ...snapshot().selection, version: 2, photoIds: [first] }
          : snapshot(),
      );
    },
  );
  await api.get(shareId, token);
  const body = {
    photoIds: [first],
    baseVersion: 1,
    galleryVersion: 8,
    requestId: "request-one",
  };
  await api.save(shareId, token, body);
  for (const { url, options } of calls) {
    assert.equal(options.credentials, "omit");
    assert.equal(options.cache, "no-store");
    assert.equal(options.referrerPolicy, "no-referrer");
    assert.equal(options.headers.Authorization, `GalleryLink ${token}`);
    assert.equal(url.includes(token), false);
    assert.equal(options.body?.includes(token) || false, false);
    assert.equal(
      Object.keys(options.headers).some((name) =>
        name.toLowerCase().includes("csrf"),
      ),
      false,
    );
  }
  assert.equal(calls[1].options.method, "PATCH");
  assert.deepEqual(JSON.parse(calls[1].options.body), body);
});
test("protected gallery password stays in a private header and out of URLs and bodies", async () => {
  const calls = [];
  const api = createClientGalleryApi("https://api.example.invalid", async (url, options) => {
    calls.push({ url, options });
    return ok(url.endsWith("/selection") ? { ...snapshot().selection, version: 2 } : snapshot());
  });
  const password = "family-album-2026";
  await api.get(shareId, token, undefined, password);
  await api.save(shareId, token, { photoIds: [], baseVersion: 1, galleryVersion: 8, requestId: "protected-save" }, undefined, password);
  for (const { url, options } of calls) {
    assert.equal(options.headers["X-Gallery-Password"], password);
    assert.equal(url.includes(password), false);
    assert.equal(options.body?.includes(password) || false, false);
    assert.equal(options.credentials, "omit");
  }
});
test("invalid or missing gallery credentials never issue a request", async () => {
  let calls = 0;
  const api = createClientGalleryApi(
    "https://api.example.invalid",
    async () => {
      calls++;
      return ok(snapshot());
    },
  );
  for (const [id, value] of [
    [shareId, ""],
    [shareId, "javascript:bad"],
    ["../admin", token],
  ])
    await assert.rejects(
      api.get(id, value),
      (error) => error instanceof ApiError && error.status === 403,
    );
  assert.equal(calls, 0);
});
test("malformed successful responses are uncertain, not successful writes", async () => {
  const api = createClientGalleryApi(
    "https://api.example.invalid",
    async () => new Response("broken", { status: 200 }),
  );
  await assert.rejects(
    api.submit(shareId, token, {}),
    (error) => error.status === 200 && error.code === "INVALID_RESPONSE",
  );
});
test("private gallery responses reject foreign selections and unsafe preview schemes", () => {
  const data = snapshot();
  assert.equal(validateClientGallery(data, shareId), data);
  for (const url of [
    "javascript:alert(1)",
    "data:image/svg+xml,bad",
    "https://user:secret@example.invalid/p",
    "http://external.invalid/p",
  ])
    assert.equal(safePreviewUrl(url), false);
  assert.equal(safePreviewUrl("http://localhost:4127/preview"), true);
  const foreign = snapshot();
  foreign.selection.photoIds = ["55555555-5555-4555-8555-555555555555"];
  assert.throws(
    () => validateClientGallery(foreign, shareId),
    (error) => error.code === "INVALID_RESPONSE",
  );
  const unsafe = snapshot();
  unsafe.photos[0].previewUrl = "javascript:bad";
  assert.throws(
    () => validateClientGallery(unsafe, shareId),
    (error) => error.code === "INVALID_RESPONSE",
  );
  assert.throws(
    () => validateSelection({ ...data.selection, shareId: first }, shareId),
    (error) => error.code === "INVALID_RESPONSE",
  );
});
function fixture(failure) {
  const writes = [];
  let sequence = 0,
    failed = false;
  const client = {
    async save(id, secret, body) {
      writes.push({ kind: "save", id, secret, body: plain(body) });
      if (failure === "save" && !failed) {
        failed = true;
        throw new ApiError("Lost save", 503);
      }
      return {
        ...snapshot().selection,
        photoIds: [...body.photoIds],
        version: body.baseVersion + 1,
      };
    },
    async submit(id, secret, body) {
      writes.push({ kind: "submit", id, secret, body: plain(body) });
      if (["submit", "unreadable"].includes(failure) && !failed) {
        failed = true;
        throw new ApiError("Lost submit", failure === "unreadable" ? 200 : 503);
      }
      return {
        ...snapshot().selection,
        photoIds: [first],
        version: body.baseVersion + 1,
        status: "SUBMITTED",
        submittedAt: "2026-11-03T10:00:00Z",
      };
    },
  };
  return {
    writes,
    workflow: createSelectionWorkflow(client, () => `stable-${++sequence}`),
  };
}
test("final submission saves unsaved choices first and uses the acknowledged selection revision", async () => {
  const { writes, workflow } = fixture();
  const result = await workflow.run("submit", shareId, token, snapshot(), [
    first,
  ]);
  assert.equal(result.status, "SUBMITTED");
  assert.equal(writes.length, 2);
  assert.equal(writes[0].body.baseVersion, 1);
  assert.equal(writes[1].body.baseVersion, 2);
  assert.equal(writes[0].body.galleryVersion, 8);
  assert.equal(writes[1].body.galleryVersion, 8);
  assert.notEqual(writes[0].body.requestId, writes[1].body.requestId);
});
test("draft save never submits and unchanged drafts need no write", async () => {
  const { writes, workflow } = fixture();
  await workflow.run("save", shareId, token, snapshot(), []);
  assert.equal(writes.length, 0);
  await workflow.run("save", shareId, token, snapshot(), [first]);
  assert.equal(writes.length, 1);
  assert.equal(writes[0].kind, "save");
});
for (const failure of ["save", "submit", "unreadable"])
  test(`uncertain ${failure} reuses the exact request without another acknowledged save`, async () => {
    const { writes, workflow } = fixture(failure);
    await assert.rejects(
      workflow.run("submit", shareId, token, snapshot(), [first]),
    );
    const result = await workflow.run("submit", shareId, token, snapshot(), [
      first,
    ]);
    assert.equal(result.status, "SUBMITTED");
    const repeated = writes.filter(
      (write) => write.kind === (failure === "save" ? "save" : "submit"),
    );
    assert.equal(repeated.length, 2);
    assert.deepEqual(repeated[0], repeated[1]);
    if (failure !== "save")
      assert.equal(writes.filter((write) => write.kind === "save").length, 1);
  });
test("changing choices cannot replace an uncertain final submission", async () => {
  const { writes, workflow } = fixture("submit");
  await assert.rejects(
    workflow.run("submit", shareId, token, snapshot(), [first]),
  );
  await assert.rejects(
    workflow.run("submit", shareId, token, snapshot(), [second]),
    (error) => error.code === "PENDING_SELECTION_WRITE",
  );
  await workflow.run("submit", shareId, token, snapshot(), [first]);
  assert.deepEqual(
    writes.at(-1),
    writes.find((write) => write.kind === "submit"),
  );
});
test("abort after draft save cannot start final submission", async () => {
  const controller = new AbortController();
  let submissions = 0;
  const workflow = createSelectionWorkflow(
    {
      async save() {
        controller.abort();
        return { ...snapshot().selection, photoIds: [first], version: 2 };
      },
      async submit() {
        submissions++;
        throw new Error("Should not submit");
      },
    },
    () => "request",
  );
  await assert.rejects(
    workflow.run(
      "submit",
      shareId,
      token,
      snapshot(),
      [first],
      controller.signal,
    ),
  );
  assert.equal(submissions, 0);
});
test("submitted, empty-final and foreign-photo selections cannot mutate", async () => {
  const { writes, workflow } = fixture();
  const data = snapshot();
  data.selection.status = "SUBMITTED";
  await assert.rejects(
    workflow.run("save", shareId, token, data, [first]),
    (error) => error.code === "SELECTION_SUBMITTED",
  );
  await assert.rejects(
    workflow.run("submit", shareId, token, snapshot(), []),
    (error) => error.code === "EMPTY_SELECTION",
  );
  await assert.rejects(
    workflow.run("save", shareId, token, snapshot(), [shareId]),
    (error) => error.code === "INVALID_PHOTO_SELECTION",
  );
  assert.equal(writes.length, 0);
});
test("an explicit version conflict permits only a fresh operation after reviewed data", async () => {
  const writes = [];
  let fail = true;
  const workflow = createSelectionWorkflow(
    {
      async save(id, secret, body) {
        writes.push(plain(body));
        if (fail) {
          fail = false;
          throw new ApiError("Refresh", 409, "VERSION_CONFLICT");
        }
        return {
          ...snapshot().selection,
          version: body.baseVersion + 1,
          photoIds: [first],
        };
      },
      async submit() {
        throw new Error("Not submitting");
      },
    },
    () => `new-${writes.length}`,
  );
  await assert.rejects(
    workflow.run("save", shareId, token, snapshot(), [first]),
  );
  const fresh = snapshot();
  fresh.selection.version = 7;
  await workflow.run("save", shareId, token, fresh, [first]);
  assert.equal(writes[1].baseVersion, 7);
  assert.notEqual(writes[0].requestId, writes[1].requestId);
});
test("selection comparisons are order independent", () => {
  assert.equal(samePhotoIds([second, first], [first, second]), true);
  assert.equal(samePhotoIds([first], [second]), false);
});
test("client pages retain DM Sans, explicit final confirmation and session-free private chrome", () => {
  const file = (name) =>
    readFileSync(new URL("../" + name, import.meta.url), "utf8");
  assert.match(
    file("src/features/client-gallery/ClientGalleryPage.tsx"),
    /Submit final selection/,
  );
  assert.match(
    file("src/features/client-gallery/client-gallery.module.css"),
    /var\(--font-sans\)/,
  );
  assert.match(file("src/app/(guest)/g/[shareId]/page.tsx"), /referrer: "no-referrer"/);
  assert.match(
    file("src/app/(guest)/g/[shareId]/page.tsx"),
    /dynamic = "force-dynamic"/,
  );
  assert.match(file("next.config.ts"), /source: "\/g\/:path\*"/);
  const styles = file("src/features/client-gallery/client-gallery.module.css");
  assert.match(styles, /\.bottom p > span/);
  assert.doesNotMatch(styles, /\.bottom span\s*\{/);
  assert.doesNotMatch(file("src/app/layout.tsx"), /SessionProvider|StudioShell/);
  assert.match(file("src/app/(customer)/layout.tsx"), /SessionProvider/);
  assert.doesNotMatch(file("src/app/(guest)/g/[shareId]/page.tsx"), /SessionProvider|StudioShell/);
  assert.doesNotMatch(
    file("src/features/client-gallery/ClientGalleryPage.tsx"),
    /localStorage|sessionStorage|indexedDB/,
  );
});
