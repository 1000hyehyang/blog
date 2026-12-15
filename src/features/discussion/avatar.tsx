import { Ban, Dices, Pencil, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  avatarAssetDir,
  avatarParts,
  resolveAvatarPart,
  type Avatar,
  type Part,
} from "@/domain/avatar";
import { usePrefersReducedMotion } from "@/lib/react/use-prefers-reduced-motion";
import styles from "./discussion.module.css";

type Tab = Exclude<Part, "faceItem" | "hairItem"> | "accessories";
type ColoredPart = "eyes" | "eyebrows";
type AccessoryPart = "faceItem" | "hairItem";

const tabLabels: Record<Tab, string> = {
  skin: "피부",
  eyes: "눈",
  eyebrows: "눈썹",
  hair: "머리",
  mouth: "입",
  accessories: "소품",
  effects: "효과",
};
const tabs = Object.keys(tabLabels) as Tab[];
const layers: Part[] = [
  "skin",
  "effects",
  "mouth",
  "eyes",
  "eyebrows",
  "faceItem",
  "hair",
  "hairItem",
];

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

const accessorySections: { label: string; part: AccessoryPart }[] = [
  { label: "안경", part: "faceItem" },
  { label: "헤어", part: "hairItem" },
];

function isColoredTab(tab: Tab): tab is ColoredPart {
  return tab === "eyes" || tab === "eyebrows";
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

function NoneIcon() {
  return (
    <Ban
      size={20}
      strokeWidth={1.75}
      aria-hidden="true"
      className={styles.noneIcon}
    />
  );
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
    <div className={styles.sectionedPicker}>
      <div
        className={styles.styleChoices}
        role="group"
        aria-label={tabLabels[part] + " 모양 선택"}
      >
        {Array.from({ length: styleCount }, (_, styleIndex) => {
          const key = formatColoredPart(part, color, styleIndex);
          const candidate: Avatar = { ...draft, [part]: key, faceItem: "none" };
          if (part === "eyebrows") {
            candidate.hair = "none";
            candidate.hairItem = "none";
          }
          return (
            <button
              key={key}
              type="button"
              aria-label={`${tabLabels[part]} ${styleIndex + 1}`}
              aria-pressed={style === styleIndex}
              onClick={() => onSelect(key)}
            >
              <Face avatar={candidate} />
            </button>
          );
        })}
      </div>
      <div className={styles.pickerSection}>
        <span className={styles.pickerLabel}>색상</span>
        <div
          className={styles.swatches}
          role="group"
          aria-label={tabLabels[part] + " 색상 선택"}
        >
          {colorPalette.map((swatch, colorIndex) => {
            const key = formatColoredPart(part, colorIndex, style);
            return (
              <button
                key={swatch.hex}
                type="button"
                aria-label={`${tabLabels[part]} 색상 ${swatch.name}`}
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

function AccessoriesPicker({
  draft,
  onSelect,
}: {
  draft: Avatar;
  onSelect: (part: AccessoryPart, key: string) => void;
}) {
  return (
    <div className={styles.sectionedPicker}>
      {accessorySections.map(({ label, part }) => (
        <div key={part} className={styles.pickerSection}>
          <span className={styles.pickerLabel}>{label}</span>
          <div
            className={styles.styleChoices}
            role="group"
            aria-label={`소품 ${label} 선택`}
          >
            {avatarParts[part].map((key, index) => {
              const empty = key === "none";
              const accessibleName = empty
                ? `${label} 없음`
                : `${label} ${index}`;
              return (
                <button
                  key={key}
                  type="button"
                  aria-label={accessibleName}
                  aria-pressed={draft[part] === key}
                  onClick={() => onSelect(part, key)}
                >
                  {empty ? (
                    <NoneIcon />
                  ) : (
                    <Face avatar={{ ...draft, [part]: key }} />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

function randomAvatar() {
  const avatar = {} as Avatar;
  for (const part of Object.keys(avatarParts) as Part[]) {
    const choices = avatarParts[part];
    avatar[part] = choices[Math.floor(Math.random() * choices.length)];
  }
  return avatar;
}

export function Face({ avatar }: { avatar: Avatar }) {
  return (
    <span aria-hidden className={styles.face}>
      {layers.map((part, zIndex) => {
        const key = resolveAvatarPart(avatar, part);
        if (!key) return null;
        return (
          <span
            key={part}
            style={{
              zIndex,
              backgroundImage: `url(/assets/avatar/${avatarAssetDir(part)}/${key}.png)`,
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
  const [tab, setTab] = useState<Tab>("skin");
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
          {tabs.map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={tab === key}
              onClick={(event) => {
                setTab(key);
                event.currentTarget.scrollIntoView({
                  block: "nearest",
                  inline: "nearest",
                });
              }}
            >
              {tabLabels[key]}
            </button>
          ))}
        </div>
        {isColoredTab(tab) ? (
          <ColoredPartPicker
            key={tab}
            part={tab}
            draft={draft}
            onSelect={(key) => setDraft({ ...draft, [tab]: key })}
          />
        ) : tab === "accessories" ? (
          <AccessoriesPicker
            key={tab}
            draft={draft}
            onSelect={(part, key) => setDraft({ ...draft, [part]: key })}
          />
        ) : (
          <div
            className={styles.choices}
            key={tab}
            role="group"
            aria-label={tabLabels[tab] + " 선택"}
          >
            {avatarParts[tab].map((key, index) => {
              const empty = key === "none";
              const label = empty
                ? "없음"
                : String(index + (avatarParts[tab][0] === "none" ? 0 : 1));
              return (
                <button
                  key={key}
                  type="button"
                  aria-label={`${tabLabels[tab]} ${label}`}
                  aria-pressed={draft[tab] === key}
                  onClick={() => setDraft({ ...draft, [tab]: key })}
                >
                  {empty ? (
                    <NoneIcon />
                  ) : (
                    <Face avatar={{ ...draft, [tab]: key }} />
                  )}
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
