import { Dices, Pencil, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { avatarParts, type Avatar, type Part } from "@/domain/avatar";
import { usePrefersReducedMotion } from "@/lib/react/use-prefers-reduced-motion";
import styles from "./discussion.module.css";

const labels: Record<Part, string> = {
  skin: "피부",
  eyes: "눈",
  eyebrows: "눈썹",
  hair: "머리",
  mouth: "입",
  accessories: "소품",
  effects: "효과",
};
const categories = Object.keys(labels) as Part[];
const layers: Part[] = [
  "skin",
  "effects",
  "mouth",
  "eyes",
  "eyebrows",
  "accessories",
  "hair",
];
const legacyPart: Partial<Record<Part, string>> = {
  accessories: "glasses",
  effects: "blush",
};

function layerZIndex(part: Part, key: string) {
  if (part === "accessories" && key.startsWith("hair_item-")) {
    return layers.length;
  }
  return layers.indexOf(part);
}

const colorPalette = [
  { hex: "#222222", name: "검정" },
  { hex: "#0c3353", name: "남색" },
  { hex: "#4e3d33", name: "갈색" },
  { hex: "#570a14", name: "와인" },
  { hex: "#989898", name: "회색" },
  { hex: "#5fb7e4", name: "하늘" },
  { hex: "#6ec890", name: "초록" },
  { hex: "#ead37d", name: "노랑" },
  { hex: "#b83434", name: "빨강" },
] as const;

const browZeroStyles = ["brow-0-1", "brow-0-1-1", "brow-0-3"] as const;

type ColoredPart = "eyes" | "eyebrows";

function isColoredPart(part: Part): part is ColoredPart {
  return part === "eyes" || part === "eyebrows";
}

function parseColoredPart(part: ColoredPart, key: string) {
  if (part === "eyes") {
    const [, color, style] = key.split("-");
    return { color: Number(color) || 0, style: Number(style) || 0 };
  }
  const zeroIndex = browZeroStyles.indexOf(
    key as (typeof browZeroStyles)[number],
  );
  if (zeroIndex !== -1) return { color: 0, style: zeroIndex };
  const [, color, style] = key.split("-");
  return { color: Number(color) || 0, style: Number(style) || 0 };
}

function formatColoredPart(part: ColoredPart, color: number, style: number) {
  if (part === "eyes") return `eye-${color}-${style}`;
  if (color === 0) return browZeroStyles[style];
  return `brow-${color}-${style}`;
}

function ColoredPartPicker({
  part,
  draft,
  onSelect,
}: {
  part: ColoredPart;
  draft: Avatar;
  onSelect: (key: string) => void;
}) {
  const { color, style } = parseColoredPart(part, draft[part]);
  const styleCount = part === "eyes" ? 2 : 3;

  return (
    <div className={styles.coloredPicker}>
      <div
        className={styles.styleChoices}
        role="group"
        aria-label={labels[part] + " 모양 선택"}
      >
        {Array.from({ length: styleCount }, (_, styleIndex) => {
          const key = formatColoredPart(part, color, styleIndex);
          const candidate = { ...draft, [part]: key, accessories: "none" };
          if (part === "eyebrows") candidate.hair = "none";
          return (
            <button
              key={key}
              type="button"
              aria-label={`${labels[part]} ${styleIndex + 1}`}
              aria-pressed={style === styleIndex}
              onClick={() => onSelect(key)}
            >
              <Face avatar={candidate} />
            </button>
          );
        })}
      </div>
      <div className={styles.paletteSection}>
        <span className={styles.paletteLabel}>색상</span>
        <div
          className={styles.swatches}
          role="group"
          aria-label={labels[part] + " 색상 선택"}
        >
          {colorPalette.map((swatch, colorIndex) => {
            const key = formatColoredPart(part, colorIndex, style);
            return (
              <button
                key={swatch.hex}
                type="button"
                aria-label={`${labels[part]} 색상 ${swatch.name}`}
                title={swatch.name}
                aria-pressed={color === colorIndex}
                style={{ background: swatch.hex }}
                onClick={() => onSelect(key)}
              />
            );
          })}
        </div>
      </div>
    </div>
  );
}

function randomAvatar() {
  const avatar = {} as Avatar;
  for (const key of categories) {
    const choices = avatarParts[key];
    avatar[key] = choices[Math.floor(Math.random() * choices.length)];
  }
  return avatar;
}

export function Face({ avatar }: { avatar: Avatar }) {
  const record = avatar as Record<string, string | undefined>;
  return (
    <span aria-hidden className={styles.face}>
      {layers.map((part) => {
        const legacy = legacyPart[part];
        const key = record[part] ?? (legacy ? record[legacy] : undefined);
        if (!key || key === "none" || !avatarParts[part].includes(key)) {
          return null;
        }
        return (
          <span
            key={part}
            style={{
              zIndex: layerZIndex(part, key),
              backgroundImage: `url(/assets/avatar/${part}/${key}.png)`,
            }}
          />
        );
      })}
    </span>
  );
}

export function AvatarButton({
  avatar,
  onChange,
}: {
  avatar: Avatar;
  onChange: (avatar: Avatar) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-label="프로필 꾸미기"
        aria-haspopup="dialog"
        className={styles.avatarButton}
        onClick={() => setOpen(true)}
      >
        <Face avatar={avatar} />
        <span>
          <Pencil size={12} />
        </span>
      </button>
      {open && (
        <AvatarDialog
          initial={avatar}
          close={() => setOpen(false)}
          save={onChange}
        />
      )}
    </>
  );
}

function AvatarDialog({
  initial,
  close,
  save,
}: {
  initial: Avatar;
  close: () => void;
  save: (value: Avatar) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const reduce = usePrefersReducedMotion();
  const [draft, setDraft] = useState(initial);
  const [part, setPart] = useState<Part>("skin");
  const [closing, setClosing] = useState(false);

  function requestClose() {
    if (reduce) close();
    else setClosing(true);
  }

  useEffect(() => {
    const dialog = ref.current!;
    const root = document.documentElement;
    const overflow = root.style.overflow;
    const gutter = window.innerWidth - root.clientWidth;
    dialog.showModal();
    root.style.overflow = "hidden";
    if (gutter > 0) {
      root.style.setProperty("--scroll-lock-gutter", `${gutter}px`);
    }
    return () => {
      dialog.close();
      root.style.overflow = overflow;
      root.style.removeProperty("--scroll-lock-gutter");
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className={styles.dialog}
      data-closing={closing || undefined}
      aria-label="프로필 꾸미기"
      onCancel={(event) => {
        event.preventDefault();
        requestClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) requestClose();
      }}
      onAnimationEnd={(event) => {
        if (event.target === event.currentTarget && closing) close();
      }}
    >
      <div className={styles.sheet}>
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-bold">프로필 꾸미기</h3>
          <button
            type="button"
            aria-label="닫기"
            className={styles.icon}
            onClick={requestClose}
          >
            <X size={20} />
          </button>
        </div>
        <div className={styles.preview}>
          <Face avatar={draft} />
          <button type="button" onClick={() => setDraft(randomAvatar())}>
            <Dices size={16} />
            랜덤 조합
          </button>
        </div>
        <div role="group" aria-label="파츠 카테고리" className={styles.tabs}>
          {categories.map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={part === key}
              onClick={(event) => {
                setPart(key);
                event.currentTarget.scrollIntoView({
                  block: "nearest",
                  inline: "nearest",
                });
              }}
            >
              {labels[key]}
            </button>
          ))}
        </div>
        {isColoredPart(part) ? (
          <ColoredPartPicker
            key={part}
            part={part}
            draft={draft}
            onSelect={(key) => setDraft({ ...draft, [part]: key })}
          />
        ) : (
          <div
            className={styles.choices}
            key={part}
            role="group"
            aria-label={labels[part] + " 선택"}
          >
            {avatarParts[part].map((key, index) => {
              const empty = key === "none";
              const candidate = { ...draft, [part]: key };
              const label = empty
                ? "없음"
                : String(index + (avatarParts[part][0] === "none" ? 0 : 1));
              return (
                <button
                  key={key}
                  type="button"
                  aria-label={`${labels[part]} ${label}`}
                  aria-pressed={draft[part] === key}
                  onClick={() => setDraft({ ...draft, [part]: key })}
                >
                  {empty ? "없음" : <Face avatar={candidate} />}
                </button>
              );
            })}
          </div>
        )}
        <button
          type="button"
          className={styles.primary}
          onClick={() => {
            save(draft);
            requestClose();
          }}
        >
          적용하기
        </button>
      </div>
    </dialog>
  );
}
