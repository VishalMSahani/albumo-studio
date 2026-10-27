export function publicOrigin(
  value: string | undefined,
  developmentFallback: string,
  label: string,
) {
  const candidate =
    value?.trim() ||
    (process.env.NODE_ENV === "production" ? "" : developmentFallback);
  if (!candidate)
    throw new Error(`${label} must be configured for production.`);
  const url = new URL(candidate);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (
    (url.protocol !== "https:" &&
      !(
        url.protocol === "http:" &&
        local &&
        process.env.NODE_ENV !== "production"
      )) ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  ) {
    throw new Error(
      `${label} must be an HTTPS origin (HTTP localhost is allowed in development).`,
    );
  }
  return url.origin;
}

export const config = {
  apiOrigin: publicOrigin(
    process.env.NEXT_PUBLIC_API_URL,
    "http://localhost:4000",
    "NEXT_PUBLIC_API_URL",
  ),
  storefrontOrigin: publicOrigin(
    process.env.NEXT_PUBLIC_STOREFRONT_URL,
    "http://localhost:3000",
    "NEXT_PUBLIC_STOREFRONT_URL",
  ),
};

export function storefrontUrl(path: string) {
  if (
    !path.startsWith("/") ||
    path.startsWith("//") ||
    /[\\\x00-\x20]/.test(path)
  )
    throw new Error("Invalid storefront path.");
  const url = new URL(path, config.storefrontOrigin);
  if (url.origin !== config.storefrontOrigin)
    throw new Error("Invalid storefront origin.");
  return url.href;
}
