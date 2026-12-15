export const avatarParts = {
  skin: ["skin-0", "skin-1", "skin-2"],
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
  hair: ["none", ...Array.from({ length: 31 }, (_, i) => `hair-${i + 1}`)],
  mouth: ["mouth-0", "mouth-1", "mouth-2", "mouth-3"],
  accessories: ["none", "face_item-1", "hair_item-1", "hair_item-2"],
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
  accessories: "none",
  effects: "none",
};
