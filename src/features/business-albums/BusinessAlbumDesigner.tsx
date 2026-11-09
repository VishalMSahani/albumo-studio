"use client";
import { AlbumDesigner } from "@/features/design/AlbumDesigner";
import {
  BusinessNotice,
  useBusiness,
} from "@/features/business/BusinessProvider";
export function BusinessAlbumDesigner({
  id,
  initialPreview = false,
}: {
  id: string;
  initialPreview?: boolean;
}) {
  const { business, invalidate } = useBusiness();
  if (business.status !== "ACTIVE")
    return (
      <BusinessNotice title="Active business access is required">
        <p>Complete your business setup before opening this album.</p>
      </BusinessNotice>
    );
  return (
    <div className="business-album-editor">
      <AlbumDesigner
        key={`${business.businessId}:${id}`}
        id={id}
        businessId={business.businessId}
        onAccessDenied={invalidate}
        initialPreview={initialPreview}
      />
    </div>
  );
}
