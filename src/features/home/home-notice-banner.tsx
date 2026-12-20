"use client";

import { AnimatePresence, motion } from "framer-motion";
import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { usePrefersReducedMotion } from "@/lib/react/use-prefers-reduced-motion";
import { routes } from "@/lib/routes";

import { getHomeSectionEnterProps } from "./home-motion";

export type NoticeItem = {
  id: string;
  title: string;
};

type HomeNoticeBannerProps = {
  notices: readonly NoticeItem[];
  enterDelayMs?: number;
};

type SlideDirection = 1 | -1;

const SLIDE_EASE = [0.4, 0, 0.2, 1] as const;
const REDUCED_MOTION_TRANSITION = { duration: 0 } as const;
const SLIDE_TRANSITION = {
  x: { duration: 0.75, ease: SLIDE_EASE },
  opacity: { duration: 0.55, ease: "easeInOut" },
} as const;

const slideVariants = {
  enter: (direction: SlideDirection) => ({
    x: direction > 0 ? "100%" : "-100%",
    opacity: 0,
  }),
  center: {
    x: "0%",
    opacity: 1,
  },
  exit: (direction: SlideDirection) => ({
    x: direction > 0 ? "-100%" : "100%",
    opacity: 0,
  }),
};

const navButtonClassName =
  "grid size-8 shrink-0 place-items-center rounded-full text-subtle-foreground transition-colors hover:bg-background/70 hover:text-foreground dark:hover:bg-muted";

export function HomeNoticeBanner({
  notices,
  enterDelayMs,
}: HomeNoticeBannerProps) {
  const [{ index, direction }, setSlide] = useState<{
    index: number;
    direction: SlideDirection;
  }>({ index: 0, direction: 1 });
  const prefersReducedMotion = usePrefersReducedMotion();

  if (!notices.length) return null;

  const hasMultiple = notices.length > 1;
  const currentIndex = index < notices.length ? index : 0;
  const current = notices[currentIndex];

  const move = (step: SlideDirection) =>
    setSlide({
      index: (currentIndex + step + notices.length) % notices.length,
      direction: step,
    });

  const slideTransition = prefersReducedMotion
    ? REDUCED_MOTION_TRANSITION
    : SLIDE_TRANSITION;

  return (
    <section
      aria-label="공지사항"
      {...getHomeSectionEnterProps(enterDelayMs)}
      className="mt-6 sm:mt-7"
    >
      <div className="flex min-h-12 items-center gap-2 rounded-[var(--radius-lg)] bg-muted/70 px-3 py-2.5 dark:bg-card sm:min-h-13 sm:px-4">
        {hasMultiple && (
          <button
            type="button"
            aria-label="이전 공지"
            onClick={() => move(-1)}
            className={navButtonClassName}
          >
            <ChevronLeft size={16} aria-hidden="true" />
          </button>
        )}

        <div className="grid min-w-0 flex-1 grid-cols-1 overflow-hidden">
          <AnimatePresence initial={false} custom={direction}>
            <motion.div
              key={current.id}
              custom={direction}
              variants={slideVariants}
              initial="enter"
              animate="center"
              exit="exit"
              transition={slideTransition}
              className="col-start-1 row-start-1 min-w-0"
            >
              <Link
                href={routes.post(current.id)}
                className="group flex min-w-0 items-center justify-center gap-2.5 px-1"
              >
                <span className="shrink-0 rounded-full bg-background px-2.5 py-0.5 text-[11px] font-semibold tracking-tight text-muted-foreground dark:bg-muted">
                  공지
                </span>
                <span
                  aria-live={hasMultiple ? "polite" : undefined}
                  className="truncate text-sm font-medium text-foreground group-hover:underline group-hover:underline-offset-4"
                >
                  {current.title}
                </span>
              </Link>
            </motion.div>
          </AnimatePresence>
        </div>

        {hasMultiple && (
          <button
            type="button"
            aria-label="다음 공지"
            onClick={() => move(1)}
            className={navButtonClassName}
          >
            <ChevronRight size={16} aria-hidden="true" />
          </button>
        )}
      </div>
    </section>
  );
}
