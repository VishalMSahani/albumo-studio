"use client";

import { useRouter } from "next/navigation";
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type HTMLInputTypeAttribute,
} from "react";
import type {
  ActivatePhotographerBusiness,
  BusinessSummary,
  PhotographerProfileContext,
  PhotographerProfileFields,
  UpdatePhotographerProfile,
} from "../../../../packages/business-contracts/index";
import { Button } from "@/components/base/buttons/button";
import { ApiError, errorMessage } from "@/lib/api-client";
import { accessError, businessApi, businessHref, uncertainError } from "./api";
import { useBusiness } from "./BusinessProvider";
import {
  normalizedProfile,
  profileFields,
  sameProfile,
  serverFieldErrors,
  validateProfile,
  type FieldErrors,
} from "./profile-fields";
import { ProfileDetails } from "./ProfileDetails";

type Mutation =
  | { kind: "save"; body: UpdatePhotographerProfile }
  | { kind: "activate"; body: ActivatePhotographerBusiness };
type Conflict = {
  kind: Mutation["kind"];
  latest: PhotographerProfileContext | null;
};

export function PhotographerProfileForm({
  initial,
}: {
  initial: PhotographerProfileContext;
}) {
  const { business, updateBusiness, invalidate } = useBusiness();
  const router = useRouter();
  const [saved, setSaved] = useState(initial.profile);
  const [values, setValues] = useState(() => profileFields(initial.profile));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<Mutation["kind"] | "review" | null>(null);
  const [uncertain, setUncertain] = useState<Mutation["kind"] | null>(null);
  const [conflict, setConflict] = useState<Conflict | null>(null);
  const pending = useRef<Mutation | null>(null);
  const lock = useRef(false);
  const mounted = useRef(true);
  const form = useRef<HTMLFormElement>(null);
  const id = business.businessId;
  const dirty = !sameProfile(values, saved);
  const locked = busy !== null || uncertain !== null;
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  function confirmBusiness(next: BusinessSummary, mutation = false) {
    if (
      next.businessId !== id ||
      next.type !== "PHOTOGRAPHER" ||
      next.role !== "OWNER"
    )
      throw new ApiError("The response did not confirm owner access.", 403);
    updateBusiness(next, mutation);
  }

  async function perform(mutation: Mutation) {
    if (lock.current) return;
    lock.current = true;
    pending.current = mutation;
    setBusy(mutation.kind);
    setError("");
    setMessage("");
    setErrors({});
    try {
      if (mutation.kind === "save") {
        const next = await businessApi.saveProfile(id, mutation.body);
        if (!mounted.current) return;
        confirmBusiness(next.business, true);
        setSaved(next.profile);
        setValues(profileFields(next.profile));
        setMessage("Business details saved.");
      } else {
        const next = await businessApi.activate(id, mutation.body);
        if (!mounted.current) return;
        confirmBusiness(next, true);
        if (next.status !== "ACTIVE")
          throw new ApiError(
            "Activation has not been confirmed. Check the latest business details.",
            409,
          );
        router.replace(businessHref("/business", id));
      }
      pending.current = null;
      setUncertain(null);
      setConflict(null);
    } catch (failure) {
      if (!mounted.current) return;
      if (accessError(failure)) {
        invalidate(failure);
        return;
      }
      setError(errorMessage(failure));
      if (failure instanceof ApiError && failure.status === 409) {
        pending.current = null;
        setUncertain(null);
        setConflict({ kind: mutation.kind, latest: null });
      } else if (uncertainError(failure)) {
        // Freeze this exact payload + requestId until its outcome is confirmed.
        // Retrying must not accidentally submit edited values under the old key.
        setUncertain(mutation.kind);
      } else {
        pending.current = null;
        setUncertain(null);
        if (failure instanceof ApiError)
          setErrors(serverFieldErrors(failure.details));
      }
    } finally {
      lock.current = false;
      if (mounted.current) setBusy(null);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lock.current || uncertain || conflict) return;
    const fields = validateProfile(values);
    setErrors(fields);
    if (Object.keys(fields).length) {
      setError("Check the highlighted fields before saving.");
      const first = Object.keys(fields)[0];
      requestAnimationFrame(
        () =>
          form.current?.elements.namedItem(first) instanceof HTMLElement &&
          (form.current.elements.namedItem(first) as HTMLElement).focus(),
      );
      return;
    }
    void perform({
      kind: "save",
      body: {
        ...normalizedProfile(values),
        baseVersion: saved.version,
        requestId: crypto.randomUUID(),
      },
    });
  }

  function activate() {
    if (lock.current || dirty || uncertain || conflict) return;
    const fields = validateProfile(values);
    if (Object.keys(fields).length) {
      setErrors(fields);
      setError("Complete and save the required details before activation.");
      return;
    }
    void perform({
      kind: "activate",
      body: { baseVersion: business.version, requestId: crypto.randomUUID() },
    });
  }

  async function reviewConflict() {
    if (lock.current || !conflict) return;
    lock.current = true;
    setBusy("review");
    setError("");
    try {
      const latest = await businessApi.profile(id);
      if (!mounted.current) return;
      confirmBusiness(latest.business);
      setConflict({ ...conflict, latest });
    } catch (failure) {
      if (!mounted.current) return;
      if (accessError(failure)) invalidate(failure);
      else setError(errorMessage(failure));
    } finally {
      lock.current = false;
      if (mounted.current) setBusy(null);
    }
  }

  function keepEntries() {
    if (!conflict?.latest) return;
    setSaved(conflict.latest.profile);
    // Deliberate rebase only after the owner reviews current saved values.
    // Never replace entered values on a conflict or an uncertain response.
    setConflict(null);
    setMessage(
      "Latest version selected. Your entries are unchanged; review and save them when ready.",
    );
    setError("");
  }

  function change(
    key:
      | keyof PhotographerProfileFields
      | `billingAddress.${keyof PhotographerProfileFields["billingAddress"]}`,
    value: string,
  ) {
    setValues((previous) =>
      key.startsWith("billingAddress.")
        ? {
            ...previous,
            billingAddress: {
              ...previous.billingAddress,
              [key.slice(15)]: value,
            },
          }
        : { ...previous, [key]: value },
    );
    setErrors((previous) => {
      const next = { ...previous };
      delete next[key];
      return next;
    });
    setMessage("");
  }
  const field = (
    name: Parameters<typeof change>[0],
    label: string,
    value: string,
    options: {
      type?: HTMLInputTypeAttribute;
      autoComplete?: string;
      required?: boolean;
      maxLength?: number;
      hint?: string;
      inputMode?: "numeric" | "tel" | "email";
    } = {},
  ) => (
    <label className="business-field" key={name} htmlFor={`business-${name}`}>
      <span>
        {label}
        {options.required === false ? (
          <span className="business-optional"> (optional)</span>
        ) : null}
      </span>
      <input
        id={`business-${name}`}
        name={name}
        value={value}
        type={options.type || "text"}
        autoComplete={options.autoComplete}
        required={options.required !== false}
        maxLength={options.maxLength ?? 200}
        inputMode={options.inputMode}
        aria-invalid={errors[name] ? true : undefined}
        aria-describedby={
          errors[name]
            ? `error-${name}`
            : options.hint
              ? `hint-${name}`
              : undefined
        }
        onChange={(event) => change(name, event.target.value)}
      />
      {errors[name] ? (
        <span className="business-field-error" id={`error-${name}`}>
          {errors[name]}
        </span>
      ) : options.hint ? (
        <span className="business-field-hint" id={`hint-${name}`}>
          {options.hint}
        </span>
      ) : null}
    </label>
  );

  return (
    <div className="business-content">
      <header className="business-page-heading">
        <p className="business-eyebrow">
          {business.status === "PENDING_SETUP"
            ? "Photographer setup"
            : "Business settings"}
        </p>
        <h1>
          {business.status === "PENDING_SETUP"
            ? "Contact & billing details"
            : "Profile & billing"}
        </h1>
        <p>
          {business.status === "PENDING_SETUP"
            ? "Complete your details, save them, then activate your business."
            : "Keep your saved business contact and billing information up to date."}
        </p>
      </header>
      <form
        className="business-form"
        ref={form}
        noValidate
        onSubmit={submit}
        aria-busy={busy !== null}
      >
        <fieldset disabled={locked} className="business-fieldset">
          <legend>Business contact</legend>
          <div className="business-field-grid">
            {field("displayName", "Business display name", values.displayName, {
              autoComplete: "organization",
              maxLength: 120,
            })}
            {field("contactName", "Contact name", values.contactName, {
              autoComplete: "name",
              maxLength: 120,
            })}
            {field("email", "Business email", values.email, {
              type: "email",
              autoComplete: "email",
              inputMode: "email",
            })}
            {field("phone", "Contact phone", values.phone, {
              type: "tel",
              autoComplete: "tel",
              inputMode: "tel",
              maxLength: 20,
              hint: "Indian mobile number, with or without +91.",
            })}
          </div>
        </fieldset>
        <fieldset disabled={locked} className="business-fieldset">
          <legend>Billing information</legend>
          <div className="business-field-grid">
            {field("billingName", "Billing name", values.billingName, {
              autoComplete: "billing organization",
              maxLength: 160,
            })}
            <label className="business-field" htmlFor="business-country">
              <span>Country</span>
              <input
                id="business-country"
                name="billingAddress.country"
                value="India"
                readOnly
                aria-readonly="true"
              />
            </label>
            {field(
              "billingAddress.line1",
              "Address line 1",
              values.billingAddress.line1,
              { autoComplete: "billing address-line1", maxLength: 200 },
            )}
            {field(
              "billingAddress.line2",
              "Address line 2",
              values.billingAddress.line2,
              {
                autoComplete: "billing address-line2",
                required: false,
                maxLength: 200,
              },
            )}
            {field("billingAddress.city", "City", values.billingAddress.city, {
              autoComplete: "billing address-level2",
              maxLength: 100,
            })}
            {field(
              "billingAddress.state",
              "State or union territory",
              values.billingAddress.state,
              { autoComplete: "billing address-level1", maxLength: 100 },
            )}
            {field(
              "billingAddress.pincode",
              "Pincode",
              values.billingAddress.pincode,
              {
                autoComplete: "billing postal-code",
                inputMode: "numeric",
                maxLength: 6,
              },
            )}
          </div>
          <label className="business-checkbox">
            <input
              name="gstRegistered"
              type="checkbox"
              checked={values.gstRegistered}
              onChange={(event) => {
                setValues((previous) => ({
                  ...previous,
                  gstRegistered: event.target.checked,
                }));
                setErrors((previous) => {
                  const next = { ...previous };
                  delete next.gstin;
                  return next;
                });
                setMessage("");
              }}
            />
            <span>This business is GST registered</span>
          </label>
          {values.gstRegistered &&
            field("gstin", "GSTIN", values.gstin, {
              maxLength: 15,
              hint: "Required only for GST-registered businesses.",
            })}
        </fieldset>
        {error && (
          <div className="business-feedback" role="alert">
            <p>{error}</p>
            {Object.keys(errors).length > 0 && (
              <ul>
                {Object.entries(errors).map(([name, text]) => (
                  <li key={name}>
                    <a href={`#business-${name}`}>
                      {fieldLabel(name)}: {text}
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        {message && (
          <p className="business-feedback" role="status">
            {message}
          </p>
        )}
        {uncertain && (
          <section
            className="business-feedback"
            aria-label="Unconfirmed request"
          >
            <h2>
              {uncertain === "save"
                ? "Save not confirmed"
                : "Activation not confirmed"}
            </h2>
            <p>
              Your entries are still here. Retry sends the exact same request,
              so a completed action is not repeated.
            </p>
            <Button
              color="dark"
              className="business-button"
              isLoading={busy === uncertain}
              onPress={() => {
                if (pending.current) void perform(pending.current);
              }}
            >
              {uncertain === "save" ? "Retry same save" : "Retry activation"}
            </Button>
          </section>
        )}
        {conflict && (
          <section className="business-feedback" aria-label="Version conflict">
            <h2>These details changed elsewhere</h2>
            <p>
              Your entries have not been cleared. Load and review the latest
              saved information before continuing.
            </p>
            {conflict.latest ? (
              <>
                <ProfileDetails profile={conflict.latest.profile} />
                <p>
                  {conflict.kind === "save"
                    ? "Keeping your entries uses the latest version for your next save. That save will replace the displayed contact and billing details."
                    : "Review your entries against the latest saved details. Save any differences before retrying activation."}
                </p>
                <Button
                  color="secondary"
                  className="business-button business-secondary"
                  onPress={keepEntries}
                >
                  Keep my entries using latest version
                </Button>
              </>
            ) : (
              <Button
                color="secondary"
                className="business-button business-secondary"
                isLoading={busy === "review"}
                onPress={() => void reviewConflict()}
              >
                Review latest saved details
              </Button>
            )}
          </section>
        )}
        {!uncertain && !conflict && (
          <div className="business-form-actions">
            <Button
              type="submit"
              color={
                business.status === "PENDING_SETUP" && !dirty
                  ? "secondary"
                  : "dark"
              }
              className={`business-button${business.status === "PENDING_SETUP" && !dirty ? " business-secondary" : ""}`}
              isLoading={busy === "save"}
              isDisabled={
                busy !== null ||
                (!dirty && Object.keys(validateProfile(values)).length === 0)
              }
            >
              Save details
            </Button>
            {business.status === "PENDING_SETUP" && (
              <Button
                color="dark"
                className="business-button"
                isLoading={busy === "activate"}
                isDisabled={
                  busy !== null ||
                  dirty ||
                  Object.keys(validateProfile(values)).length > 0
                }
                onPress={activate}
              >
                Activate business
              </Button>
            )}
          </div>
        )}
        {business.status === "PENDING_SETUP" && (
          <p className="business-footnote">
            {dirty
              ? "Save your changes before activation."
              : "Activation is confirmed by Albumo after validating your saved setup."}
          </p>
        )}
      </form>
    </div>
  );
}

function fieldLabel(name: string) {
  return (
    (
      {
        displayName: "Business display name",
        contactName: "Contact name",
        email: "Business email",
        phone: "Contact phone",
        billingName: "Billing name",
        "billingAddress.line1": "Address line 1",
        "billingAddress.line2": "Address line 2",
        "billingAddress.city": "City",
        "billingAddress.state": "State or union territory",
        "billingAddress.pincode": "Pincode",
        gstin: "GSTIN",
      } as Record<string, string>
    )[name] || name
  );
}
