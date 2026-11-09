import assert from "node:assert/strict";

export const fixtureBusinessId = "11111111-1111-4111-8111-111111111111";
export const secondBusinessId = "22222222-2222-4222-8222-222222222222";
export const policy = {
  termsVersion: "photographer-onboarding-2026-11-02",
  privacyVersion: "privacy2026-09-02",
  termsUrl: "/business/terms",
  privacyUrl: "/privacy-policy",
};
export const completeProfile = {
  displayName: "Fixture photography",
  contactName: "Fixture Owner",
  email: "owner@example.invalid",
  phone: "+919876543210",
  billingName: "Fixture Photography",
  billingAddress: {
    line1: "10 Fixture Road",
    line2: "",
    city: "Pune",
    state: "Maharashtra",
    pincode: "411001",
    country: "IN",
  },
  gstRegistered: false,
  gstin: "",
  version: 1,
};
const summary = (businessId, displayName, status = "PENDING_SETUP") => ({
  businessId,
  displayName,
  type: "PHOTOGRAPHER",
  role: "OWNER",
  status,
  version: 1,
});
export function createBusinessFixture() {
  const first = {
    business: summary(fixtureBusinessId, completeProfile.displayName),
    profile: {
      ...structuredClone(completeProfile),
      billingName: "",
      billingAddress: {
        ...completeProfile.billingAddress,
        line1: "",
        pincode: "",
      },
    },
  };
  const second = {
    business: summary(secondBusinessId, "Second fixture business", "ACTIVE"),
    profile: {
      ...structuredClone(completeProfile),
      displayName: "Second fixture business",
      email: "second@example.invalid",
    },
  };
  return {
    session: "ready",
    accountId: "fixture-owner",
    contexts: new Map([
      [fixtureBusinessId, first],
      [secondBusinessId, second],
    ]),
    members: new Map([
      ["fixture-owner", [fixtureBusinessId]],
      ["other-owner", [secondBusinessId]],
    ]),
    application: null,
    failMe: false,
    denyProfile: false,
    fieldError: false,
    interrupt: null,
    mutationGate: null,
    ledger: new Map(),
    mutations: [],
    calls: [],
  };
}
export function applicationFixture(status) {
  return {
    id: "33333333-3333-4333-8333-333333333333",
    version: 1,
    status,
    studioName: "Fixture application",
    contactName: "Fixture Owner",
    email: "owner@example.invalid",
    city: "Pune",
    state: "Maharashtra",
    portfolioUrl: "",
    expectedMonthlyAlbums: null,
    phone: "+919876543210",
    reviewNote:
      status === "CHANGES_REQUESTED" ? "Confirm your studio name." : null,
    reviewedAt: null,
    submittedAt: null,
    createdAt: "2026-11-02T00:00:00.000Z",
    updatedAt: "2026-11-02T00:00:00.000Z",
    businessId: null,
    business: null,
    history: [],
  };
}
export async function handleBusinessFixture(req, res, state) {
  const send = (data, status = 200) => {
    res.statusCode = status;
    res.end(JSON.stringify({ success: true, data }));
  };
  const fail = (status, code, error, data) => {
    res.statusCode = status;
    res.end(JSON.stringify({ success: false, code, error, data }));
  };
  state.calls.push(req.url);
  if (req.url === "/api/auth/csrf-token")
    return send({ csrfToken: "fixture-csrf" });
  if (req.url.startsWith("/api/auth/")) {
    if (req.url === "/api/auth/me" && state.session === "ready")
      return send({
        id: state.accountId,
        name:
          state.accountId === "fixture-owner" ? "Fixture Owner" : "Other Owner",
      });
    return fail(
      state.session === "unavailable" ? 503 : 401,
      "FIXTURE_SESSION",
      "Fixture account unavailable",
    );
  }
  if (
    req.url.startsWith("/api/studio/projects") &&
    req.method === "GET" &&
    state.session === "ready"
  )
    return send({ items: [], nextCursor: null });
  if (!req.url.startsWith("/api/v1/business/"))
    return fail(404, "FIXTURE_NOT_FOUND", "No fixture for this route");
  if (state.session !== "ready")
    return fail(401, "UNAUTHORIZED", "Sign in again");
  const ids = state.members.get(state.accountId) || [];
  if (req.url === "/api/v1/business/me")
    return state.failMe
      ? fail(503, "FIXTURE_UNAVAILABLE", "Business service unavailable")
      : send({
          businesses: ids.map((id) => state.contexts.get(id).business),
          application: state.application,
          policy,
        });
  const [, , , , id, endpoint] = req.url.split("/");
  const context = state.contexts.get(id);
  if (!ids.includes(id) || !context)
    return fail(
      404,
      "BUSINESS_NOT_FOUND",
      "Business unavailable to this account",
    );
  if (state.denyProfile || context.business.status === "SUSPENDED")
    return fail(403, "BUSINESS_ACCESS_DENIED", "Business access denied");
  if (req.method === "GET" && endpoint === "photographer-profile")
    return send(context);
  assert.equal(req.headers["x-csrf-token"], "fixture-csrf");
  let raw = "";
  for await (const chunk of req) raw += chunk;
  const body = JSON.parse(raw);
  assert.match(body.requestId, /^[\da-f-]{36}$/i);
  const key = state.accountId + id + endpoint + body.requestId;
  state.mutations.push({ id, endpoint, body: structuredClone(body) });
  if (state.mutationGate) await state.mutationGate;
  if (state.ledger.has(key)) {
    const previous = state.ledger.get(key);
    assert.deepEqual(
      body,
      previous.body,
      "A retry must use the exact same payload",
    );
    return send(previous.result);
  }
  if (endpoint === "photographer-profile" && req.method === "PATCH") {
    assert.deepEqual(
      Object.keys(body).sort(),
      [
        ...Object.keys(completeProfile).filter((key) => key !== "version"),
        "baseVersion",
        "requestId",
      ].sort(),
    );
    assert.equal(body.billingAddress.country, "IN");
    if (body.baseVersion !== context.profile.version)
      return fail(
        409,
        "BUSINESS_VERSION_CONFLICT",
        "The profile changed in another session.",
      );
    if (state.fieldError) {
      state.fieldError = false;
      return fail(422, "VALIDATION_ERROR", "Check the email address.", {
        fieldErrors: { email: ["Use your business email address."] },
      });
    }
    const { baseVersion, ...fields } = body;
    delete fields.requestId;
    context.profile = { ...fields, version: baseVersion + 1 };
    context.business = {
      ...context.business,
      displayName: fields.displayName,
      version: context.business.version + 1,
    };
  } else if (endpoint === "activate" && req.method === "POST") {
    assert.deepEqual(Object.keys(body).sort(), ["baseVersion", "requestId"]);
    if (body.baseVersion !== context.business.version)
      return fail(
        409,
        "BUSINESS_VERSION_CONFLICT",
        "The business changed in another session.",
      );
    if (
      !context.profile.billingName ||
      !context.profile.billingAddress.line1 ||
      !/^[1-9]\d{5}$/.test(context.profile.billingAddress.pincode)
    )
      return fail(
        422,
        "VALIDATION_ERROR",
        "Complete billing information first.",
      );
    context.business = {
      ...context.business,
      status: "ACTIVE",
      version: context.business.version + 1,
    };
  } else
    return fail(
      404,
      "FIXTURE_NOT_FOUND",
      "Unsupported business fixture endpoint",
    );
  const result = structuredClone(
    endpoint === "activate" ? context.business : context,
  );
  state.ledger.set(key, { body, result });
  if (state.interrupt === endpoint) {
    state.interrupt = null;
    return fail(
      503,
      "RESPONSE_INTERRUPTED",
      "The response was interrupted after saving. Retry safely.",
    );
  }
  return send(result);
}
