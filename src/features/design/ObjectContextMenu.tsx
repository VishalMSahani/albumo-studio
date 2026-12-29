"use client";
import type { ReactNode } from "react";
import {
  RiDeleteBinLine,
  RiFileCopyLine,
  RiScissorsLine,
  RiClipboardLine,
  RiInformationLine,
  RiEditLine,
  RiBringForward,
  RiSendBackward,
} from "@remixicon/react";
import {
  ContextMenuTrigger,
  ContextMenu,
  ContextMenuItem,
  ContextMenuSeparator,
} from "@/components/base/context-menu/context-menu";
import type {
  DesignActions,
  ObjectTarget,
  ObjectAction,
} from "./object-commands";
export function ObjectContextMenu({
  children,
  target,
  actions,
  onSelect,
}: {
  children: ReactNode;
  target: ObjectTarget;
  actions?: DesignActions;
  onSelect: () => void;
}) {
  if (!actions) return <>{children}</>;
  return (
    <ContextMenuTrigger
      onOpenChange={(open) => {
        if (open) onSelect();
      }}
    >
      {children}
      <ContextMenu
        aria-label={`${target.selection.kind} actions`}
        onAction={(key) => actions.run(String(key) as ObjectAction, target)}
      >
        {target.selection.kind === "text" && (
          <ContextMenuItem
            id="edit"
            icon={RiEditLine}
            isDisabled={!actions.can("edit", target)}
          >
            Edit text
          </ContextMenuItem>
        )}
        <ContextMenuItem
          id="copy"
          icon={RiFileCopyLine}
          shortcut="Ctrl+C"
          isDisabled={!actions.can("copy", target)}
        >
          Copy
        </ContextMenuItem>
        <ContextMenuItem
          id="cut"
          icon={RiScissorsLine}
          shortcut="Ctrl+X"
          isDisabled={!actions.can("cut", target)}
        >
          Cut
        </ContextMenuItem>
        <ContextMenuItem
          id="paste"
          icon={RiClipboardLine}
          shortcut="Ctrl+V"
          isDisabled={!actions.can("paste", target)}
        >
          Paste
        </ContextMenuItem>
        <ContextMenuItem
          id="duplicate"
          icon={RiFileCopyLine}
          shortcut="Ctrl+D"
          isDisabled={!actions.can("duplicate", target)}
        >
          Duplicate
        </ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem
          id="forward"
          icon={RiBringForward}
          isDisabled={!actions.can("forward", target)}
        >
          Bring forward
        </ContextMenuItem>
        <ContextMenuItem
          id="backward"
          icon={RiSendBackward}
          isDisabled={!actions.can("backward", target)}
        >
          Send backward
        </ContextMenuItem>
        <ContextMenuItem
          id="info"
          icon={RiInformationLine}
          isDisabled={!actions.can("info", target)}
        >
          Information
        </ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem
          id="delete"
          variant="danger"
          icon={RiDeleteBinLine}
          shortcut="Delete"
          isDisabled={!actions.can("delete", target)}
        >
          {target.selection.kind === "photo"
            ? "Remove photo from page"
            : "Delete"}
        </ContextMenuItem>
      </ContextMenu>
    </ContextMenuTrigger>
  );
}
