"use client";
import Link from "next/link";
import {
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import styles from "./writer.module.css";

function useIconTooltip<T extends HTMLElement>(disabled?: boolean) {
  const id = useId();
  const ref = useRef<T>(null);
  const [position, setPosition] = useState<{
    left: number;
    top: number;
  } | null>(null);

  function show() {
    if (disabled) return;
    const box = ref.current!.getBoundingClientRect();
    setPosition({
      left: Math.max(64, Math.min(innerWidth - 64, box.x + box.width / 2)),
      top: box.bottom + 8,
    });
  }

  function hide() {
    setPosition(null);
  }

  return { id, ref, position, show, hide };
}

function TooltipPortal({
  id,
  label,
  position,
}: {
  id: string;
  label: string;
  position: { left: number; top: number } | null;
}) {
  if (!position) return null;
  return createPortal(
    <span role="tooltip" id={id} className={styles.tooltip} style={position}>
      {label}
    </span>,
    document.body,
  );
}

export function IconButton({
  label,
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  const { id, ref, position, show, hide } = useIconTooltip<HTMLButtonElement>(
    props.disabled,
  );
  return (
    <>
      <button
        {...props}
        ref={ref}
        type="button"
        aria-label={label}
        aria-describedby={position ? id : undefined}
        onPointerEnter={(event) => {
          if (event.pointerType !== "touch") show();
        }}
        onPointerLeave={hide}
        onFocus={show}
        onBlur={hide}
        onKeyDown={(event) => {
          if (event.key === "Escape") hide();
          props.onKeyDown?.(event);
        }}
      >
        {children}
      </button>
      <TooltipPortal id={id} label={label} position={position} />
    </>
  );
}

export function IconLink({
  href,
  label,
  className,
  children,
}: {
  href: string;
  label: string;
  className?: string;
  children: ReactNode;
}) {
  const { id, ref, position, show, hide } = useIconTooltip<HTMLAnchorElement>();
  return (
    <>
      <Link
        href={href}
        ref={ref}
        className={className}
        aria-label={label}
        aria-describedby={position ? id : undefined}
        onPointerEnter={(event) => {
          if (event.pointerType !== "touch") show();
        }}
        onPointerLeave={hide}
        onFocus={show}
        onBlur={hide}
        onKeyDown={(event) => {
          if (event.key === "Escape") hide();
        }}
      >
        {children}
      </Link>
      <TooltipPortal id={id} label={label} position={position} />
    </>
  );
}
