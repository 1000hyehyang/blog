"use client";

export default function ContentError({
  reset,
  title = "콘텐츠를 불러오지 못했습니다",
  description = "잠시 후 다시 시도해 주세요.",
}: {
  reset: () => void;
  title?: string;
  description?: string;
}) {
  return (
    <div className="page-shell grid min-h-[60vh] place-items-center text-center">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{description}</p>
        <button
          type="button"
          data-slot="content-error-retry"
          onClick={reset}
          className="mt-6 inline-flex rounded-full border border-border px-5 py-2.5 text-xs font-medium text-foreground transition-colors hover:bg-muted"
        >
          다시 시도
        </button>
      </div>
    </div>
  );
}
