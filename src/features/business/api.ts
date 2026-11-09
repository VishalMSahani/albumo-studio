import type {
  ActivatePhotographerBusiness,
  BusinessContext,
  BusinessSummary,
  PhotographerProfileContext,
  UpdatePhotographerProfile,
} from "../../../../packages/business-contracts/index";
import { api, ApiError } from "@/lib/api-client";

const root = "/api/v1/business";
const path = (id: string) => `${root}/${encodeURIComponent(id)}`;

export const businessApi = {
  me: (signal?: AbortSignal) =>
    api.get<BusinessContext>(`${root}/me`, { signal }),
  profile: (id: string, signal?: AbortSignal) =>
    api.get<PhotographerProfileContext>(`${path(id)}/photographer-profile`, {
      signal,
    }),
  saveProfile: (id: string, body: UpdatePhotographerProfile) =>
    api.patch<PhotographerProfileContext>(
      `${path(id)}/photographer-profile`,
      body,
    ),
  activate: (id: string, body: ActivatePhotographerBusiness) =>
    api.post<BusinessSummary>(`${path(id)}/activate`, body),
};

export function accessError(error: unknown) {
  return error instanceof ApiError && [401, 403, 404].includes(error.status);
}

export function uncertainError(error: unknown) {
  // A lost/non-JSON success response may follow a committed mutation.
  return (
    !(error instanceof ApiError) ||
    error.status === 0 ||
    error.status >= 500 ||
    (error.status >= 200 && error.status < 300)
  );
}

export function businessHref(route: string, businessId: string) {
  return `${route}?businessId=${encodeURIComponent(businessId)}`;
}
