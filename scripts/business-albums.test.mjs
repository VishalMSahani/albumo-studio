import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import test from "node:test";
import ts from "typescript";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
class ApiError extends Error {
  constructor(message, status = 0, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
function load(name) {
  const file = path.join(root, "src/features/business-albums", name);
  const moduleRecord = { exports: {} };
  const output = ts.transpileModule(readFileSync(file, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  vm.runInNewContext(
    output,
    {
      module: moduleRecord,
      exports: moduleRecord.exports,
      require: (name) => {
        assert.equal(name, "@/lib/api-client");
        return { api: {}, ApiError };
      },
      URLSearchParams,
      AbortSignal,
      structuredClone,
    },
    { filename: file },
  );
  return moduleRecord.exports;
}
const { createAlbumWorkflow, photoLibraryPage, PHOTO_LIBRARY_PAGE_SIZE } =
  load("workflow.ts");
const { createBusinessAlbumApi, validateAlbum, albumHref } = load("api.ts");
const businessId = "11111111-1111-4111-8111-111111111111";
const galleryId = "22222222-2222-4222-8222-222222222222";
const shareId = "33333333-3333-4333-8333-333333333333";
const albumId = "44444444-4444-4444-8444-444444444444";
const request = () => ({
  requestId: "55555555-5555-4555-8555-555555555555",
  title: "Client album",
  occasion: "CELEBRATION",
  selection: {
    productId: "album-20",
    choices: { binding: "fixed", optional: "" },
    quantity: 1,
    personalText: "Cover words",
  },
  source: { galleryId, shareId, selectionVersion: 3 },
});
const album = () => ({
  id: albumId,
  businessId,
  revision: 1,
  title: "Client album",
  configuration: { pageCount: 20 },
  source: {
    galleryId,
    shareId,
    selectionVersion: 3,
    photoCount: 120,
    clientName: "Test client",
    galleryTitle: "Test gallery",
  },
});

test("uncertain album creation reuses its exact immutable request and acknowledged album", async () => {
  const calls = [];
  const workflow = createAlbumWorkflow({
    async create(body) {
      calls.push(structuredClone(body));
      if (calls.length === 1) throw new ApiError("Lost response", 503);
      return album();
    },
  });
  const body = request();
  await assert.rejects(workflow.run(body), /Lost response/);
  body.title = "Edited outside the workflow";
  body.selection.choices.binding = "different";
  assert.equal(workflow.hasPending(), true);
  assert.equal((await workflow.run()).id, albumId);
  assert.deepEqual(calls[1], calls[0]);
  assert.equal(calls[1].selection.choices.binding, "fixed");
  assert.equal(workflow.hasPending(), false);
});
test("changed album payload cannot replace an uncertain creation", async () => {
  const workflow = createAlbumWorkflow({
    async create() {
      throw new ApiError("Unconfirmed", 0);
    },
  });
  await assert.rejects(workflow.run(request()));
  await assert.rejects(
    workflow.run({ ...request(), title: "Replacement" }),
    /original album request/,
  );
});
test("malformed success remains retryable but explicit version conflict requires review", async () => {
  for (const status of [200, 409, 422]) {
    const workflow = createAlbumWorkflow({
      async create() {
        throw new ApiError("Rejected", status);
      },
    });
    await assert.rejects(workflow.run(request()));
    assert.equal(workflow.hasPending(), status === 200);
  }
});
test("aborted or concurrent requests cannot create a replacement album", async () => {
  const controller = new AbortController();
  controller.abort(new Error("Unmounted"));
  let calls = 0,
    release;
  const workflow = createAlbumWorkflow({
    async create() {
      calls++;
      await new Promise((resolve) => {
        release = resolve;
      });
      return album();
    },
  });
  await assert.rejects(workflow.run(request(), controller.signal), /Unmounted/);
  assert.equal(calls, 0);
  const first = workflow.run(request());
  await assert.rejects(workflow.run(request()), /already in progress/);
  release();
  await first;
  assert.equal(calls, 1);
});
test("500-photo editing libraries mount at most 24 matches and clamp stale pages", () => {
  const photos = Array.from({ length: 500 }, (_, index) => ({
    id: String(index),
    filename: `Wedding ${index}.jpg`,
  }));
  const used = new Set(["0", "1"]);
  assert.equal(PHOTO_LIBRARY_PAGE_SIZE, 24);
  const first = photoLibraryPage(photos, "", false, used, 0);
  assert.equal(first.items.length, 24);
  assert.equal(first.pages, 21);
  const last = photoLibraryPage(photos, "", false, used, 999);
  assert.equal(last.page, 20);
  assert.equal(last.items.length, 20);
  const unused = photoLibraryPage(photos, "WEDDING", true, used, 0);
  assert.equal(unused.total, 498);
  assert.equal(unused.items[0].id, "2");
  const empty = photoLibraryPage(photos, "missing", false, used, 99);
  assert.equal(empty.total, 0);
  assert.equal(empty.page, 0);
  assert.equal(empty.pages, 1);
});
test("business album transport uses bounded tenant lists, metadata-only context, scope cancellation and versioned archive", async () => {
  const calls = [];
  const transport = {
    async get(url, options) {
      calls.push({ url, options });
      if (url.includes("selection-context"))
        return {
          gallery: { id: galleryId, businessId },
          selection: {
            shareId,
            version: 3,
            photoIds: [albumId],
            status: "SUBMITTED",
          },
        };
      return { items: [album()], nextCursor: null };
    },
    async request(url, options) {
      calls.push({ url, options });
      return { data: album() };
    },
  };
  const client = createBusinessAlbumApi(businessId, transport);
  const scope = new AbortController();
  await client.list({ galleryId, shareId }, scope.signal);
  await client.selectionContext(galleryId, shareId, scope.signal);
  await client.create(request(), scope.signal);
  await client.archive(album(), true, scope.signal);
  assert.ok(
    calls.every((call) =>
      call.url.startsWith(`/api/v1/business/${businessId}/albums`),
    ),
  );
  assert.match(calls[0].url, /limit=12/);
  assert.match(calls[1].url, /selection-context/);
  assert.equal(calls[2].options.body.selection.personalText, "Cover words");
  assert.equal(calls[3].options.method, "PATCH");
  assert.equal(calls[3].options.body.baseRevision, 1);
  assert.equal(calls[3].options.body.archived, true);
  scope.abort();
  assert.equal(calls[2].options.signal.aborted, true);
  assert.equal(calls[3].options.signal.aborted, true);
});
test("foreign or malformed album responses cannot acknowledge creation", async () => {
  assert.throws(
    () => validateAlbum({ ...album(), businessId: galleryId }, businessId),
    /could not be confirmed/,
  );
  const client = createBusinessAlbumApi(businessId, {
    async request() {
      return {
        data: { ...album(), source: { ...album().source, shareId: galleryId } },
      };
    },
  });
  await assert.rejects(client.create(request()), /chosen client selection/);
  assert.equal(
    albumHref(albumId, businessId, true),
    `/business/albums/${albumId}/edit?businessId=${businessId}&preview=1`,
  );
});
test("business mode has no upload, customer checkout or proof-approval path and preserves independent preview chrome", () => {
  const designer = readFileSync(
    path.join(root, "src/features/design/AlbumDesigner.tsx"),
    "utf8",
  );
  const checks = readFileSync(
    path.join(root, "src/features/design/PrintChecks.tsx"),
    "utf8",
  );
  const styles = readFileSync(
    path.join(root, "src/app/(business)/business-albums.css"),
    "utf8",
  );
  assert.match(designer, /preview && !businessId/);
  assert.match(
    designer,
    /!businessId &&\s*\(?\s*<details className="library-upload"/,
  );
  assert.match(designer, /\/api\/v1\/business\//);
  assert.match(checks, /if \(\s*businessId \|\|\s*!report/);
  assert.doesNotMatch(styles, /\.album-canvas\s*\{/);
});
