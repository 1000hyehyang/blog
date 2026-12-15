"use client";

// Interaction reference: https://beui.dev/components/motion/popover/gooey
import {
  animate,
  motion,
  useMotionValue,
  useMotionValueEvent,
} from "framer-motion";
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { createPortal } from "react-dom";
import {
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
} from "@/domain/comment-limits";
import { usePrefersReducedMotion } from "@/lib/react/use-prefers-reduced-motion";
import styles from "./discussion.module.css";

const titles = {
  edit: "댓글 수정",
  reveal: "비밀댓글 보기",
  delete: "댓글 삭제",
};

type Side = "top" | "bottom";

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
  r: number;
}

interface Geo {
  layerW: number;
  layerH: number;
  left: number;
  top: number;
  trigger: Rect;
  panel: Rect;
}

interface Layout {
  originLeft: number;
  originTop: number;
  triggerW: number;
  triggerH: number;
  panelW: number;
  panelH: number;
  panelX: number;
  side: Side;
}

const GOO_OPEN_SPRING = {
  type: "spring",
  visualDuration: 0.3,
  bounce: 0.15,
} as const;
const GOO_CLOSE_SPRING = {
  type: "spring",
  visualDuration: 0.21,
  bounce: 0.15,
} as const;
const FADE_IN = { duration: 0.15 } as const;
const FADE_OUT = { duration: 0.12 } as const;
const SIDE_OFFSET = 12;
const PANEL_RADIUS = 16;
const GOO_STRENGTH = 8;
const LAYER_PADDING = 16;

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function buildGeo(
  tW: number,
  tH: number,
  cW: number,
  cH: number,
  side: Side,
  px: number,
  gap: number,
  panelRadius: number,
): Geo {
  const py = side === "bottom" ? tH + gap : -(gap + cH);
  const minX = Math.min(0, px);
  const minY = Math.min(0, py);
  const maxX = Math.max(tW, px + cW);
  const maxY = Math.max(tH, py + cH);
  const left = minX - LAYER_PADDING;
  const top = minY - LAYER_PADDING;
  const layerW = maxX - minX + LAYER_PADDING * 2;
  const layerH = maxY - minY + LAYER_PADDING * 2;
  const triggerRadius = Math.min(tH / 2, panelRadius);

  return {
    layerW,
    layerH,
    left,
    top,
    trigger: { x: -left, y: -top, w: tW, h: tH, r: triggerRadius },
    panel: { x: px - left, y: py - top, w: cW, h: cH, r: panelRadius },
  };
}

function rectAtProgress(geo: Geo, progress: number): Rect {
  const t = Math.max(0, progress);
  const { trigger, panel } = geo;
  return {
    x: lerp(trigger.x, panel.x, t),
    y: lerp(trigger.y, panel.y, t),
    w: lerp(trigger.w, panel.w, t),
    h: lerp(trigger.h, panel.h, t),
    r: lerp(trigger.r, panel.r, t),
  };
}

function clipForProgress(geo: Geo, progress: number) {
  const rect = rectAtProgress(geo, progress);
  const top = rect.y;
  const right = geo.layerW - (rect.x + rect.w);
  const bottom = geo.layerH - (rect.y + rect.h);
  const left = rect.x;
  return `inset(${top}px ${right}px ${bottom}px ${left}px round ${rect.r}px)`;
}

function roundedRectPath(rect: Rect) {
  const radius = Math.max(0, Math.min(rect.r, rect.w / 2, rect.h / 2));
  const n = (value: number) => value.toFixed(3);
  const x1 = rect.x;
  const y1 = rect.y;
  const x2 = rect.x + rect.w;
  const y2 = rect.y + rect.h;
  const arc = `A${n(radius)} ${n(radius)} 0 0 1`;

  return (
    `M${n(x1 + radius)} ${n(y1)}` +
    `H${n(x2 - radius)}${arc} ${n(x2)} ${n(y1 + radius)}` +
    `V${n(y2 - radius)}${arc} ${n(x2 - radius)} ${n(y2)}` +
    `H${n(x1 + radius)}${arc} ${n(x1)} ${n(y2 - radius)}` +
    `V${n(y1 + radius)}${arc} ${n(x1 + radius)} ${n(y1)}Z`
  );
}

function triggerCutout(geo: Geo) {
  const layer = { x: 0, y: 0, w: geo.layerW, h: geo.layerH, r: 0 };
  return `path(evenodd, "${roundedRectPath(layer)} ${roundedRectPath(geo.trigger)}")`;
}

function sameLayout(a: Layout | null, b: Layout) {
  return (
    a?.originLeft === b.originLeft &&
    a.originTop === b.originTop &&
    a.triggerW === b.triggerW &&
    a.triggerH === b.triggerH &&
    a.panelW === b.panelW &&
    a.panelH === b.panelH &&
    a.panelX === b.panelX &&
    a.side === b.side
  );
}

function consumeNextClick(source: Event) {
  const swallow = (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    release();
  };
  const restart = (event: Event) => {
    if (event !== source) release();
  };
  const release = () => {
    window.removeEventListener("click", swallow, true);
    window.removeEventListener("pointerdown", restart, true);
    window.removeEventListener("pointercancel", restart, true);
    window.removeEventListener("keydown", release, true);
  };
  window.addEventListener("click", swallow, true);
  window.addEventListener("pointerdown", restart, true);
  window.addEventListener("pointercancel", restart, true);
  window.addEventListener("keydown", release, true);
}

export type Prompt = {
  action: keyof typeof titles;
  anchor: HTMLElement;
};

type Props = Prompt & {
  busy: boolean;
  close: () => void;
  confirm: (password: string) => Promise<void>;
};

export function PasswordPrompt({
  action,
  anchor,
  busy,
  close,
  confirm,
}: Props) {
  const reduce = usePrefersReducedMotion();
  const gooId = useId().replace(/:/g, "");
  const [open, setOpen] = useState(true);
  const [error, setError] = useState("");
  const [layout, setLayout] = useState<Layout | null>(null);

  const measureRef = useRef<HTMLDivElement>(null);
  const triggerPillRef = useRef<HTMLDivElement>(null);
  const blobRef = useRef<HTMLDivElement>(null);
  const clipRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const geoRef = useRef<Geo | null>(null);
  const sideRef = useRef<Side | null>(null);
  const focusedRef = useRef(false);
  const closeRef = useRef(close);

  const progress = useMotionValue(reduce ? 1 : 0);
  const fade = useMotionValue(reduce ? 0 : 1);

  const container = anchor.closest("section") ?? document.body;

  useLayoutEffect(() => {
    closeRef.current = close;
  });

  const measure = useCallback(() => {
    const content = measureRef.current;
    if (!content) return;

    const anchorRect = anchor.getBoundingClientRect();
    const containerRect = container.getBoundingClientRect();
    const viewport = window.visualViewport;
    const viewportWidth = document.documentElement.clientWidth;

    const triggerW = Math.max(anchorRect.width + 12, 36);
    const triggerH = Math.min(anchorRect.height, 26);
    const pillLeft = anchorRect.left + (anchorRect.width - triggerW) / 2;
    const pillTop = anchorRect.top + (anchorRect.height - triggerH) / 2;

    const panelW = content.offsetWidth;
    const panelH = content.offsetHeight;

    const idealLeft = anchorRect.left + anchorRect.width / 2 - panelW / 2;
    const clampedLeft = Math.max(
      12,
      Math.min(idealLeft, viewportWidth - panelW - 12),
    );
    const panelX = clampedLeft - pillLeft;

    if (sideRef.current === null) {
      const minTop = (viewport?.offsetTop ?? 0) + 8;
      const maxBottom = minTop + (viewport?.height ?? window.innerHeight) - 16;
      const belowBottom = pillTop + triggerH + SIDE_OFFSET + panelH;
      const aboveTop = pillTop - SIDE_OFFSET - panelH;
      sideRef.current =
        belowBottom <= maxBottom || aboveTop < minTop ? "bottom" : "top";
    }

    const next: Layout = {
      originLeft: pillLeft - containerRect.left,
      originTop: pillTop - containerRect.top,
      triggerW,
      triggerH,
      panelW,
      panelH,
      panelX,
      side: sideRef.current,
    };
    setLayout((current) => (sameLayout(current, next) ? current : next));
  }, [anchor, container]);

  useLayoutEffect(() => {
    measure();
    const content = measureRef.current;
    const observer = new ResizeObserver(measure);
    observer.observe(anchor);
    if (content) observer.observe(content);
    window.addEventListener("resize", measure);
    window.visualViewport?.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
      window.visualViewport?.removeEventListener("resize", measure);
    };
  }, [anchor, measure]);

  useLayoutEffect(() => {
    if (!layout || focusedRef.current) return;
    focusedRef.current = true;
    inputRef.current?.focus({ preventScroll: true });
  }, [layout]);

  const geo = useMemo(
    () =>
      buildGeo(
        layout?.triggerW ?? 0,
        layout?.triggerH ?? 0,
        layout?.panelW ?? 0,
        layout?.panelH ?? 0,
        layout?.side ?? "bottom",
        layout?.panelX ?? 0,
        SIDE_OFFSET,
        PANEL_RADIUS,
      ),
    [layout],
  );

  const renderFrame = useCallback((g: Geo | null, p: number) => {
    if (!g || g.trigger.w === 0) return;
    const clip = clipForProgress(g, p);
    if (blobRef.current) blobRef.current.style.clipPath = clip;
    if (clipRef.current) clipRef.current.style.clipPath = clip;
    if (triggerPillRef.current) {
      const pillOpacity =
        p <= 0.72 ? 1 : p >= 0.94 ? 0 : (0.94 - p) / (0.94 - 0.72);
      triggerPillRef.current.style.opacity = String(pillOpacity);
    }
  }, []);

  useLayoutEffect(() => {
    geoRef.current = geo;
    renderFrame(geo, progress.get());
  }, [geo, progress, renderFrame]);

  useMotionValueEvent(progress, "change", (p) =>
    renderFrame(geoRef.current, p),
  );

  useEffect(() => {
    let cancelled = false;
    if (!reduce) {
      fade.set(1);
      const animation = animate(
        progress,
        open ? 1 : 0,
        open ? GOO_OPEN_SPRING : GOO_CLOSE_SPRING,
      );
      if (!open) {
        void animation.then(() => {
          if (!cancelled) closeRef.current();
        });
      }
      return () => {
        cancelled = true;
        animation.stop();
      };
    }

    if (open) {
      progress.set(1);
      const animation = animate(fade, 1, FADE_IN);
      return () => animation.stop();
    }

    const animation = animate(fade, 0, FADE_OUT);
    void animation.then(() => {
      if (!cancelled) closeRef.current();
    });
    return () => {
      cancelled = true;
      animation.stop();
    };
  }, [open, progress, fade, reduce]);

  const requestClose = useCallback(
    (restoreFocus = false) => {
      if (restoreFocus) {
        const focused = document.activeElement;
        if (
          focused instanceof HTMLElement &&
          measureRef.current?.contains(focused)
        ) {
          anchor.focus({ preventScroll: true });
        }
      }
      setOpen(false);
    },
    [anchor],
  );

  useEffect(() => {
    if (!open) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      requestClose(true);
    };

    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (measureRef.current?.contains(target)) return;
      if (anchor.contains(target)) {
        consumeNextClick(event);
      }
      requestClose(false);
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("pointerdown", onPointerDown, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("pointerdown", onPointerDown, true);
    };
  }, [open, anchor, requestClose]);

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !open) return;
    const password = String(new FormData(event.currentTarget).get("password"));
    if (password.trim().length < PASSWORD_MIN_LENGTH)
      return setError(
        `비밀번호는 ${PASSWORD_MIN_LENGTH}자 이상 입력해 주세요.`,
      );
    setError("");
    try {
      await confirm(password);
      close();
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "잠시 문제가 생겼어요. 다시 시도해 주세요.",
      );
    }
  }

  return createPortal(
    <div
      className={styles.promptPortal}
      style={{
        visibility: layout ? "visible" : "hidden",
        transform: `translate3d(${layout?.originLeft ?? 0}px, ${layout?.originTop ?? 0}px, 0)`,
      }}
    >
      <motion.div className={styles.promptStage} style={{ opacity: fade }}>
        <svg aria-hidden width="0" height="0" className="absolute">
          <defs>
            <filter id={gooId} x="-50%" y="-50%" width="200%" height="200%">
              <feGaussianBlur
                in="SourceGraphic"
                stdDeviation={GOO_STRENGTH}
                result="blur"
              />
              <feColorMatrix
                in="blur"
                mode="matrix"
                values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 22 -10"
                result="goo"
              />
              <feComposite in="SourceGraphic" in2="goo" operator="atop" />
            </filter>
          </defs>
        </svg>

        <div
          aria-hidden
          className={styles.promptGooLayer}
          style={{
            left: geo.left,
            top: geo.top,
            width: geo.layerW,
            height: geo.layerH,
            filter: reduce ? undefined : `url(#${gooId})`,
            clipPath: layout ? triggerCutout(geo) : undefined,
          }}
        >
          <div
            ref={triggerPillRef}
            className={styles.promptGooShape}
            style={{
              left: geo.trigger.x,
              top: geo.trigger.y,
              width: geo.trigger.w,
              height: geo.trigger.h,
              borderRadius: geo.trigger.r,
            }}
          />
          <div
            ref={blobRef}
            className={styles.promptGooShape}
            style={{
              inset: 0,
              clipPath: layout
                ? clipForProgress(geo, progress.get())
                : undefined,
            }}
          />
        </div>

        <div
          className={styles.promptContentLayer}
          style={{
            left: geo.left,
            top: geo.top,
            width: geo.layerW,
            height: geo.layerH,
          }}
        >
          <div
            ref={clipRef}
            inert={!open}
            className={styles.promptClip}
            style={{
              clipPath: layout
                ? clipForProgress(geo, progress.get())
                : undefined,
              pointerEvents: open ? "auto" : "none",
            }}
          >
            <div
              ref={measureRef}
              role="dialog"
              aria-label={titles[action]}
              className={styles.passwordPrompt}
              style={{
                left: geo.panel.x,
                top: geo.panel.y,
              }}
            >
              <form onSubmit={send}>
                <fieldset disabled={busy}>
                  <input
                    ref={inputRef}
                    type="password"
                    name="password"
                    aria-label="비밀번호"
                    placeholder="비밀번호"
                    autoComplete="off"
                    minLength={PASSWORD_MIN_LENGTH}
                    maxLength={PASSWORD_MAX_LENGTH}
                    required
                  />
                  <button type="submit">확인</button>
                </fieldset>
                {error && <p role="alert">{error}</p>}
              </form>
            </div>
          </div>
        </div>
      </motion.div>
    </div>,
    container,
  );
}
