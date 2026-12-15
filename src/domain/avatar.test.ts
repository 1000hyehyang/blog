import { readdir } from "node:fs/promises";
import { expect, it } from "vitest";
import {
  avatarAssetDir,
  avatarParts,
  defaultAvatar,
  resolveAvatarPart,
  type Avatar,
  type Part,
} from "./avatar";
import { actionSchema } from "./discussion";

it("matches all avatar choices to the files on disk", async () => {
  const expectedByDir = new Map<string, string[]>();
  for (const [part, keys] of Object.entries(avatarParts) as [
    Part,
    string[],
  ][]) {
    const dir = avatarAssetDir(part);
    const list = expectedByDir.get(dir) ?? [];
    list.push(
      ...keys.filter((key) => key !== "none").map((key) => `${key}.png`),
    );
    expectedByDir.set(dir, list);
  }
  for (const [dir, expected] of expectedByDir) {
    const files = await readdir(`public/assets/avatar/${dir}`);
    expect(expected.sort()).toEqual(files.sort());
  }
});

it("only accepts the supported parts and a single like state", () => {
  const action = {
    action: "create",
    avatar: defaultAvatar,
    body: "text",
    nickname: "토끼",
    secret: false,
    password: "abcdef",
    parentId: null,
  };
  expect(actionSchema.safeParse(action).success).toBe(true);
  for (const patch of [
    { eyes: "none" },
    { hair: "hair-999" },
    { skin: "skin-999" },
    { hat: "none" },
    { mouth: "../file" },
    { faceItem: "hair_item-1" },
    { hairItem: "face_item-1" },
    { effects: null },
  ]) {
    expect(
      actionSchema.safeParse({
        ...action,
        avatar: { ...defaultAvatar, ...patch },
      }).success,
    ).toBe(false);
  }
  expect(actionSchema.safeParse({ ...action, website: "" }).success).toBe(true);
  expect(
    actionSchema.safeParse({ ...action, website: "https://spam.example" })
      .success,
  ).toBe(false);
  expect(
    actionSchema.safeParse({ ...action, body: "x".repeat(2001) }).success,
  ).toBe(false);
  expect(
    actionSchema.safeParse({ action: "like", liked: true, emoji: "heart" })
      .success,
  ).toBe(false);
});

it("resolves legacy saved avatar keys for glasses, blush and accessories", () => {
  const legacyV1 = {
    ...defaultAvatar,
    faceItem: undefined,
    hairItem: undefined,
    effects: undefined,
    glasses: "face_item-1",
    blush: "flushing",
  } as unknown as Avatar;
  expect(resolveAvatarPart(legacyV1, "faceItem")).toBe("face_item-1");
  expect(resolveAvatarPart(legacyV1, "hairItem")).toBeNull();
  expect(resolveAvatarPart(legacyV1, "effects")).toBe("flushing");

  const legacyV2 = {
    ...defaultAvatar,
    faceItem: undefined,
    hairItem: undefined,
    accessories: "hair_item-1",
  } as unknown as Avatar;
  expect(resolveAvatarPart(legacyV2, "faceItem")).toBeNull();
  expect(resolveAvatarPart(legacyV2, "hairItem")).toBe("hair_item-1");
});
