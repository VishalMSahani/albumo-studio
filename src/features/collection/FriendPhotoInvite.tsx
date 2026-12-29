/* eslint-disable @next/next/no-img-element -- The QR is generated locally as a PNG data URL. */
"use client";

import { useEffect, useId, useRef, useState } from "react";
import { RiDownloadLine, RiLink, RiQrCodeLine } from "@remixicon/react";
import { Button } from "@/components/base/buttons/button";
import { Input } from "@/components/base/input/input";
import { Counter } from "@/components/base/badges/counter";
import { api, errorMessage } from "@/lib/api-client";

type Invitation = { url: string; qr: string; expiresAt: string };

/** Optional, upload-only sharing without leaving or unmounting the photo uploader. */
export function FriendPhotoInvite({
  projectId,
  disabled,
}: {
  projectId: string;
  disabled?: boolean;
}) {
  const panelId = useId();
  const [open, setOpen] = useState(false);
  const [invite, setInvite] = useState<Invitation | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [showLink, setShowLink] = useState(false);
  const locked = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  async function generate() {
    if (locked.current || disabled) return;
    locked.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const QRCode = await import("qrcode");
      const data = await api.post<{
        id: string;
        token: string;
        expiresAt: string;
      }>(`/api/studio/projects/${projectId}/invites`, {});
      const url = `${location.origin}/collect/${data.id}#${data.token}`;
      if (!mounted.current) return;
      // Keep a usable link even if QR rendering fails after the invitation is created.
      setInvite({ url, qr: "", expiresAt: data.expiresAt });
      const qr = await QRCode.toDataURL(url, {
        width: 280,
        margin: 3,
        errorCorrectionLevel: "M",
      });
      if (mounted.current) setInvite({ url, qr, expiresAt: data.expiresAt });
    } catch (failure) {
      if (mounted.current) setError(errorMessage(failure));
    } finally {
      locked.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  async function closeLink() {
    if (locked.current || disabled) return;
    locked.current = true;
    setBusy(true);
    setError("");
    try {
      await api.post(`/api/studio/projects/${projectId}/invites/close`, {});
      if (!mounted.current) return;
      setInvite(null);
      setShowLink(false);
      setOpen(false);
      setNotice("Link closed.");
    } catch (failure) {
      if (mounted.current) setError(errorMessage(failure));
    } finally {
      locked.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  return (
    <section className="grid gap-3" aria-label="Collect from friends">
      <Button
        color="secondary"
        className="min-h-12 w-full rounded-3xl text-body-medium"
        aria-expanded={open}
        aria-controls={panelId}
        isDisabled={disabled}
        isLoading={busy}
        onPress={() => {
          setOpen(!open);
          if (!open && !invite) void generate();
        }}
      >
        <RiQrCodeLine className="size-5 text-accent-600" aria-hidden />
        {open ? "Hide QR" : "Collect from friends"}
      </Button>
      {open && (
        <div
          id={panelId}
          className="grid justify-items-center gap-4 rounded-3xl border border-border-button-default bg-background-secondary-default p-4 text-center"
        >
          <Counter className="rounded-full bg-accent-50 px-3 py-1 text-accent-700">
            Upload only
          </Counter>
          <div className="flex size-60 max-w-full items-center justify-center">
            {invite?.qr ? (
              <img
                src={invite.qr}
                width={240}
                height={240}
                alt="Scan to add photos to this album"
                className="size-full rounded-xl"
              />
            ) : (
              <p
                role="status"
                className="text-body-regular text-text-secondary"
              >
                {busy ? "Creating your QR..." : "Your QR will appear here."}
              </p>
            )}
          </div>
          <p className="text-body-regular text-text-secondary">
            Friends can add photos. Your album stays private.
          </p>
          {invite && (
            <>
              <p className="text-caption-1-regular text-text-tertiary">
                Expires {new Date(invite.expiresAt).toLocaleDateString()}
              </p>
              <div className="flex flex-wrap justify-center gap-2">
                <Button
                  color="secondary"
                  className="text-body-medium"
                  isDisabled={busy || disabled}
                  onPress={async () => {
                    try {
                      await navigator.clipboard.writeText(invite.url);
                      if (mounted.current) setNotice("Link copied.");
                    } catch {
                      if (mounted.current) {
                        setShowLink(true);
                        setNotice("Copy the link below.");
                      }
                    }
                  }}
                >
                  <RiLink className="size-4" aria-hidden /> Copy link
                </Button>
                <Button
                  color="secondary"
                  className="text-body-medium"
                  isDisabled={busy || disabled || !invite.qr}
                  onPress={() => {
                    const link = document.createElement("a");
                    link.href = invite.qr;
                    link.download = "albumo-friends-qr.png";
                    link.click();
                  }}
                >
                  <RiDownloadLine className="size-4" aria-hidden /> Save QR
                </Button>
              </div>
              {showLink && (
                <div className="w-full min-w-0 text-start" dir="ltr">
                  <Input
                    label="Invitation link"
                    value={invite.url}
                    isReadOnly
                    onFocus={(event) => event.target.select()}
                  />
                </div>
              )}
              {["localhost", "127.0.0.1", "[::1]"].includes(
                new URL(invite.url).hostname,
              ) && (
                <p className="text-caption-1-regular text-text-secondary">
                  Phone sharing works on your live Studio site.
                </p>
              )}
              <Button
                color="tertiary"
                className="text-body-medium text-text-secondary"
                isDisabled={busy || disabled}
                onPress={closeLink}
              >
                Close link
              </Button>
            </>
          )}
          {error && (
            <div className="grid justify-items-center gap-2">
              <p
                role="alert"
                className="text-body-regular text-text-error-primary"
              >
                {error}
              </p>
              <Button
                color="secondary"
                isDisabled={busy || disabled}
                onPress={generate}
              >
                Try again
              </Button>
            </div>
          )}
        </div>
      )}
      {notice && (
        <p role="status" className="text-caption-1-regular text-text-secondary">
          {notice}
        </p>
      )}
    </section>
  );
}
