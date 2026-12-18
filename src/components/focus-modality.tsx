"use client";

import { useEffect } from "react";

const INPUT_MODALITY_ATTR = "data-input-modality";
const KEYBOARD_NAVIGATION_KEYS = new Set([
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "Home",
  "End",
  "PageUp",
  "PageDown",
]);

const NON_TEXT_INPUT_TYPES = new Set([
  "button",
  "checkbox",
  "radio",
  "reset",
  "submit",
]);

function isTextInput(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable || target.tagName === "TEXTAREA") return true;
  return (
    target instanceof HTMLInputElement && !NON_TEXT_INPUT_TYPES.has(target.type)
  );
}

function isKeyboardNavigation(event: KeyboardEvent) {
  if (event.metaKey || event.ctrlKey || event.altKey) return false;
  if (event.key === "Tab") return true;
  return KEYBOARD_NAVIGATION_KEYS.has(event.key) && !isTextInput(event.target);
}

export function FocusModality() {
  useEffect(() => {
    const root = document.documentElement;

    function handleKeyDown(event: KeyboardEvent) {
      if (isKeyboardNavigation(event)) {
        root.setAttribute(INPUT_MODALITY_ATTR, "keyboard");
      }
    }

    function handlePointerDown() {
      root.removeAttribute(INPUT_MODALITY_ATTR);
    }

    window.addEventListener("keydown", handleKeyDown, true);
    window.addEventListener("pointerdown", handlePointerDown, {
      capture: true,
      passive: true,
    });
    return () => {
      window.removeEventListener("keydown", handleKeyDown, true);
      window.removeEventListener("pointerdown", handlePointerDown, true);
      root.removeAttribute(INPUT_MODALITY_ATTR);
    };
  }, []);

  return null;
}
