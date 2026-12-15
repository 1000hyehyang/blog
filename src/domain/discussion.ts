import { z } from "zod";
import { avatarParts, type Avatar } from "./avatar";
import {
  COMMENT_BODY_MAX_LENGTH,
  NICKNAME_MAX_LENGTH,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
} from "./comment-limits";

const avatar = z.strictObject({
  skin: z.enum(avatarParts.skin),
  eyes: z.enum(avatarParts.eyes),
  eyebrows: z.enum(avatarParts.eyebrows),
  hair: z.enum(avatarParts.hair),
  mouth: z.enum(avatarParts.mouth),
  faceItem: z.enum(avatarParts.faceItem),
  hairItem: z.enum(avatarParts.hairItem),
  effects: z.enum(avatarParts.effects),
});
const password = z
  .string()
  .min(PASSWORD_MIN_LENGTH)
  .max(PASSWORD_MAX_LENGTH)
  .refine((value) => value.trim().length >= PASSWORD_MIN_LENGTH);
const content = {
  body: z
    .string()
    .trim()
    .min(1)
    .max(COMMENT_BODY_MAX_LENGTH)
    .refine((value) => !value.includes("\0")),
  secret: z.boolean(),
};
const editToken = z.strictObject({
  expiresAt: z.number().int().positive(),
  signature: z.string().regex(/^[a-f0-9]{64}$/),
});
export type EditToken = z.infer<typeof editToken>;
export type CommentAccess = {
  body: string;
  secret: boolean;
  editToken?: EditToken;
  replies?: Record<string, string>;
};
export const actionSchema = z.discriminatedUnion("action", [
  z
    .strictObject({
      action: z.literal("create"),
      nickname: z
        .string()
        .trim()
        .min(1)
        .max(NICKNAME_MAX_LENGTH)
        .refine((value) => !/[\r\n\0]/.test(value)),
      parentId: z.uuid().nullable(),
      parentToken: editToken.optional(),
      avatar,
      password: password.optional(),
      website: z.string().max(0).optional(),
      ...content,
    })
    .refine(({ parentId, parentToken }) => !parentToken || parentId !== null),
  z
    .strictObject({
      action: z.literal("edit"),
      id: z.uuid(),
      ...content,
      password: password.optional(),
      editToken: editToken.optional(),
    })
    .refine(({ password, editToken }) => !(password && editToken)),
  z.strictObject({
    action: z.literal("delete"),
    id: z.uuid(),
    password: password.optional(),
  }),
  z.strictObject({ action: z.literal("reveal"), id: z.uuid(), password }),
  z.strictObject({ action: z.literal("like"), liked: z.boolean() }),
]);

export type DiscussionAction = z.infer<typeof actionSchema>;
export type Comment = {
  id: string;
  parentId: string | null;
  nickname: string | null;
  avatar: Avatar | null;
  admin: boolean;
  secret: boolean;
  deleted: boolean;
  body: string | null;
  createdAt: string;
  edited: boolean;
};
export type Discussion = {
  page: number;
  admin: boolean;
  likes: number;
  liked: boolean;
  count: number;
  pages: number;
  comments: Comment[];
};
