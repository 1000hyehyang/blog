"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Heart } from "lucide-react";
import { useState } from "react";
import { usePrefersReducedMotion } from "@/lib/react/use-prefers-reduced-motion";

// Interaction reference: https://beui.dev/micro-interactions/like-button
const sparks = Array.from({ length: 8 }, (_, i) => {
  const angle = (i * Math.PI) / 4;
  const radius = i % 2 ? 11 : 15;
  return { x: radius * Math.cos(angle), y: radius * Math.sin(angle) };
});

function Burst() {
  return (
    <span className="pointer-events-none absolute inset-0 text-rose-500">
      <motion.span
        className="absolute inset-0 rounded-full border-2 border-current"
        initial={{ scale: 0.3, opacity: 0.7 }}
        animate={{ scale: 1.9, opacity: 0 }}
        transition={{ duration: 0.4, ease: "easeOut" }}
      />
      {sparks.map(({ x, y }, i) => (
        <motion.span
          key={i}
          className="absolute left-1/2 top-1/2 -translate-1/2 rounded-full bg-current"
          style={{ width: i % 2 ? 3 : 4, aspectRatio: 1 }}
          initial={{ x: 0, y: 0, opacity: 0 }}
          animate={{ x, y, opacity: [0, 1, 0] }}
          transition={{
            duration: 0.42,
            delay: i % 2 ? 0.07 : 0.04,
            ease: "easeOut",
          }}
        />
      ))}
    </span>
  );
}

const roll = {
  enter: (up: boolean) => ({ y: up ? "100%" : "-100%" }),
  exit: (up: boolean) => ({ y: up ? "-100%" : "100%" }),
};

function RollingCount({ count, up }: { count: number; up: boolean }) {
  const digits = String(count);
  return (
    <span className="flex overflow-hidden">
      {digits.split("").map((digit, index) => (
        <span className="grid" key={digits.length - index}>
          <AnimatePresence initial={false} custom={up}>
            <motion.span
              key={digit}
              className="col-start-1 row-start-1"
              custom={up}
              variants={roll}
              initial="enter"
              animate={{ y: "0%" }}
              exit="exit"
              transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
            >
              {digit}
            </motion.span>
          </AnimatePresence>
        </span>
      ))}
    </span>
  );
}

type LikeButtonProps = {
  liked: boolean;
  count: number;
  disabled: boolean;
  onChange: (liked: boolean) => Promise<void>;
};

export function LikeButton({
  liked,
  count,
  disabled,
  onChange,
}: LikeButtonProps) {
  const reduce = usePrefersReducedMotion();
  const [pending, setPending] = useState<boolean | null>(null);
  const [burst, setBurst] = useState(false);
  const pressed = pending ?? liked;
  // The API total already includes the viewer's saved like.
  const total = count + Number(pressed) - Number(liked);

  async function toggle() {
    const next = !liked;
    setPending(next);
    setBurst(next && !reduce);
    try {
      await onChange(next);
    } finally {
      setPending(null);
    }
  }

  return (
    <button
      type="button"
      aria-label={`좋아요 ${total}개`}
      aria-pressed={pressed}
      aria-busy={pending !== null}
      disabled={disabled || pending !== null}
      onPointerDown={(event) => event.stopPropagation()}
      onClick={toggle}
      className="relative inline-flex h-8 items-center gap-1.5 rounded-full px-2.5 text-sm tabular-nums text-secondary transition-colors duration-200 after:absolute after:inset-x-0 after:-inset-y-1.5 hover:bg-muted/60 hover:text-foreground aria-pressed:text-rose-500 aria-pressed:hover:text-rose-500"
    >
      <span aria-hidden className="relative inline-flex size-4">
        {burst && pressed && !reduce && <Burst />}
        <motion.span
          className="relative inline-flex"
          initial={false}
          animate={{ scale: pressed && !reduce ? [0.7, 1] : 1 }}
          transition={{ type: "spring", stiffness: 520, damping: 15 }}
        >
          <Heart size={16} />
          <motion.span
            className="absolute inset-0"
            initial={false}
            animate={{ clipPath: `circle(${pressed ? 75 : 0}% at 50% 55%)` }}
            transition={{
              duration: reduce ? 0 : pressed ? 0.32 : 0.18,
              ease: "easeOut",
            }}
          >
            <Heart size={16} fill="currentColor" />
          </motion.span>
        </motion.span>
      </span>
      {reduce ? total : <RollingCount count={total} up={pressed} />}
    </button>
  );
}
