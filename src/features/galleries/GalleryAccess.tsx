"use client";
import Link from "next/link";
import type { ReactNode } from "react";
import {
  BusinessNotice,
  useBusiness,
} from "@/features/business/BusinessProvider";
import { businessHref } from "@/features/business/api";
export function GalleryAccess({ children }: { children: ReactNode }) {
  const { business } = useBusiness();
  if (business.status !== "ACTIVE")
    return (
      <BusinessNotice title="Activate your business to use galleries">
        <p>
          Complete your contact and billing setup first. Client galleries are
          available to active photographer business owners.
        </p>
        <Link
          className="business-link-button"
          href={businessHref("/business/onboarding", business.businessId)}
        >
          Complete setup
        </Link>
      </BusinessNotice>
    );
  return (
    <div className="gallery-workspace" key={business.businessId}>
      {children}
    </div>
  );
}
