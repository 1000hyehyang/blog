"use client";

import { type ReactNode, useLayoutEffect, useRef } from "react";

import { setupCardGridReveal } from "@/lib/reveal";

type RevealGridProps = {
  children: ReactNode;
  className: string;
  animationKey: string;
};

export function RevealGrid({
  children,
  className,
  animationKey,
}: RevealGridProps) {
  const gridRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const grid = gridRef.current;
    if (!grid) return;

    return setupCardGridReveal(grid);
  }, [animationKey]);

  return (
    <div ref={gridRef} className={className}>
      {children}
    </div>
  );
}
