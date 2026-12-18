import { expect, it } from "vitest";
import { postFieldsSchema, type StoredPost } from "./post";
import {
  applyPostEdit,
  applyPostVisibility,
  postValidationMessage,
} from "./post-edit";

const previous: StoredPost = {
  id: "existing-id",
  slug: "existing",
  title: "Title",
  body: "Original body",
  category: { slug: "essay", name: "Essay" },
  tags: ["one", "two"],
  coverImage: { src: "" },
  featured: false,
  published: false,
  createdAt: "2026-01-01T00:00:00.000Z",
  publishedAt: null,
  lastEditedAt: null,
  commentsCount: 2,
  reactionsCount: 3,
};
const fields = postFieldsSchema.parse(previous);
const options = {
  slug: previous.slug,
  id: "new-id",
  now: "2026-02-01T00:00:00.000Z",
  categoryName: "Essay",
};

it("preserves identity and publication history across drafts, publishing and republishing", () => {
  const { post: draft } = applyPostEdit(null, fields, options);
  expect(draft).toMatchObject({
    id: "new-id",
    createdAt: options.now,
    publishedAt: null,
    lastEditedAt: null,
    commentsCount: 0,
    reactionsCount: 0,
  });
  const { post: published } = applyPostEdit(
    previous,
    { ...fields, published: true },
    options,
  );
  expect(published).toMatchObject({
    id: previous.id,
    createdAt: previous.createdAt,
    publishedAt: options.now,
    lastEditedAt: null,
    commentsCount: 2,
    reactionsCount: 3,
  });
  const later = { ...options, now: "2026-03-01T00:00:00.000Z" };
  const { post: edited } = applyPostEdit(
    published,
    { ...fields, body: "Edited body" },
    later,
  );
  expect(edited.lastEditedAt).toBe(later.now);
  expect(
    applyPostEdit(
      edited,
      { ...fields, body: "Edited body", published: true },
      options,
    ).post,
  ).toMatchObject({
    publishedAt: published.publishedAt,
    lastEditedAt: later.now,
  });
  const postWithoutPublicationDate = { ...previous, publishedAt: undefined };
  expect(
    applyPostEdit(postWithoutPublicationDate, fields, options).post.publishedAt,
  ).toBe(previous.createdAt);
});

it("only marks content edits and compares structured values without changing the input", () => {
  const published = {
    ...previous,
    published: true,
    publishedAt: previous.createdAt,
  };
  const unchanged = { contentChanged: false, post: { lastEditedAt: null } };
  const changed = { contentChanged: true, post: { lastEditedAt: options.now } };
  const edit = (changes: Partial<typeof fields>) =>
    applyPostEdit(
      published,
      { ...fields, published: true, ...changes },
      options,
    );

  expect(edit({ featured: true, featuredOrder: 2 })).toMatchObject(unchanged);
  expect(edit({ tags: [...fields.tags] })).toMatchObject(unchanged);
  expect(edit({ tags: ["two", "one"] })).toMatchObject(changed);
  expect(edit({ galleryImage: { src: "" } })).toMatchObject(changed);
  expect(previous.lastEditedAt).toBeNull();
  expect(fields).not.toHaveProperty("publishedAt");
});

it("keeps publication validation messages and allows incomplete private drafts", () => {
  expect(
    postValidationMessage({ ...fields, body: " ", published: true }, []),
  ).toBe("본문을 입력해 주세요.");
  expect(postValidationMessage({ ...fields, body: " " }, [])).toBeNull();
  expect(postValidationMessage({ ...fields, series: "missing" }, [])).toBe(
    "카테고리에 등록된 시리즈를 선택해 주세요.",
  );
  expect(
    postValidationMessage({ ...fields, series: "life-updates" }, [
      { slug: "life-updates" },
    ]),
  ).toBeNull();
});

it("tracks public visibility changes for search index notifications", () => {
  const published = {
    ...previous,
    published: true,
    publishedAt: previous.createdAt,
  };

  expect(applyPostEdit(null, fields, options).publicChanged).toBe(false);
  expect(
    applyPostEdit(previous, { ...fields, body: "Draft edit" }, options)
      .publicChanged,
  ).toBe(false);
  expect(
    applyPostEdit(null, { ...fields, published: true }, options).publicChanged,
  ).toBe(true);
  expect(
    applyPostEdit(previous, { ...fields, published: true }, options)
      .publicChanged,
  ).toBe(true);
  expect(
    applyPostEdit(published, { ...fields, published: false }, options)
      .publicChanged,
  ).toBe(true);
  expect(
    applyPostEdit(
      published,
      { ...fields, published: true, featured: true, featuredOrder: 1 },
      options,
    ).publicChanged,
  ).toBe(false);
  expect(
    applyPostEdit(
      published,
      { ...fields, published: true, title: "Updated Title" },
      options,
    ).publicChanged,
  ).toBe(true);
});

it("toggles post visibility while preserving publication timestamps and clearing featured status when private", () => {
  const published: StoredPost = {
    ...previous,
    published: true,
    featured: true,
    featuredOrder: 1,
    publishedAt: "2026-01-10T00:00:00.000Z",
    lastEditedAt: "2026-01-15T00:00:00.000Z",
  };
  const unpublished = applyPostVisibility(published, false, options.now);
  expect(unpublished.publicChanged).toBe(true);
  expect(unpublished.post).toMatchObject({
    published: false,
    featured: false,
    featuredOrder: undefined,
    publishedAt: "2026-01-10T00:00:00.000Z",
    lastEditedAt: "2026-01-15T00:00:00.000Z",
  });

  const republished = applyPostVisibility(
    unpublished.post,
    true,
    "2026-03-01T00:00:00.000Z",
  );
  expect(republished.publicChanged).toBe(true);
  expect(republished.post).toMatchObject({
    published: true,
    publishedAt: "2026-01-10T00:00:00.000Z",
    lastEditedAt: "2026-01-15T00:00:00.000Z",
  });

  const firstPublish = applyPostVisibility(previous, true, options.now);
  expect(firstPublish.publicChanged).toBe(true);
  expect(firstPublish.post.publishedAt).toBe(options.now);

  const unchanged = applyPostVisibility(published, true, options.now);
  expect(unchanged.publicChanged).toBe(false);
});
