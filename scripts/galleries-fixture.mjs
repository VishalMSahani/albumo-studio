import assert from "node:assert/strict";
import {
  createBusinessFixture,
  handleBusinessFixture,
  fixtureBusinessId,
  secondBusinessId,
} from "./business-fixture.mjs";
export { fixtureBusinessId, secondBusinessId };
export const fixtureGalleryId = "44444444-4444-4444-8444-444444444444";
export function galleryFixture(
  id = fixtureGalleryId,
  businessId = fixtureBusinessId,
  title = "Fixture gallery",
) {
  return {
    gallery: {
      id,
      businessId,
      title,
      clientName: "Fixture Client",
      status: "DRAFT",
      version: 1,
      photoCount: 0,
      readyPhotoCount: 0,
      createdAt: "2026-11-03T00:00:00.000Z",
      updatedAt: "2026-11-03T00:00:00.000Z",
    },
    photos: [],
    share: null,
    selections: [],
  };
}
export function createGalleryFixture() {
  const state = createBusinessFixture();
  state.contexts.get(fixtureBusinessId).business.status = "ACTIVE";
  return Object.assign(state, {
    galleries: new Map([[fixtureGalleryId, galleryFixture()]]),
    galleryLedger: new Map(),
    galleryCalls: [],
    galleryInterrupt: null,
    galleryGate: null,
    putGate: null,
    putCalls: [],
    denyGallery: false,
    photoSeq: 0,
    shareSeq: 0,
    origin: "",
  });
}
export function readyGalleryPhotos(state, id) {
  const detail = state.galleries.get(id);
  for (const photo of detail.photos)
    if (photo.status === "PROCESSING") {
      photo.status = "READY";
      photo.width = 800;
      photo.height = 600;
      photo.previewUrl = `${state.origin}/fixture-preview/${photo.id}.svg`;
    }
  detail.gallery.readyPhotoCount = detail.photos.filter(
    (photo) => photo.status === "READY",
  ).length;
  detail.gallery.version++;
}
export async function handleGalleryFixture(req, res, state) {
  const send = (data, status = 200) => {
    res.statusCode = status;
    res.end(JSON.stringify({ success: true, data }));
  };
  const fail = (status, error) => {
    res.statusCode = status;
    res.end(
      JSON.stringify({ success: false, error, code: "FIXTURE_GALLERY_ERROR" }),
    );
  };
  const url = new URL(req.url, "http://fixture.invalid");
  if (url.pathname.startsWith("/fixture-preview/")) {
    res.setHeader("Content-Type", "image/svg+xml");
    return res.end(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600"><rect width="800" height="600" fill="#e7e5e1"/><path d="M0 600 250 220 460 600M300 600 600 170 800 600" fill="#c7c3bb"/><text x="40" y="70" font-family="sans-serif" font-size="30" fill="#4b4740">Fixture preview</text></svg>',
    );
  }
  if (url.pathname.startsWith("/fixture-upload/") && req.method === "PUT") {
    let size = 0;
    for await (const chunk of req) size += chunk.length;
    state.putCalls.push({
      path: url.pathname,
      size,
      cookie: req.headers.cookie,
      referrer: req.headers.referer,
    });
    if (state.putGate) await state.putGate;
    res.statusCode = 200;
    return res.end("");
  }
  const match = url.pathname.match(
    /^\/api\/v1\/business\/([^/]+)\/galleries(?:\/([^/]+))?(.*)$/,
  );
  if (!match) return handleBusinessFixture(req, res, state);
  const [, businessId, galleryId, tail] = match;
  if (state.session !== "ready") return fail(401, "Sign in again");
  if (!state.members.get(state.accountId)?.includes(businessId))
    return fail(404, "Business not available");
  if (
    state.denyGallery ||
    state.contexts.get(businessId)?.business.status !== "ACTIVE"
  )
    return fail(403, "Active owner access is required");
  state.calls.push(req.url);
  if (!galleryId && req.method === "GET") {
    const page = Math.max(1, Number(url.searchParams.get("page") || 1)),
      limit = Number(url.searchParams.get("limit") || 20);
    const search = (url.searchParams.get("search") || "").toLowerCase(),
      status = url.searchParams.get("status");
    const rows = [...state.galleries.values()]
      .map((detail) => detail.gallery)
      .filter(
        (row) =>
          row.businessId === businessId &&
          (!status || row.status === status) &&
          (!search ||
            (row.title + " " + row.clientName).toLowerCase().includes(search)),
      );
    return send({
      galleries: rows.slice((page - 1) * limit, page * limit),
      pagination: {
        page,
        limit,
        total: rows.length,
        totalPages: Math.ceil(rows.length / limit),
      },
    });
  }
  const detail = state.galleries.get(galleryId);
  if (galleryId && (!detail || detail.gallery.businessId !== businessId))
    return fail(404, "Gallery not available");
  if (req.method === "GET") return send(detail);
  assert.equal(req.headers["x-csrf-token"], "fixture-csrf");
  let raw = "";
  for await (const chunk of req) raw += chunk;
  const body = JSON.parse(raw);
  assert.match(body.requestId, /^[a-f0-9-]{36}$/i);
  const kind = !galleryId
    ? "create"
    : tail === "/status"
      ? "status"
      : tail === "/photos"
        ? "upload"
        : tail.endsWith("/complete")
          ? "complete"
          : tail === "/share"
            ? req.method === "DELETE"
              ? "revoke"
              : "share"
            : tail.startsWith("/photos/")
              ? "delete"
              : "update";
  state.galleryCalls.push({
    kind,
    method: req.method,
    path: url.pathname,
    body: structuredClone(body),
    accountId: state.accountId,
  });
  if (state.galleryGate?.kind === kind) await state.galleryGate.promise;
  const key = state.accountId + url.pathname + req.method + body.requestId;
  if (state.galleryLedger.has(key)) {
    const prior = state.galleryLedger.get(key);
    assert.deepEqual(body, prior.body, "Exact immutable retry required");
    return send(prior.result);
  }
  if (
    detail &&
    ["update", "status", "delete", "share", "revoke"].includes(kind) &&
    body.baseVersion !== detail.gallery.version
  )
    return fail(409, "The gallery changed; review its latest version");
  if (state.forceConflict === kind) {
    state.forceConflict = null;
    detail.gallery.version++;
    detail.gallery.title = "External saved title";
    return fail(409, "The gallery changed; review its latest version");
  }
  let result;
  if (kind === "create") {
    assert.deepEqual(Object.keys(body).sort(), [
      "clientName",
      "requestId",
      "title",
    ]);
    const id = crypto.randomUUID();
    result = galleryFixture(id, businessId, body.title);
    result.gallery.clientName = body.clientName;
    state.galleries.set(id, result);
  } else if (kind === "update") {
    if (detail.gallery.status !== "DRAFT")
      return fail(409, "Live photos and metadata are frozen");
    detail.gallery.title = body.title;
    detail.gallery.clientName = body.clientName;
    result = detail;
  } else if (kind === "status") {
    if (
      body.status === "LIVE" &&
      (detail.gallery.status !== "DRAFT" ||
        !detail.photos.length ||
        detail.photos.some((photo) => photo.status !== "READY"))
    )
      return fail(409, "All photos must be Ready before publishing");
    if (body.status === "CLOSED" && detail.gallery.status !== "LIVE")
      return fail(409, "Only a live gallery can close");
    detail.gallery.status = body.status;
    result = detail;
  } else if (kind === "upload") {
    if (detail.gallery.status !== "DRAFT")
      return fail(409, "Live photos are frozen");
    if (
      detail.photos.length >= 500 ||
      !["image/jpeg", "image/png", "image/webp"].includes(body.mimeType) ||
      body.byteSize <= 0 ||
      body.byteSize > 15 * 1024 * 1024
    )
      return fail(422, "Invalid gallery photo");
    const photo = {
      id: crypto.randomUUID(),
      filename: body.filename,
      status: "UPLOADING",
      width: null,
      height: null,
      previewUrl: null,
      errorCode: null,
      createdAt: "2026-11-03T00:00:00.000Z",
    };
    detail.photos.push(photo);
    detail.gallery.photoCount = detail.photos.length;
    result = {
      photo,
      uploadUrl: `${state.origin}/fixture-upload/${photo.id}`,
      headers: { "Content-Type": body.mimeType },
    };
  } else if (kind === "complete") {
    if (detail.gallery.status !== "DRAFT")
      return fail(409, "Live photos are frozen");
    const id = tail.split("/")[2];
    const photo = detail.photos.find((photo) => photo.id === id);
    if (!photo) return fail(404, "Photo unavailable");
    photo.status = "PROCESSING";
    result = photo;
  } else if (kind === "delete") {
    if (detail.gallery.status !== "DRAFT")
      return fail(409, "Live photos are frozen");
    const id = tail.split("/")[2];
    detail.photos = detail.photos.filter((photo) => photo.id !== id);
    detail.gallery.photoCount = detail.photos.length;
    detail.gallery.readyPhotoCount = detail.photos.filter(
      (photo) => photo.status === "READY",
    ).length;
    result = detail;
  } else if (kind === "share") {
    assert.match(body.token, /^[a-f0-9]{64}$/);
    assert.ok(
      Number.isInteger(body.expiresInDays) &&
        body.expiresInDays >= 1 &&
        body.expiresInDays <= 30,
    );
    if (detail.gallery.status !== "LIVE")
      return fail(409, "Only live galleries can be shared");
    detail.share = {
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
      expiresAt: new Date(
        Date.now() + body.expiresInDays * 86400000,
      ).toISOString(),
      revokedAt: null,
    };
    result = { gallery: detail.gallery, share: detail.share };
  } else if (kind === "revoke") {
    if (!detail.share || detail.gallery.status !== "LIVE")
      return fail(409, "No live share to revoke");
    detail.share.revokedAt = new Date().toISOString();
    result = detail;
  }
  if (detail) detail.gallery.version++;
  const stored = structuredClone(result);
  state.galleryLedger.set(key, { body: structuredClone(body), result: stored });
  if (state.galleryInterrupt?.kind === kind) {
    const mode = state.galleryInterrupt.mode;
    state.galleryInterrupt = null;
    if (mode === "unreadable") {
      res.statusCode = 200;
      res.setHeader("Content-Type", "text/plain");
      return res.end("fixture lost response");
    }
    return fail(503, "Fixture saved the request but lost the response");
  }
  return send(stored);
}
