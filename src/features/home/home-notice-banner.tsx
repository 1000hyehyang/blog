"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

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

const navButtonClassName =
  "grid size-8 shrink-0 place-items-center rounded-full text-subtle-foreground transition-colors hover:bg-background/70 hover:text-foreground dark:hover:bg-muted";

export function HomeNoticeBanner({
  notices,
  enterDelayMs,
}: HomeNoticeBannerProps) {
  const [index, setIndex] = useState(0);

  if (!notices.length) return null;

  const hasMultiple = notices.length > 1;
  const currentIndex = index < notices.length ? index : 0;
  const current = notices[currentIndex];

  const showPrevious = () =>
    setIndex((currentIndex - 1 + notices.length) % notices.length);
  const showNext = () => setIndex((currentIndex + 1) % notices.length);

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
            onClick={showPrevious}
            className={navButtonClassName}
          >
            <ChevronLeft size={16} aria-hidden="true" />
          </button>
        )}

        <Link
          href={routes.post(current.id)}
          className="group flex min-w-0 flex-1 items-center justify-center gap-2.5 px-1"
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

        {hasMultiple && (
          <button
            type="button"
            aria-label="다음 공지"
            onClick={showNext}
            className={navButtonClassName}
          >
            <ChevronRight size={16} aria-hidden="true" />
          </button>
        )}
      </div>
    </section>
  );
}
