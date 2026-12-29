"use client";

import Image from "next/image";
import albumoLogo from "../../../public/albumo-logo.png";
import {
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
} from "@/components/base/modal/modal";
import { Button } from "@/components/base/buttons/button";
import { StudioLoader } from "@/components/StudioLoader";
import { DesignApproval, type DesignReview } from "./PrintChecks";

export function CustomerApproval({
  title,
  open,
  onOpenChange,
  adding,
  canContinue,
  onContinue,
  revision,
  cartRevision,
  review,
  error,
}: {
  title: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  adding: boolean;
  canContinue: boolean;
  onContinue: () => Promise<void>;
  revision: number;
  cartRevision?: number;
  review: DesignReview;
  error: string;
}) {
  return (
    <Modal
      isOpen={open}
      onOpenChange={(open) => {
        if (!adding) onOpenChange(open);
      }}
      isDismissable={!adding}
      isKeyboardDismissDisabled={adding}
      size="lg"
      className="gap-4 bg-background-primary-default py-6 sm:py-8 [&_[data-text]]:inline-flex [&_[data-text]]:items-center [&_[data-text]]:gap-2"
    >
      <div className="shrink-0 px-6 sm:px-8">
        <Image src={albumoLogo} alt="Albumo" className="h-auto w-28" />
      </div>
      <ModalHeader
        title={<span className="text-title-1-medium">One last look</span>}
        showCloseButton={!adding}
        className="px-6 sm:px-8"
      />
      <ModalBody className="px-6 sm:px-8">
        {adding ? (
          <StudioLoader label="Opening your cart" />
        ) : (
          <div className="grid gap-5">
            <p className="text-body-medium text-text-primary">{title}</p>
            {cartRevision !== undefined && (
              <p className="text-body-2-regular text-text-secondary">
                {revision > cartRevision
                  ? `Update your cart from version ${cartRevision} to version ${revision}.`
                  : `Version ${revision} is already in your cart.`}
              </p>
            )}
            <DesignApproval review={review} />
            {error && (
              <p
                role="alert"
                className="text-body-regular text-text-error-primary"
              >
                {error}
              </p>
            )}
          </div>
        )}
      </ModalBody>
      <ModalFooter className="flex-row items-center justify-between px-6 sm:justify-between sm:px-8">
        <Button
          color="tertiary"
          isDisabled={adding}
          onPress={() => onOpenChange(false)}
        >
          Back to preview
        </Button>
        <Button
          isLoading={adding}
          isDisabled={!canContinue}
          onPress={onContinue}
        >
          {cartRevision === undefined ? "Add to cart" : "Update cart"}
        </Button>
      </ModalFooter>
    </Modal>
  );
}
