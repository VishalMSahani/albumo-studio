import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import test from "node:test";
import ts from "typescript";

test("Studio source imports stay inside the standalone deployment", () => {
  const root = path.resolve(import.meta.dirname, "..");
  const files = ts.sys.readDirectory(path.join(root, "src"), [".ts", ".tsx", ".mts"]);
  assert.ok(files.length > 0);
  for (const file of files) {
    const { importedFiles } = ts.preProcessFile(readFileSync(file, "utf8"));
    for (const { fileName } of importedFiles) {
      if (!fileName.startsWith(".")) continue;
      const target = path.resolve(path.dirname(file), fileName);
      assert.ok(
        target.startsWith(root + path.sep),
        `${path.relative(root, file)} imports ${fileName} outside Studio`,
      );
    }
  }
});

function load(file, env = { NODE_ENV: "test" }) {
  const source = readFileSync(new URL("../" + file, import.meta.url), "utf8");
  const js = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  const exports = {};
  vm.runInNewContext(js, {
    exports,
    require: (name) =>
      load(
        name.startsWith("@/")
          ? "src/" + name.slice(2) + ".ts"
          : path.posix.join(path.posix.dirname(file), name + ".ts"),
        env,
      ),
    process: { env },
    fetch,
    Headers,
    AbortSignal,
    URL,
    URLSearchParams,
  });
  return exports;
}
const response = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json" },
  });
const ok = (data) => response({ success: true, data });

test("development uses the existing API and storefront, without secrets", () => {
  const { config } = load("src/lib/config.ts");
  assert.equal(config.apiOrigin, "http://localhost:4000");
  assert.equal(config.storefrontOrigin, "http://localhost:3000");
});
test("production requires explicit HTTPS origins", () => {
  assert.throws(
    () => load("src/lib/config.ts", { NODE_ENV: "production" }),
    /must be configured/,
  );
  const { publicOrigin } = load("src/lib/config.ts", {
    NODE_ENV: "production",
    NEXT_PUBLIC_API_URL: "https://api.albumo.in",
    NEXT_PUBLIC_STOREFRONT_URL: "https://albumo.in",
  });
  for (const value of [
    "http://localhost:4000",
    "http://example.com",
    "https://user:secret@example.com",
    "https://example.com/api",
    "https://example.com?token=x",
    "https://example.com#x",
  ]) {
    assert.throws(
      () => publicOrigin(value, "", "origin"),
      /must be an HTTPS origin/,
    );
  }
});
test("storefront links cannot escape the configured origin", () => {
  const { storefrontUrl } = load("src/lib/config.ts");
  assert.equal(
    storefrontUrl("/products?category=books"),
    "http://localhost:3000/products?category=books",
  );
  for (const value of [
    "//example.com",
    "/\\example.com",
    "https://example.com",
    "/\nexample.com",
  ])
    assert.throws(() => storefrontUrl(value));
});
test("session reads include API cookies and never use cache", async () => {
  const { createApiClient } = load("src/lib/api-client.ts");
  const client = createApiClient(
    "https://api.example.invalid",
    async (url, init) => {
      assert.equal(url, "https://api.example.invalid/api/auth/me");
      assert.equal(init.credentials, "include");
      assert.equal(init.cache, "no-store");
      return ok({ name: "Asha" });
    },
  );
  assert.equal((await client.get("/api/auth/me")).name, "Asha");
});
test("mutations use the existing CSRF contract", async () => {
  const { createApiClient } = load("src/lib/api-client.ts");
  const client = createApiClient(
    "https://api.example.invalid",
    async (url, init) => {
      if (url.endsWith("csrf-token")) return ok({ csrfToken: "fixture-csrf" });
      assert.equal(init.headers.get("x-csrf-token"), "fixture-csrf");
      assert.deepEqual(JSON.parse(init.body), { title: "Summer" });
      return ok({ saved: true });
    },
  );
  assert.equal(
    (await client.post("/api/studio/example", { title: "Summer" })).saved,
    true,
  );
});
test("concurrent expired reads share refresh and retry once", async () => {
  const { createApiClient } = load("src/lib/api-client.ts");
  let refreshes = 0,
    refreshed = false;
  const client = createApiClient("https://api.example.invalid", async (url) => {
    if (url.endsWith("csrf-token")) return ok({ csrfToken: "fixture-csrf" });
    if (url.endsWith("refresh")) {
      refreshes++;
      await new Promise((resolve) => setTimeout(resolve, 15));
      refreshed = true;
      return ok({});
    }
    return refreshed
      ? ok({ name: "Asha" })
      : response({ error: "Expired" }, 401);
  });
  const result = await Promise.all([
    client.get("/api/auth/me"),
    client.get("/api/auth/me"),
  ]);
  assert.equal(refreshes, 1);
  assert.equal(result[0].name, "Asha");
});
test("business API namespace keeps cookies, CSRF and structured conflict details", async () => {
  const { createApiClient } = load("src/lib/api-client.ts");
  const calls = [];
  const body = {
    baseVersion: 7,
    requestId: "fixture-request",
    displayName: "Fixture studio",
  };
  const client = createApiClient(
    "https://api.example.invalid",
    async (url, init) => {
      calls.push(url);
      if (url.endsWith("csrf-token")) return ok({ csrfToken: "fixture" });
      assert.equal(init.credentials, "include");
      assert.equal(init.headers.get("x-csrf-token"), "fixture");
      assert.deepEqual(JSON.parse(init.body), body);
      return response(
        {
          success: false,
          code: "BUSINESS_VERSION_CONFLICT",
          error: "Changed elsewhere",
          data: { fieldErrors: { displayName: ["Review the name"] } },
        },
        409,
      );
    },
  );
  await assert.rejects(
    client.patch("/api/v1/business/fixture-id/photographer-profile", body),
    (failure) => {
      assert.equal(failure.status, 409);
      assert.equal(failure.code, "BUSINESS_VERSION_CONFLICT");
      assert.equal(
        failure.details.fieldErrors.displayName[0],
        "Review the name",
      );
      return true;
    },
  );
  assert.equal(
    calls.at(-1),
    "https://api.example.invalid/api/v1/business/fixture-id/photographer-profile",
  );
});

test("successful private responses are discarded after an account switch", async () => {
  const { createApiClient } = load("src/lib/api-client.ts");
  let release;
  const client = createApiClient(
    "https://api.example.invalid",
    () =>
      new Promise((resolve) => {
        release = resolve;
      }),
  );
  const pending = client.get("/api/v1/business/me");
  client.identityChanged();
  release(ok({ businesses: [{ displayName: "Previous account" }] }));
  await assert.rejects(pending, /session changed/);
});

test("a pending CSRF response cannot submit a mutation after an account switch", async () => {
  const { createApiClient } = load("src/lib/api-client.ts");
  let release,
    mutations = 0;
  const client = createApiClient("https://api.example.invalid", (url) => {
    if (url.endsWith("csrf-token"))
      return new Promise((resolve) => {
        release = resolve;
      });
    mutations++;
    return ok({});
  });
  const pending = client.post("/api/v1/business/fixture-id/activate", {
    baseVersion: 1,
    requestId: "fixture",
  });
  client.identityChanged();
  release(ok({ csrfToken: "old-account-token" }));
  await assert.rejects(pending, /session changed/);
  assert.equal(mutations, 0);
});

test("business profile validates Indian billing, optional GST and trims exact contract fields", () => {
  const { validateProfile, normalizedProfile, sameProfile, serverFieldErrors } =
    load("src/features/business/profile-fields.ts");
  const profile = {
    displayName: " Fixture studio ",
    contactName: "Fixture owner",
    email: "owner@example.invalid",
    phone: "+919876543210",
    billingName: "Fixture studio",
    billingAddress: {
      line1: "10 Test Road",
      line2: "",
      city: "Pune",
      state: "Maharashtra",
      pincode: "411001",
      country: "IN",
    },
    gstRegistered: false,
    gstin: "old GST entry",
  };
  assert.equal(Object.keys(validateProfile(profile)).length, 0);
  const normalized = normalizedProfile(profile);
  assert.equal(normalized.displayName, "Fixture studio");
  assert.equal(normalized.gstin, "");
  assert(sameProfile(profile, normalized));
  assert.equal(
    Object.keys(
      validateProfile({
        ...profile,
        billingAddress: { ...profile.billingAddress, pincode: "012345" },
        gstRegistered: true,
        gstin: "bad",
      }),
    ).length,
    2,
  );
  assert.equal(
    Object.keys(
      validateProfile({
        ...profile,
        gstRegistered: true,
        gstin: "27ABCDE1234F1Z5",
      }),
    ).length,
    0,
  );
  assert.equal(
    serverFieldErrors({ fieldErrors: { email: ["Use a valid email"] } }).email,
    "Use a valid email",
  );
  assert.equal(
    profile.gstin,
    "old GST entry",
    "Normalization never mutates entered values",
  );
});

test("an unavailable API and non-JSON responses become recoverable errors", async () => {
  const { createApiClient } = load("src/lib/api-client.ts");
  await assert.rejects(
    createApiClient("https://api.example.invalid", async () => {
      throw new Error("Network unavailable");
    }).get("/api/auth/me"),
    /could not connect/,
  );
  await assert.rejects(
    createApiClient(
      "https://api.example.invalid",
      async () => new Response("unavailable", { status: 503 }),
    ).get("/api/auth/me"),
    /unexpected response/,
  );
});
