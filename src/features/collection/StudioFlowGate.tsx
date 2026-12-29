"use client";
import { useEffect, useState, type ReactNode } from "react";
import { useStudioSession } from "@/features/session/SessionProvider";
import { api, errorMessage } from "@/lib/api-client";
import { storefrontUrl } from "@/lib/config";
import { StudioLoader } from "@/components/StudioLoader";
import { Modal, ModalBody, ModalHeader } from "@/components/base/modal/modal";
import { Button } from "@/components/base/buttons/button";

function VerifiedSession({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let alive = true;
    api
      .prepareSession()
      .then(() => {
        if (alive) setReady(true);
      })
      .catch((failure) => {
        if (alive) setError(errorMessage(failure));
      });
    return () => {
      alive = false;
    };
  }, [retry]);
  if (ready) return children;
  if (!error) return <StudioLoader />;
  return (
    <Modal isOpen isDismissable={false} isKeyboardDismissDisabled size="sm">
      <ModalHeader title="Let's try that again" showCloseButton={false} />
      <ModalBody>
        <div className="grid gap-5 pb-2">
          <p role="alert" className="text-body-regular text-text-error-primary">
            {error}
          </p>
          <Button
            onPress={() => {
              setError("");
              setRetry((value) => value + 1);
            }}
          >
            Try again
          </Button>
        </div>
      </ModalBody>
    </Modal>
  );
}
export function StudioFlowGate({ children }: { children: ReactNode }) {
  const { session, reload } = useStudioSession();
  if (session.state === "ready")
    return <VerifiedSession key={session.user.id}>{children}</VerifiedSession>;
  if (session.state === "loading") return <StudioLoader />;
  const guest = session.state === "guest";
  return (
    <Modal isOpen isDismissable={false} isKeyboardDismissDisabled size="sm">
      <ModalHeader
        title={guest ? "Sign in to continue" : "Let's try that again"}
        showCloseButton={false}
      />
      <ModalBody>
        <div className="grid gap-5 pb-2">
          {!guest && (
            <p
              role="alert"
              className="text-body-regular text-text-error-primary"
            >
              We couldn&apos;t connect to your account.
            </p>
          )}
          {guest && (
            <Button
              onPress={() => {
                const path = location.pathname + location.search;
                const back = "/studio/return?" + new URLSearchParams({ path });
                location.assign(
                  storefrontUrl(
                    "/login?" + new URLSearchParams({ redirect: back }),
                  ),
                );
              }}
            >
              Sign in
            </Button>
          )}
          <Button color="secondary" onPress={reload}>
            {guest ? "I've signed in" : "Try again"}
          </Button>
        </div>
      </ModalBody>
    </Modal>
  );
}
