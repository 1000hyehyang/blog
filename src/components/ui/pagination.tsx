"use client";

// Interaction reference: https://beui.dev/components/motion/pagination
import {
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
} from "lucide-react";
import {
  AnimatePresence,
  LayoutGroup,
  motion,
  useIsPresent,
} from "framer-motion";
import Link from "next/link";
import {
  type ComponentPropsWithRef,
  type ReactNode,
  useId,
  useState,
} from "react";
import { usePrefersReducedMotion } from "@/lib/react/use-prefers-reduced-motion";
import { cn } from "@/lib/utils";

type PaginationItem = number | "ellipsis-start" | "ellipsis-end";

export interface PaginationLinkBase {
  pathname: string;
  query?: Record<string, string>;
}

const EASE_OUT = [0.16, 1, 0.3, 1] as const;
const SPRING_LAYOUT = {
  type: "spring",
  stiffness: 360,
  damping: 32,
  mass: 0.6,
} as const;

const CONTROL =
  "relative inline-flex h-8 min-w-8 items-center justify-center rounded-full px-2 text-sm tabular-nums sm:h-9 sm:min-w-9 outline-none transition-[color,background-color,transform] duration-150 ease-out focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.94] motion-reduce:active:scale-100";

function buildHref(base: PaginationLinkBase, target: number) {
  const params = new URLSearchParams(base.query);
  if (target > 1) params.set("page", String(target));
  else params.delete("page");
  const search = params.toString();
  return search ? `${base.pathname}?${search}` : base.pathname;
}

export function paginationRange(
  page: number,
  totalPages: number,
  siblings = 1,
  boundaries = 1,
): PaginationItem[] {
  const range = (start: number, end: number) =>
    Array.from(
      { length: Math.max(0, end - start + 1) },
      (_, index) => start + index,
    );
  const slots = boundaries * 2 + siblings * 2 + 3;
  if (totalPages <= slots) return range(1, totalPages);

  const left = Math.max(page - siblings, boundaries);
  const right = Math.min(page + siblings, totalPages - boundaries);
  const showStart = left > boundaries + 2;
  const showEnd = right < totalPages - (boundaries + 1);

  if (!showStart && showEnd) {
    return [
      ...range(1, siblings * 2 + boundaries + 2),
      "ellipsis-end",
      ...range(totalPages - boundaries + 1, totalPages),
    ];
  }
  if (showStart && !showEnd) {
    return [
      ...range(1, boundaries),
      "ellipsis-start",
      ...range(totalPages - (boundaries + 1 + siblings * 2), totalPages),
    ];
  }
  return [
    ...range(1, boundaries),
    "ellipsis-start",
    ...range(left, right),
    "ellipsis-end",
    ...range(totalPages - boundaries + 1, totalPages),
  ];
}

type GateProps = {
  inert: boolean;
  style: { pointerEvents: "auto" | "none" };
};

function PresenceGate({
  children,
}: {
  children: (gate: GateProps) => ReactNode;
}) {
  const isPresent = useIsPresent();
  return children({
    inert: !isPresent,
    style: { pointerEvents: isPresent ? "auto" : "none" },
  });
}

export interface PaginationProps extends Omit<
  ComponentPropsWithRef<"nav">,
  "onChange" | "children"
> {
  totalPages: number;
  page?: number;
  defaultPage?: number;
  disabled?: boolean;
  onPageChange?: (page: number) => void;
  siblings?: number;
  boundaries?: number;
  jump?: number;
  href?: PaginationLinkBase;
}

export function Pagination({
  totalPages,
  page,
  defaultPage = 1,
  disabled = false,
  onPageChange,
  siblings = 1,
  boundaries = 1,
  jump = 5,
  href,
  className,
  "aria-label": ariaLabel = "페이지 탐색",
  ...props
}: PaginationProps) {
  const id = useId();
  const reduce = usePrefersReducedMotion();
  const total = Math.max(1, Math.floor(totalPages));
  const clamp = (value: number) =>
    Math.min(total, Math.max(1, Math.round(value)));
  const [internal, setInternal] = useState(() => clamp(defaultPage));
  const current = clamp(page ?? internal);

  const go = (next: number) => {
    const target = clamp(next);
    if (disabled || target === current) return;
    if (page === undefined) setInternal(target);
    onPageChange?.(target);
  };

  const control = (
    target: number,
    {
      label,
      current: isCurrent = false,
      disabled: controlDisabled = false,
      className: controlClass,
      children,
      gate,
    }: {
      label: string;
      current?: boolean;
      disabled?: boolean;
      className?: string;
      children: ReactNode;
      gate?: GateProps;
    },
  ) => {
    const isDisabled = disabled || controlDisabled;
    const shared = {
      ...gate,
      "aria-label": label,
      "aria-current": isCurrent ? ("page" as const) : undefined,
      className: cn(CONTROL, controlClass),
      children,
    };

    if (href && !isDisabled) {
      return (
        <Link
          href={buildHref(href, target)}
          onClick={(event) => {
            if (
              event.defaultPrevented ||
              event.metaKey ||
              event.ctrlKey ||
              event.shiftKey ||
              event.altKey
            )
              return;
            go(target);
          }}
          {...shared}
        />
      );
    }

    return (
      <button
        type="button"
        disabled={isDisabled}
        onClick={() => go(target)}
        {...shared}
      />
    );
  };

  const items = paginationRange(current, total, siblings, boundaries);
  const fade = { duration: reduce ? 0.12 : 0.16, ease: EASE_OUT };

  return (
    <nav
      {...props}
      aria-label={ariaLabel}
      className={cn("flex justify-center", className)}
    >
      <LayoutGroup id={id}>
        <ul className="relative flex items-center gap-0.5 sm:gap-1">
          <li>
            {control(current - 1, {
              label: "이전 페이지",
              disabled: current === 1,
              className:
                "text-muted-foreground hover:text-foreground disabled:pointer-events-none disabled:opacity-40",
              children: <ChevronLeft aria-hidden="true" className="size-4" />,
            })}
          </li>
          <AnimatePresence mode="popLayout" initial={false}>
            {items.map((item) => {
              if (typeof item !== "number") {
                const back = item === "ellipsis-start";
                const Chevrons = back ? ChevronsLeft : ChevronsRight;
                return (
                  <motion.li
                    key={item}
                    layout={reduce ? false : "position"}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0, transition: fade }}
                    transition={{ layout: SPRING_LAYOUT, opacity: fade }}
                  >
                    <PresenceGate>
                      {(gate) =>
                        control(current + (back ? -jump : jump), {
                          gate,
                          label: back
                            ? `${jump}페이지 이전`
                            : `${jump}페이지 다음`,
                          className:
                            "group text-muted-foreground hover:text-foreground",
                          children: (
                            <>
                              <span
                                aria-hidden="true"
                                className="transition-[opacity,transform] duration-150 ease-out group-hover:scale-75 group-hover:opacity-0 group-focus-visible:scale-75 group-focus-visible:opacity-0 motion-reduce:transform-none"
                              >
                                …
                              </span>
                              <Chevrons
                                aria-hidden="true"
                                className="absolute size-4 scale-75 opacity-0 transition-[opacity,transform] duration-150 ease-out group-hover:scale-100 group-hover:opacity-100 group-focus-visible:scale-100 group-focus-visible:opacity-100 motion-reduce:transform-none"
                              />
                            </>
                          ),
                        })
                      }
                    </PresenceGate>
                  </motion.li>
                );
              }

              const isCurrent = item === current;
              return (
                <motion.li
                  key={item}
                  layout={reduce ? false : "position"}
                  initial={{ opacity: 0, scale: reduce ? 1 : 0.8 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{
                    opacity: 0,
                    scale: reduce ? 1 : 0.8,
                    transition: fade,
                  }}
                  transition={{
                    layout: SPRING_LAYOUT,
                    opacity: fade,
                    scale: SPRING_LAYOUT,
                  }}
                >
                  <PresenceGate>
                    {(gate) =>
                      control(item, {
                        gate,
                        label: `${item}페이지`,
                        current: isCurrent,
                        className: isCurrent
                          ? "font-medium text-background"
                          : "text-muted-foreground hover:bg-foreground/[0.05] hover:text-foreground",
                        children: (
                          <>
                            {isCurrent ? (
                              <motion.span
                                aria-hidden="true"
                                layoutId={
                                  reduce ? undefined : "pagination-current"
                                }
                                transition={SPRING_LAYOUT}
                                className="absolute inset-0 rounded-full bg-foreground"
                              />
                            ) : null}
                            <span className="relative">{item}</span>
                          </>
                        ),
                      })
                    }
                  </PresenceGate>
                </motion.li>
              );
            })}
          </AnimatePresence>
          <li>
            {control(current + 1, {
              label: "다음 페이지",
              disabled: current === total,
              className:
                "text-muted-foreground hover:text-foreground disabled:pointer-events-none disabled:opacity-40",
              children: <ChevronRight aria-hidden="true" className="size-4" />,
            })}
          </li>
        </ul>
      </LayoutGroup>
    </nav>
  );
}
