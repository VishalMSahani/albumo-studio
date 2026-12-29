export type BusinessType = "PHOTOGRAPHER";
export type BusinessStatus = "PENDING_SETUP" | "ACTIVE" | "SUSPENDED";
export type BusinessRole = "OWNER";
export type PhotographerApplicationStatus =
  | "DRAFT"
  | "SUBMITTED"
  | "CHANGES_REQUESTED"
  | "APPROVED"
  | "DECLINED";
export type PhotographerReviewDecision =
  | "APPROVE"
  | "REQUEST_CHANGES"
  | "DECLINE"
  | "REOPEN";

export interface BusinessPolicy {
  termsVersion: string;
  privacyVersion: string;
  termsUrl: string;
  privacyUrl: string;
}

export interface PhotographerApplicationFields {
  studioName: string;
  contactName: string;
  email: string;
  city: string;
  state: string;
  portfolioUrl: string;
  expectedMonthlyAlbums: number | null;
}

export interface BusinessSummary {
  businessId: string;
  type: BusinessType;
  status: BusinessStatus;
  displayName: string;
  role: BusinessRole;
  version: number;
}

export interface BusinessReviewEvent {
  id: string;
  action: string;
  note: string | null;
  createdAt: string;
}

export interface PhotographerApplication extends PhotographerApplicationFields {
  id: string;
  version: number;
  status: PhotographerApplicationStatus;
  phone: string | null;
  reviewNote: string | null;
  reviewedAt: string | null;
  submittedAt: string | null;
  createdAt: string;
  updatedAt: string;
  businessId: string | null;
  business: BusinessSummary | null;
  history: BusinessReviewEvent[];
}

export interface PhotographerApplicationContext {
  application: PhotographerApplication | null;
  policy: BusinessPolicy;
  applicant: {
    name: string | null;
    email: string;
    phone: string | null;
    phoneVerified: boolean;
  };
}

export interface BusinessContext {
  businesses: BusinessSummary[];
  application: PhotographerApplication | null;
  policy: BusinessPolicy;
}

export interface BusinessAddress {
  line1: string;
  line2: string;
  city: string;
  state: string;
  pincode: string;
  country: "IN";
}

export interface PhotographerProfileFields {
  displayName: string;
  contactName: string;
  email: string;
  phone: string;
  billingName: string;
  billingAddress: BusinessAddress;
  gstRegistered: boolean;
  gstin: string;
}

export interface PhotographerProfile extends PhotographerProfileFields {
  version: number;
}

export interface PhotographerProfileContext {
  business: BusinessSummary;
  profile: PhotographerProfile;
}

export interface CreatePhotographerApplication {
  requestId: string;
}

export interface UpdatePhotographerApplication extends PhotographerApplicationFields {
  baseVersion: number;
  requestId: string;
}

export interface SubmitPhotographerApplication {
  baseVersion: number;
  requestId: string;
  termsAccepted: true;
  privacyAccepted: true;
  termsVersion: string;
  privacyVersion: string;
}

export interface ReviewPhotographerApplication {
  baseVersion: number;
  requestId: string;
  decision: PhotographerReviewDecision;
  note: string;
}

export interface UpdatePhotographerProfile extends PhotographerProfileFields {
  baseVersion: number;
  requestId: string;
}

export interface ActivatePhotographerBusiness {
  baseVersion: number;
  requestId: string;
}

export interface ChangeBusinessStatus {
  baseVersion: number;
  requestId: string;
  status: "ACTIVE" | "SUSPENDED";
  note: string;
}

export interface PhotographerApplicationList {
  applications: PhotographerApplication[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
}

export interface BusinessValidationDetails {
  fieldErrors?: Record<string, string[]>;
}
