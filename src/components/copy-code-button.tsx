"use client";

import { Check, Copy } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { cn } from "@/lib/utils";

type CopyCodeButtonProps = {
  code: string;
  placement?: "floating" | "header";
};

export function CopyCodeButton({
  code,
  placement = "floating",
}: CopyCodeButtonProps) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
    } catch {
      return;
    }

    setCopied(true);
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      setCopied(false);
    }, 1500);
  }

  return (
    <button
      type="button"
      onClick={copy}
      aria-label="코드 복사"
      className={cn(
        "grid size-7 shrink-0 place-items-center rounded-md bg-card text-subtle-foreground transition hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100 group-focus-within:opacity-100",
        placement === "floating" && "absolute right-2 top-2 z-10",
        copied ? "opacity-100" : "opacity-0",
      )}
    >
      {copied ? <Check size={13} /> : <Copy size={13} />}
    </button>
  );
}
