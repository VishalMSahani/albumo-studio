/** Signing parameters identify temporary access, not a new immutable photo. */
export function previewIdentity(source: string): string {
  try {
    const url = new URL(source);
    if (!url.searchParams.has("X-Amz-Signature")) return source;
    for (const name of [...url.searchParams.keys()]) {
      if (name.toLowerCase().startsWith("x-amz-"))
        url.searchParams.delete(name);
    }
    url.searchParams.sort();
    return url.href;
  } catch {
    return source;
  }
}

export function previewExpiresAt(source: string): number | null {
  try {
    const url = new URL(source);
    const date = url.searchParams.get("X-Amz-Date") || "";
    const match = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/.exec(date);
    const lifetime = Number(url.searchParams.get("X-Amz-Expires"));
    if (!match || !Number.isFinite(lifetime) || lifetime <= 0) return null;
    const [, year, month, day, hour, minute, second] = match;
    return (
      Date.UTC(+year, +month - 1, +day, +hour, +minute, +second) +
      lifetime * 1000
    );
  } catch {
    return null;
  }
}

export function nextPreviewSource(
  previous: string,
  incoming: string,
  loaded: boolean,
  failed: boolean,
  now = Date.now(),
): string {
  if (failed || previewIdentity(previous) !== previewIdentity(incoming))
    return incoming;
  // Already-decoded pixels do not need another download when their access URL rotates.
  if (loaded) return previous;
  const expires = previewExpiresAt(previous);
  // Lazy/offscreen images receive fresh access before the old URL expires.
  return expires !== null && expires > now + 60_000 ? previous : incoming;
}
