import { readdir } from "node:fs/promises";
import { expect, it } from "vitest";
import { avatarParts, defaultAvatar } from "./avatar";
import { actionSchema } from "./discussion";

it("matches all avatar choices to the files on disk", async () => {
  for (const [part, keys] of Object.entries(avatarParts)) {
    const files = await readdir(`public/assets/avatar/${part}`);
    expect(
      keys
        .filter((key) => key !== "none")
        .map((key) => key + ".png")
        .sort(),
    ).toEqual(files.sort());
  }
});

it("only accepts the seven supported parts and a single like state", () => {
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
    { skin: "skin-3" },
    { hat: "none" },
    { mouth: "../file" },
    { effects: null },
  ]) {
    expect(
      actionSchema.safeParse({
        ...action,
        avatar: { ...defaultAvatar, ...patch },
      }).success,
    ).toBe(false);
  }
  expect(
    actionSchema.safeParse({ ...action, body: "x".repeat(2001) }).success,
  ).toBe(false);
  expect(
    actionSchema.safeParse({ action: "like", liked: true, emoji: "heart" })
      .success,
  ).toBe(false);
});
