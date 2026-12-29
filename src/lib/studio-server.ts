import { cookies } from "next/headers";
import { config } from "./config";

type ServerUser = { id: string; name: string | null };
export const renderCookieName =
  process.env.NODE_ENV === "production"
    ? "__Host-albumo-studio-read"
    : "albumo-studio-read";

/** Request-scoped reads. The API is still the authority for access and ownership. */
export async function studioServerRead<T>(path: string) {
  const token = (await cookies()).get(renderCookieName)?.value;
  if (!token || token.length > 4096 || !/^[\w.-]+$/.test(token)) return;
  async function get<R>(path: string): Promise<R | undefined> {
    try {
      const response = await fetch(config.apiOrigin + path, {
        headers: {
          Accept: "application/json",
          Authorization: "StudioRead " + token,
        },
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(2500),
      });
      if (!response.ok) return;
      const payload = (await response.json()) as {
        success?: boolean;
        data?: R;
      };
      return payload.success === false ? undefined : payload.data;
    } catch {
      return;
    }
  }
  const [user, data] = await Promise.all([
    get<ServerUser>("/api/studio/projects/render-session"),
    get<T>("/api/studio/projects/" + path),
  ]);
  if (!user?.id || data === undefined) return;
  return { user, data };
}
