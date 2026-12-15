export const avatarParts = {
  skin: ["skin-0", "skin-1", "skin-2", "skin-3"],
  eyes: Array.from(
    { length: 18 },
    (_, i) => `eye-${Math.floor(i / 2)}-${i % 2}`,
  ),
  eyebrows: [
    "brow-0-1",
    "brow-0-1-1",
    "brow-0-3",
    ...Array.from(
      { length: 24 },
      (_, i) => `brow-${1 + Math.floor(i / 3)}-${i % 3}`,
    ),
  ],
  // Asset keys are persisted in post_comments.avatar; reorder this list instead of renaming files.
  hair: [
    "none",
    "hair-1",
    "hair-2",
    "hair-3",
    "hair-4",
    "hair-5",
    "hair-6",
    "hair-7",
    "hair-8",
    "hair-9",
    "hair-10",
    "hair-11",
    "hair-12",
    "hair-13",
    "hair-14",
    "hair-15",
    "hair-16",
    "hair-17",
    "hair-18",
    "hair-19",
    "hair-20",
    "hair-21",
    "hair-22",
    "hair-23",
    "hair-24",
    "hair-25",
    "hair-26",
    "hair-27",
    "hair-28",
    "hair-29",
    "hair-30",
    "hair-31",
  ],
  mouth: ["mouth-0", "mouth-1", "mouth-2", "mouth-3"],
  faceItem: ["none", "face_item-1"],
  hairItem: ["none", "hair_item-1", "hair_item-2", "hair_item-3"],
  effects: ["none", "flushing", "freckles"],
};

export type Part = keyof typeof avatarParts;
export type Avatar = Record<Part, string>;

export const defaultAvatar: Avatar = {
  skin: "skin-0",
  eyes: "eye-0-0",
  eyebrows: "brow-0-1",
  hair: "none",
  mouth: "mouth-0",
  faceItem: "none",
  hairItem: "none",
  effects: "none",
};

export function avatarAssetDir(part: Part) {
  return part === "faceItem" || part === "hairItem" ? "accessories" : part;
}

export function resolveAvatarPart(avatar: Avatar, part: Part) {
  const record = avatar as Record<string, string | undefined>;
  let key = record[part];
  if (!key) {
    if (part === "effects") key = record.blush;
    else if (part === "faceItem") {
      key =
        record.glasses ??
        (record.accessories && !record.accessories.startsWith("hair_item-")
          ? record.accessories
          : undefined);
    } else if (part === "hairItem") {
      key = record.accessories?.startsWith("hair_item-")
        ? record.accessories
        : undefined;
    }
  }
  if (!key || key === "none" || !avatarParts[part].includes(key)) return null;
  return key;
}
