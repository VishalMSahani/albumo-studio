"use client";
import { useEffect, useRef, useState } from "react";
import type { AlbumDocument } from "./document";
import {
  canPasteObject,
  deleteObject,
  objectPage,
  pasteObject,
  patchObjectPage,
  readObject,
  shiftObjectLayer,
  type ClipboardObject,
  type DesignActions,
  type ObjectAction,
  type ObjectTarget,
} from "./object-commands";
export function useDesignCommands({
  doc,
  scope,
  target,
  selected,
  editable,
  canUndo,
  canRedo,
  onChange,
  onSelect,
  onUndo,
  onRedo,
  onSave,
  onInfo,
  onEdit,
}: {
  doc: AlbumDocument | null;
  scope: string;
  target: ObjectTarget;
  selected: boolean;
  editable: boolean;
  canUndo: boolean;
  canRedo: boolean;
  onChange: (doc: AlbumDocument) => void;
  onSelect: (target: ObjectTarget | null) => void;
  onUndo: () => void;
  onRedo: () => void;
  onSave: () => unknown;
  onInfo: (target: ObjectTarget) => void;
  onEdit: (target: ObjectTarget) => void;
}): DesignActions {
  const clipboard = useRef<{ scope: string; item: ClipboardObject } | null>(
    null,
  );
  const [, refresh] = useState(0);
  function can(action: ObjectAction, at = target) {
    if (!doc || !editable || (!selected && at === target && action !== "paste"))
      return false;
    const page = objectPage(doc, at),
      item = readObject(doc, at);
    if (!page) return false;
    if (action === "info" || action === "copy") return !!item;
    if (page.locked) return false;
    if (action === "paste")
      return (
        clipboard.current?.scope === scope &&
        canPasteObject(doc, at, clipboard.current.item)
      );
    if (action === "duplicate")
      return !!item && canPasteObject(doc, at, item, true);
    if (action === "edit") return item?.kind === "text";
    return !!item;
  }
  function run(action: ObjectAction, at = target) {
    if (!doc || !can(action, at)) return;
    const item = readObject(doc, at);
    if (action === "copy" || action === "cut") {
      clipboard.current = { scope, item: structuredClone(item!) };
      refresh((n) => n + 1);
      if (action === "copy") return;
    }
    if (action === "cut" || action === "delete") {
      onChange(deleteObject(doc, at));
      onSelect(null);
      return;
    }
    if (action === "paste" || action === "duplicate") {
      const value =
        action === "duplicate"
          ? item
          : clipboard.current?.scope === scope
            ? clipboard.current.item
            : null;
      if (value) {
        const result = pasteObject(doc, at, value, action === "duplicate");
        if (result) {
          onChange(result.document);
          onSelect(result.target);
        }
      }
      return;
    }
    if (action === "forward" || action === "backward") {
      onChange(shiftObjectLayer(doc, at, action === "forward" ? 1 : -1));
      return;
    }
    if (action === "info") onInfo(at);
    if (action === "edit") onEdit(at);
  }
  useEffect(() => {
    const handle = (event: KeyboardEvent) => {
      if (!doc || !editable || event.defaultPrevented || event.isComposing)
        return;
      const element = event.target instanceof Element ? event.target : null;
      const mod = event.ctrlKey || event.metaKey,
        key = event.key.toLowerCase();
      const ownTextFormatting =
        selected &&
        mod &&
        ["b", "i", "u"].includes(key) &&
        !!element?.closest("[data-studio-text-editor]");
      if (
        element?.closest(
          "input,textarea,select,[contenteditable=true],[role=dialog],[role=menu],[role=listbox]",
        ) &&
        !ownTextFormatting
      )
        return;
      if (key === "escape") {
        onSelect(null);
        return;
      }
      if (mod && key === "z") {
        event.preventDefault();
        if (event.shiftKey ? canRedo : canUndo)
          (event.shiftKey ? onRedo : onUndo)();
        return;
      }
      if (mod && key === "y") {
        event.preventDefault();
        if (canRedo) onRedo();
        return;
      }
      if (mod && key === "s") {
        event.preventDefault();
        void onSave();
        return;
      }
      const action = mod
        ? (
            {
              c: "copy",
              x: "cut",
              v: "paste",
              d: "duplicate",
              "[": "backward",
              "]": "forward",
            } as Record<string, ObjectAction>
          )[key]
        : key === "delete" || key === "backspace"
          ? "delete"
          : undefined;
      if (action) {
        if (can(action)) {
          event.preventDefault();
          run(action);
        } else if (mod && ["d", "x", "v"].includes(key)) event.preventDefault();
        return;
      }
      if (selected && mod && ["b", "i", "u"].includes(key)) {
        const item = readObject(doc, target);
        if (item?.kind !== "text" || objectPage(doc, target)?.locked) return;
        event.preventDefault();
        const field =
          key === "b" ? "bold" : key === "i" ? "italic" : "underline";
        const page = objectPage(doc, target)!;
        onChange(
          patchObjectPage(doc, target.page, {
            textBlocks: page.textBlocks?.map((t) =>
              t.id === target.selection.id ? { ...t, [field]: !t[field] } : t,
            ),
          }),
        );
      }
    };
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  });
  return { run, can };
}
