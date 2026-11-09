import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import test from "node:test";
import ts from "typescript";
function load(file, dependencies = {}, env = "test") {
  const source = readFileSync(new URL("../" + file, import.meta.url), "utf8");
  const exports = {};
  vm.runInNewContext(
    ts.transpileModule(source, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    }).outputText,
    {
      exports,
      require: (name) => dependencies[name],
      URL,
      URLSearchParams,
      AbortSignal,
      Uint8Array,
      crypto,
      process: { env: { NODE_ENV: env } },
    },
  );
  return exports;
}
const helpers = load("src/features/galleries/helpers.ts");
const photo = (status) => ({ id: crypto.randomUUID(), status });
test("gallery metadata requires real nonempty bounded title and client", () => {
  assert.equal(helpers.validateGalleryFields(" Wedding ", " Client "), "");
  assert.match(helpers.validateGalleryFields("  ", "Client"), /title/);
  assert.match(helpers.validateGalleryFields("Title", " "), /client/);
  assert.match(helpers.validateGalleryFields("x".repeat(201), "Client"), /200/);
});
test("metadata polling never silently rebases edited fields over another owner's changes", () => {
  const baseline = { title: "Original", clientName: "Client", version: 2 };
  assert.equal(
    helpers.metadataBaseVersion(baseline, { ...baseline, version: 5 }),
    5,
    "Photo-only version changes can be used without overwriting metadata",
  );
  assert.equal(
    helpers.metadataBaseVersion(baseline, {
      ...baseline,
      title: "External change",
      version: 5,
    }),
    2,
    "Metadata changes retain the baseline and trigger version conflict review",
  );
  assert.equal(
    helpers.metadataBaseVersion(baseline, {
      ...baseline,
      clientName: "Other client",
      version: 5,
    }),
    2,
  );
});
test("gallery file validation allows only nonempty JPEG PNG WebP up to 15 MB", () => {
  for (const type of ["image/jpeg", "image/png", "image/webp"])
    assert.equal(
      helpers.validateGalleryFile({
        name: "fixture",
        type,
        size: 15 * 1024 * 1024,
      }),
      "",
    );
  for (const type of ["image/gif", "text/plain", "", "image/svg+xml"])
    assert.match(
      helpers.validateGalleryFile({ name: "bad", type, size: 20 }),
      /JPEG/,
    );
  for (const size of [0, 15 * 1024 * 1024 + 1])
    assert.match(
      helpers.validateGalleryFile({ name: "bad", type: "image/jpeg", size }),
      /15 MB/,
    );
  assert.equal(helpers.MAX_GALLERY_PHOTOS, 500);
});
test("publication requires a draft with nonempty all-ready eligible photos", () => {
  const detail = (status, photos) => ({ gallery: { status }, photos });
  assert.equal(helpers.canPublish(detail("DRAFT", [])), false);
  assert.equal(helpers.canPublish(detail("DRAFT", [photo("READY")])), true);
  for (const state of ["UPLOADING", "PROCESSING", "FAILED"])
    assert.equal(
      helpers.canPublish(detail("DRAFT", [photo("READY"), photo(state)])),
      false,
    );
  for (const status of ["LIVE", "CLOSED"])
    assert.equal(helpers.canPublish(detail(status, [photo("READY")])), false);
  assert.equal(
    helpers.canPublish(
      detail(
        "DRAFT",
        Array.from({ length: 501 }, () => photo("READY")),
      ),
    ),
    false,
  );
  assert.equal(
    helpers.canPublish(detail("DRAFT", [photo("CANCELLED")])),
    false,
  );
});
test("selection filters use server photo IDs without confusing draft and final", () => {
  const selections = [
    { shareId: "draft-share", status: "DRAFT", photoIds: ["p1"] },
    { shareId: "final-share", status: "SUBMITTED", photoIds: ["p1", "p2"] },
  ];
  assert.deepEqual([...helpers.selectedPhotoIds(selections)].sort(), [
    "p1",
    "p2",
  ]);
  assert.deepEqual(
    [...helpers.selectedPhotoIds(selections, "draft-share")],
    ["p1"],
  );
  assert.deepEqual([...helpers.selectedPhotoIds(selections, "missing")], []);
});
test("private links contain exactly 32 secure random bytes only in fragment", () => {
  let count = 0;
  const token = helpers.privateShareToken({
    getRandomValues: (bytes) => {
      count = bytes.length;
      bytes.fill(10);
      return bytes;
    },
  });
  assert.equal(count, 32);
  assert.equal(token, "0a".repeat(32));
  const url = new URL(
    helpers.privateShareUrl("https://studio.example.invalid", "share/a", token),
  );
  assert.equal(url.pathname, "/g/share%2Fa");
  assert.equal(url.search, "");
  assert.equal(url.hash, "#" + token);
  assert.throws(() =>
    helpers.privateShareUrl(
      "https://user:secret@example.invalid",
      "share",
      token,
    ),
  );
  assert.throws(() =>
    helpers.privateShareUrl("http://example.invalid", "share", token),
  );
  assert.throws(() =>
    helpers.privateShareUrl("https://studio.example.invalid", "share", "weak"),
  );
});
test("controlled previews reject original URLs and unsafe protocols", () => {
  for (const value of [
    null,
    "garbage",
    "javascript:alert(1)",
    "data:image/png;base64,x",
    "https://u:p@example.invalid/preview",
    "https://cdn.example.invalid/originals/photo.jpg",
    "https://cdn.example.invalid/original.jpg",
    "https://cdn.example.invalid/preview.jpg#secret",
  ])
    assert.equal(helpers.controlledImageUrl(value), null);
  assert.equal(
    helpers.controlledImageUrl(
      "https://cdn.example.invalid/preview/photo.webp",
    ),
    "https://cdn.example.invalid/preview/photo.webp",
  );
  const production = load(
    "src/features/galleries/helpers.ts",
    {},
    "production",
  );
  assert.equal(
    production.controlledImageUrl("http://localhost:4000/preview"),
    null,
  );
  assert.equal(
    helpers.privateUploadUrl(
      "https://storage.example.invalid/originals/photo.jpg?signature=fixture",
    ),
    "https://storage.example.invalid/originals/photo.jpg?signature=fixture",
  );
});
test("owner API keeps filters and all writes in business gallery namespace", async () => {
  const calls = [];
  const api = {
    get: async (path, options) => {
      calls.push({ path, options });
      return {};
    },
    request: async (path, options) => {
      calls.push({ path, options });
      return { data: {} };
    },
  };
  const client = load("src/features/galleries/api.ts", {
    "@/lib/api-client": { api },
  }).createGalleryApi("business/one");
  const signal = new AbortController().signal;
  await client.list(
    { page: 2, limit: 20, status: "DRAFT", search: "A & B" },
    signal,
  );
  assert.equal(
    calls[0].path,
    "/api/v1/business/business%2Fone/galleries?page=2&limit=20&status=DRAFT&search=A+%26+B",
  );
  const body = Object.freeze({ baseVersion: 4, requestId: "fixture-request" });
  await client.update("gallery/one", body, signal);
  await client.status("gallery/one", body, signal);
  await client.removePhoto("gallery/one", "photo/one", body, signal);
  await client.share("gallery/one", body, signal);
  await client.revoke("gallery/one", body, signal);
  await client.upload("gallery/one", body, signal);
  await client.complete("gallery/one", "photo/one", body, signal);
  assert.deepEqual(
    calls.slice(1).map((call) => call.options.method),
    ["PATCH", "POST", "DELETE", "POST", "DELETE", "POST", "POST"],
  );
  for (const call of calls.slice(1)) {
    assert.ok(
      call.path.startsWith(
        "/api/v1/business/business%2Fone/galleries/gallery%2Fone",
      ),
    );
    assert.equal(call.options.body, body);
    assert.ok(call.options.signal instanceof AbortSignal);
  }
  assert.equal(
    calls.some((call) => call.path.includes("/studio/projects")),
    false,
  );
});
test("gallery API propagates scope cancellation to versioned delete and upload", async () => {
  const calls = [];
  const client = load("src/features/galleries/api.ts", {
    "@/lib/api-client": {
      api: {
        request: async (path, options) => {
          calls.push(options);
          return { data: {} };
        },
      },
    },
  }).createGalleryApi("business");
  const scope = new AbortController();
  await client.removePhoto("gallery", "photo", {}, scope.signal);
  await client.upload("gallery", {}, scope.signal);
  scope.abort();
  assert.equal(calls[0].signal.aborted, true);
  assert.equal(calls[1].signal.aborted, true);
});
