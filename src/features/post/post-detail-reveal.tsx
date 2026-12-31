"use client";

import { type ReactNode, useLayoutEffect, useRef } from "react";

import { setupDetailPageReveal } from "@/lib/reveal";

type PostDetailRevealProps = {
  children: ReactNode;
  animationKey: string;
};

export function PostDetailReveal({
  children,
  animationKey,
}: PostDetailRevealProps) {
  const rootRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    return setupDetailPageReveal(root);
  }, [animationKey]);

  return <div ref={rootRef}>{children}</div>;
}
