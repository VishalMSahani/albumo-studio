import type { PhotographerProfileFields } from "../../../../packages/business-contracts/index";

export function ProfileDetails({
  profile,
}: {
  profile: PhotographerProfileFields;
}) {
  const address = profile.billingAddress;
  const rows = [
    ["Business name", profile.displayName],
    ["Contact name", profile.contactName],
    ["Business email", profile.email],
    ["Contact phone", profile.phone],
    ["Billing name", profile.billingName],
    [
      "Billing address",
      [
        address.line1,
        address.line2,
        address.city,
        address.state,
        address.pincode,
        "India",
      ]
        .filter(Boolean)
        .join(", "),
    ],
    [
      "GST registration",
      profile.gstRegistered ? "Registered" : "Not registered",
    ],
    ...(profile.gstRegistered ? [["GSTIN", profile.gstin]] : []),
  ];
  return (
    <dl className="business-details">
      {rows.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value || "Not provided"}</dd>
        </div>
      ))}
    </dl>
  );
}
