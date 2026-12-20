"use client";

import { useEffect, useState } from "react";

import { usePrefersReducedMotion } from "@/lib/react/use-prefers-reduced-motion";

const RIPPLE_DURATION_MS = 650;

type Ripple = { id: number; x: number; y: number };

export function ClickRipple() {
  const prefersReducedMotion = usePrefersReducedMotion();
  const [ripples, setRipples] = useState<Ripple[]>([]);

  useEffect(() => {
    if (prefersReducedMotion) return;

    let nextRippleId = 0;
    const timeoutIds = new Set<number>();

    function handlePointerDown(event: PointerEvent) {
      if (event.button !== 0) return;

      const id = nextRippleId;
      nextRippleId += 1;
      setRipples((current) => [
        ...current,
        { id, x: event.clientX, y: event.clientY },
      ]);

      const timeoutId = window.setTimeout(() => {
        setRipples((current) => current.filter((ripple) => ripple.id !== id));
        timeoutIds.delete(timeoutId);
      }, RIPPLE_DURATION_MS);
      timeoutIds.add(timeoutId);
    }

    window.addEventListener("pointerdown", handlePointerDown, {
      passive: true,
    });
    return () => {
      window.removeEventListener("pointerdown", handlePointerDown);
      timeoutIds.forEach((timeoutId) => window.clearTimeout(timeoutId));
      setRipples([]);
    };
  }, [prefersReducedMotion]);

  if (prefersReducedMotion || !ripples.length) return null;

  return (
    <div
      aria-hidden
      className="pointer-events-none fixed inset-0 z-[9999] overflow-hidden"
    >
      {ripples.map((ripple) => (
        <span
          key={ripple.id}
          className="click-ripple"
          style={{ left: ripple.x, top: ripple.y }}
        />
      ))}
    </div>
  );
}
