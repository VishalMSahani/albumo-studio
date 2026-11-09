import type {
  BusinessValidationDetails,
  PhotographerProfileFields,
} from "../../../../packages/business-contracts/index";

export type FieldErrors = Record<string, string>;

export function profileFields(
  profile: PhotographerProfileFields,
): PhotographerProfileFields {
  return {
    displayName: profile.displayName,
    contactName: profile.contactName,
    email: profile.email,
    phone: profile.phone,
    billingName: profile.billingName,
    billingAddress: { ...profile.billingAddress },
    gstRegistered: profile.gstRegistered,
    gstin: profile.gstin,
  };
}

export function normalizedProfile(
  profile: PhotographerProfileFields,
): PhotographerProfileFields {
  const result = profileFields(profile);
  for (const key of [
    "displayName",
    "contactName",
    "email",
    "phone",
    "billingName",
  ] as const)
    result[key] = result[key].trim();
  for (const key of ["line1", "line2", "city", "state", "pincode"] as const)
    result.billingAddress[key] = result.billingAddress[key].trim();
  result.gstin = result.gstRegistered ? result.gstin.trim().toUpperCase() : "";
  result.billingAddress.country = "IN";
  return result;
}

export function sameProfile(
  a: PhotographerProfileFields,
  b: PhotographerProfileFields,
) {
  return (
    JSON.stringify(normalizedProfile(a)) ===
    JSON.stringify(normalizedProfile(b))
  );
}

export function validateProfile(
  profile: PhotographerProfileFields,
): FieldErrors {
  const value = normalizedProfile(profile);
  const errors: FieldErrors = {};
  const required = {
    displayName: value.displayName,
    contactName: value.contactName,
    email: value.email,
    phone: value.phone,
    billingName: value.billingName,
    "billingAddress.line1": value.billingAddress.line1,
    "billingAddress.city": value.billingAddress.city,
    "billingAddress.state": value.billingAddress.state,
    "billingAddress.pincode": value.billingAddress.pincode,
  };
  for (const [key, content] of Object.entries(required))
    if (!content) errors[key] = "This field is required.";
  if (value.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.email))
    errors.email = "Enter a valid email address.";
  if (value.phone && !/^(?:\+91[\s-]?)?[6-9]\d{9}$/.test(value.phone))
    errors.phone =
      "Enter a 10-digit Indian mobile number, with or without +91.";
  if (
    value.billingAddress.pincode &&
    !/^[1-9]\d{5}$/.test(value.billingAddress.pincode)
  )
    errors["billingAddress.pincode"] = "Enter a valid 6-digit Indian pincode.";
  if (
    value.gstRegistered &&
    !/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(value.gstin)
  )
    errors.gstin = "Enter a valid 15-character GSTIN.";
  return errors;
}

export function serverFieldErrors(details: unknown): FieldErrors {
  if (!details || typeof details !== "object") return {};
  const fields = (details as BusinessValidationDetails).fieldErrors;
  if (!fields || typeof fields !== "object") return {};
  const result: FieldErrors = {};
  for (const [key, messages] of Object.entries(fields))
    if (Array.isArray(messages) && typeof messages[0] === "string")
      result[key] = messages[0];
  return result;
}
