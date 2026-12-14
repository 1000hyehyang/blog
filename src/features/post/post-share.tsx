"use client";

import { Check, Link2 } from "lucide-react";
import Script from "next/script";
import { useEffect, useState } from "react";
import { RiKakaoTalkFill } from "react-icons/ri";
import { SiX } from "react-icons/si";

import { kakaoScript, tryShareKakao } from "@/lib/kakao-share";

const actionClass =
  "group grid size-11 place-items-center rounded-full focus-visible:ring-2 focus-visible:ring-ring";
const iconClass =
  "grid size-9 place-items-center rounded-full motion-safe:transition-transform motion-safe:group-hover:-translate-y-0.5 motion-safe:group-active:scale-95";

export function PostShare({ title, url }: { title: string; url: string }) {
  const kakaoKey = process.env.NEXT_PUBLIC_KAKAO_JS_KEY;
  const [status, setStatus] = useState<"idle" | "copied" | "manual">("idle");

  useEffect(() => {
    if (status !== "copied") return;
    const timer = window.setTimeout(() => setStatus("idle"), 2000);
    return () => window.clearTimeout(timer);
  }, [status]);

  async function copyUrl() {
    try {
      await navigator.clipboard.writeText(url);
      setStatus("copied");
    } catch {
      setStatus("manual");
    }
  }

  async function shareKakao() {
    setStatus("idle");
    if (kakaoKey && tryShareKakao(url, kakaoKey)) return;

    if (navigator.share) {
      try {
        await navigator.share({ title, url });
        return;
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") return;
      }
    }
    await copyUrl();
  }

  return (
    <div role="group" aria-label="공유하기" className="text-center">
      {kakaoKey && <Script {...kakaoScript} />}
      <div className="flex justify-center gap-2">
        <button
          type="button"
          aria-label="URL 복사"
          className={actionClass}
          onClick={copyUrl}
        >
          <span aria-hidden className={`${iconClass} bg-muted`}>
            {status === "copied" ? <Check size={18} /> : <Link2 size={18} />}
          </span>
        </button>
        <button
          type="button"
          aria-label="카카오톡으로 공유하기"
          className={actionClass}
          onClick={shareKakao}
        >
          <span
            aria-hidden
            className={`${iconClass} bg-[#fee500] text-[#371d1e]`}
          >
            <RiKakaoTalkFill size={24} />
          </span>
        </button>
        <a
          href={`https://x.com/intent/tweet?${new URLSearchParams({ text: title, url })}`}
          aria-label="X에 게시하기"
          className={actionClass}
          target="_blank"
          rel="noopener noreferrer"
        >
          <span
            aria-hidden
            className={`${iconClass} bg-black text-white dark:ring-1 dark:ring-white/25`}
          >
            <SiX size={16} />
          </span>
        </a>
      </div>
      {status === "manual" && (
        <input
          aria-label="게시글 URL"
          readOnly
          value={url}
          onFocus={(event) => event.currentTarget.select()}
          className="mt-4 w-full max-w-sm rounded-lg border bg-muted px-3 py-2 text-sm focus-visible:ring-2 focus-visible:ring-ring"
        />
      )}
    </div>
  );
}
