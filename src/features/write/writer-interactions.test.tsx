import { IDBObjectStore } from "fake-indexeddb";
import {
  readDraftRecord,
  writeDraftRecord,
} from "../../../tests/draft-storage";
import { useState } from "react";
import {
  render,
  screen,
  fireEvent,
  cleanup,
  waitFor,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { TagInput } from "./tag-input";
import { imageFileError } from "./image-upload";
import { WriterLogin } from "./writer-login";
import { ManagePosts } from "./manage-posts";
import { WriterSelect } from "./writer-controls";
import {
  saveDraft,
  readDraft,
  readDrafts,
  removeDraft,
  saveRecovery,
  readRecovery,
  type LocalDraft,
} from "./local-drafts";
const replace = vi.fn();
const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace, refresh }),
}));
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("accepts photos up to 20 MiB and rejects larger, empty or unsupported files", () => {
  const photo = (size: number, type = "image/png") =>
    new File([new Uint8Array(size)], "photo.png", { type });
  expect(imageFileError(photo(9 * 1024 * 1024))).toBe("");
  expect(imageFileError(photo(20 * 1024 * 1024))).toBe("");
  expect(imageFileError(photo(20 * 1024 * 1024 + 1))).toContain("20MB");
  expect(imageFileError(photo(0))).not.toBe("");
  expect(imageFileError(photo(1, "image/svg+xml"))).not.toBe("");
});

it("commits comma-separated tag chips, removes them and unpacks the last chip with Backspace", () => {
  function Tags() {
    const [value, setValue] = useState("");
    return <TagInput value={value} onChange={setValue} />;
  }
  render(<Tags />);
  const input = screen.getByLabelText("태그");
  fireEvent.change(input, { target: { value: "React,한글," } });
  expect(
    screen.getByRole("button", { name: "한글 태그 삭제" }),
  ).toBeInTheDocument();
  fireEvent.keyDown(input, { key: "Backspace" });
  expect(input).toHaveValue("한글");
  expect(
    screen.queryByRole("button", { name: "한글 태그 삭제" }),
  ).not.toBeInTheDocument();
  fireEvent.compositionStart(input);
  fireEvent.keyDown(input, { key: "Enter", isComposing: true });
  expect(input).toHaveValue("한글");
  fireEvent.compositionEnd(input);
  fireEvent.keyDown(input, { key: "Enter" });
  fireEvent.click(screen.getByRole("button", { name: "React 태그 삭제" }));
  expect(
    screen.queryByRole("button", { name: "React 태그 삭제" }),
  ).not.toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "한글 태그 삭제" }),
  ).toBeInTheDocument();
});

it("opens the select above the viewport edge and keeps keyboard selection", () => {
  const onChange = vi.fn();
  render(
    <WriterSelect
      label="카테고리"
      value="next"
      options={[
        { value: "next", label: "Next.js" },
        { value: "remix", label: "Remix" },
        { value: "vite", label: "Vite" },
      ]}
      onChange={onChange}
    />,
  );
  const trigger = screen.getByRole("combobox", { name: "카테고리" });
  vi.spyOn(trigger, "getBoundingClientRect").mockReturnValue(
    new DOMRect(20, window.innerHeight - 40, 180, 30),
  );
  fireEvent.click(trigger);
  expect(screen.getByRole("listbox", { name: "카테고리" }).style.bottom).toBe(
    "40px",
  );
  fireEvent.keyDown(trigger, { key: "End" });
  fireEvent.keyDown(trigger, { key: "Enter" });
  expect(onChange).toHaveBeenCalledWith("vite");
});

it("starts GitHub login once, retains retry access and restores the button after returning", async () => {
  let rejectLogin!: (response: Response) => void;
  const fetchMock = vi
    .fn()
    .mockReturnValueOnce(
      new Promise<Response>((resolve) => {
        rejectLogin = resolve;
      }),
    )
    .mockResolvedValueOnce(Response.json({ url: "https://attacker.example" }));
  vi.stubGlobal("fetch", fetchMock);
  const { container } = render(<WriterLogin configured destination="/write" />);
  expect(container.querySelector('input[type="password"]')).toBeNull();
  const button = screen.getByRole("button", { name: "GitHub로 로그인" });
  expect(button).not.toHaveFocus();
  fireEvent.click(button);
  fireEvent.click(button);
  expect(button).toBeDisabled();
  expect(fetchMock).toHaveBeenCalledTimes(1);
  rejectLogin(
    Response.json({ message: "잠시 후 다시 시도해 주세요." }, { status: 429 }),
  );
  await screen.findByText("잠시 후 다시 시도해 주세요.");
  expect(button).toBeEnabled();
  fireEvent.click(button);
  await screen.findByText("로그인에 실패했습니다.");
  expect(fetchMock.mock.calls[1]).toEqual([
    "/api/write/session",
    expect.objectContaining({
      method: "POST",
      body: JSON.stringify({ next: "/write" }),
    }),
  ]);
  fetchMock.mockReturnValueOnce(new Promise(() => {}));
  fireEvent.click(button);
  expect(button).toBeDisabled();
  fireEvent(window, new Event("pageshow"));
  expect(button).toBeEnabled();
});

it("shows OAuth failures and disables unconfigured login", () => {
  const { rerender } = render(
    <WriterLogin configured destination="/manage" failed />,
  );
  expect(screen.getByRole("alert")).toHaveTextContent(
    "허용된 GitHub 계정으로 다시 로그인해 주세요.",
  );
  rerender(<WriterLogin configured={false} destination="/manage" />);
  expect(
    screen.getByRole("button", { name: "GitHub로 로그인" }),
  ).toBeDisabled();
  expect(screen.getByRole("alert")).toHaveTextContent(
    "관리자 인증이 설정되지 않았습니다.",
  );
  expect(screen.getByRole("link", { name: "홈으로 가기" })).toHaveAttribute(
    "href",
    "/",
  );
});

it("keeps draft Markdown, pinned order and SHA locally and refuses stale overwrites/deletion", async () => {
  const draft: LocalDraft = {
    post: {
      id: "id",
      slug: "draft-test",
      title: "제목",
      body: "# 원문\n\n- [ ] 체크\n",
      tags: ["한글"],
      category: { name: "Art", slug: "art" },
      coverImage: { src: "" },
      featured: false,
      published: false,
      createdAt: "2026-01-01T00:00:00Z",
      lastEditedAt: null,
      commentsCount: 0,
      reactionsCount: 0,
    },
    sha: null,
    savedAt: "2026-01-01T00:00:00Z",
    pinned: [],
    order: [],
  };
  await saveDraft(draft, null);
  expect(await readDrafts()).toEqual({ drafts: [draft], damaged: [] });
  await expect(
    saveDraft({ ...draft, post: { ...draft.post, body: "overwrite" } }, null),
  ).rejects.toThrow();
  expect((await readDraft("draft-test"))?.post.body).toBe(draft.post.body);
  const updated = { ...draft, savedAt: "2026-01-01T00:00:01Z" };
  await saveDraft(updated, draft.savedAt);
  await expect(removeDraft(draft.post.slug, draft.savedAt)).rejects.toThrow();
  const set = vi
    .spyOn(IDBObjectStore.prototype, "put")
    .mockImplementation(() => {
      throw new Error("quota");
    });
  await expect(
    saveDraft({ ...updated, savedAt: "2026-01-01T00:00:02Z" }, updated.savedAt),
  ).rejects.toThrow("quota");
  expect(await readDraft("draft-test")).toEqual(updated);
  set.mockRestore();
  await removeDraft(draft.post.slug, updated.savedAt);
  expect(await readDrafts()).toEqual({ drafts: [], damaged: [] });
});

it("lists healthy drafts alongside recoverable damaged entries and exports their original bytes", async () => {
  const post = {
    id: "id",
    slug: "healthy",
    title: "Healthy draft",
    body: "Saved body",
    category: { name: "Art", slug: "art" },
    tags: [],
    coverImage: { src: "" },
    featured: false,
    published: false,
    createdAt: "2026-01-01T00:00:00Z",
    lastEditedAt: null,
    commentsCount: 0,
    reactionsCount: 0,
  };
  await saveDraft(
    { post, sha: null, savedAt: post.createdAt, pinned: [], order: [] },
    null,
  );
  const raw = '{"body":"보존할 원문';
  await writeDraftRecord({ key: "blog:writer:draft:damaged", raw });
  const recoveryKey = `new:${crypto.randomUUID()}`;
  await saveRecovery(
    recoveryKey,
    {
      post: { ...post, title: "Recovered draft" },
      sha: null,
      savedAt: post.createdAt,
      baseDraftSavedAt: null,
      pinned: [],
      order: [],
    },
    null,
  );
  render(<ManagePosts posts={[]} initialTab="drafts" unavailable />);
  expect(screen.getByRole("status")).toHaveTextContent(
    "서버 글 목록을 불러오지 못했습니다",
  );
  fireEvent.click(screen.getByRole("button", { name: "다시 시도" }));
  expect(refresh).toHaveBeenCalled();
  expect(
    await screen.findByRole("link", { name: "Healthy draft" }),
  ).toBeInTheDocument();
  const recovered = await screen.findByRole("link", {
    name: "Recovered draft",
  });
  expect(recovered.closest("li")).toBeInTheDocument();
  expect(recovered).toHaveAttribute(
    "href",
    `/write?new=${recoveryKey.slice(4)}`,
  );
  expect(
    screen.queryByRole("region", { name: "작성 중인 새 글" }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", {
      name: "이 브라우저의 전체 작성본 내려받기",
    }),
  ).not.toBeInTheDocument();
  const download = screen.getByRole("link", { name: "원문 내려받기" });
  expect(decodeURIComponent(download.getAttribute("href")!.split(",")[1])).toBe(
    raw,
  );
  vi.stubGlobal("confirm", () => true);
  fireEvent.click(
    screen.getByRole("button", { name: "Recovered draft 임시 저장 삭제" }),
  );
  await waitFor(async () => expect(await readRecovery(recoveryKey)).toBeNull());
  expect((await readDraft("healthy"))?.post.body).toBe("Saved body");
  fireEvent.click(screen.getByRole("button", { name: "손상된 저장본 삭제" }));
  await waitFor(async () =>
    expect(
      await readDraftRecord({ key: "blog:writer:draft:damaged" }),
    ).toBeNull(),
  );
  expect((await readDraft("healthy"))?.post.body).toBe("Saved body");
});

it("uses Seoul publication dates for published posts and creation or save dates for drafts", async () => {
  const fields = {
    category: { name: "Development", slug: "development" },
    createdAt: "2026-01-01T00:00:00Z",
    lastEditedAt: null,
  };
  const savedAt = "2026-07-24T15:00:00Z";
  await saveDraft(
    {
      post: {
        ...fields,
        id: "local-id",
        slug: "local-draft",
        title: "Local draft",
        body: "Saved body",
        tags: [],
        coverImage: { src: "" },
        featured: false,
        published: false,
        publishedAt: "2026-08-01T00:00:00Z",
        commentsCount: 0,
        reactionsCount: 0,
      },
      sha: null,
      savedAt,
      pinned: [],
      order: [],
    },
    null,
  );
  const publishedAt = "2026-07-22T15:00:00Z";
  const createdDate = "2026-07-22T01:00:00Z";
  const { container } = render(
    <ManagePosts
      posts={[
        {
          ...fields,
          slug: "delayed-publication",
          title: "Delayed publication",
          published: true,
          publishedAt,
        },
        {
          ...fields,
          slug: "without-publication-date",
          title: "Post without publication date",
          published: true,
          createdAt: createdDate,
        },
        {
          ...fields,
          slug: "private",
          title: "Private post",
          published: false,
          createdAt: publishedAt,
          publishedAt: "2026-08-01T00:00:00Z",
        },
      ]}
    />,
  );
  const dates = () =>
    Array.from(container.querySelectorAll("time"), (time) => ({
      value: time.dateTime,
      text: time.textContent,
    }));
  expect(dates()).toEqual([
    { value: publishedAt, text: "2026-07-23" },
    { value: createdDate, text: "2026-07-22" },
  ]);
  fireEvent.click(screen.getByRole("combobox", { name: "정렬" }));
  fireEvent.click(screen.getByRole("option", { name: "오래된순" }));
  expect(dates().map((date) => date.value)).toEqual([createdDate, publishedAt]);
  fireEvent.click(screen.getByRole("button", { name: "비공개" }));
  expect(dates()).toEqual([{ value: publishedAt, text: "2026-07-23" }]);
  fireEvent.click(screen.getByRole("button", { name: "임시 저장" }));
  await waitFor(() =>
    expect(dates()).toEqual([{ value: savedAt, text: "2026-07-25" }]),
  );
  expect(
    screen.queryByRole("button", { name: /비공개로 전환|공개로 전환/ }),
  ).not.toBeInTheDocument();
});

it("deletes a published post with its current SHA", async () => {
  const fetchMock = vi.fn().mockResolvedValue(Response.json({ deleted: true }));
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("confirm", () => true);
  render(
    <ManagePosts
      posts={[
        {
          slug: "published-post",
          title: "발행된 글",
          category: { name: "Development", slug: "development" },
          published: true,
          createdAt: "2026-01-01T00:00:00Z",
          lastEditedAt: null,
          sha: "a".repeat(40),
        },
      ]}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "발행된 글 삭제" }));
  await waitFor(() =>
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/write/posts/published-post",
      expect.objectContaining({
        method: "DELETE",
        body: JSON.stringify({ sha: "a".repeat(40) }),
      }),
    ),
  );
  expect(screen.queryByText("발행된 글")).not.toBeInTheDocument();
  expect(refresh).toHaveBeenCalled();
});

it("selects and deletes all filtered posts across pages with one confirmation", async () => {
  const fetchMock = vi.fn(async () => Response.json({ deleted: true }));
  const confirmMock = vi.fn().mockReturnValue(true);
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("confirm", confirmMock);
  render(
    <ManagePosts
      posts={Array.from({ length: 7 }, (_, index) => ({
        slug: `post-${index}`,
        title: `글 ${index}`,
        category: { name: "Development", slug: "development" },
        published: true,
        createdAt: "2026-01-01T00:00:00Z",
        lastEditedAt: null,
        sha: "a".repeat(40),
      }))}
    />,
  );
  fireEvent.click(screen.getByRole("checkbox", { name: "글 0 선택" }));
  expect(screen.getByRole("checkbox", { name: "전체 선택" })).toHaveAttribute(
    "aria-checked",
    "mixed",
  );
  fireEvent.click(screen.getByLabelText("전체 선택"));
  fireEvent.click(screen.getByRole("button", { name: "선택 삭제 (7)" }));
  await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(7));
  await screen.findByText("아직 발행한 포스트가 없어요");
  expect(confirmMock).toHaveBeenCalledTimes(1);
  expect(refresh).toHaveBeenCalled();
});

it("toggles post visibility between published and private tabs after confirmation", async () => {
  refresh.mockClear();
  const firstSha = "a".repeat(40);
  const secondSha = "b".repeat(40);
  const thirdSha = "c".repeat(40);
  const basePost = {
    id: "post-id",
    slug: "toggle-post",
    title: "전환 테스트 글",
    category: { name: "Development", slug: "development" },
    tags: [],
    coverImage: { src: "" },
    featured: false,
    createdAt: "2026-01-01T00:00:00Z",
    publishedAt: "2026-01-02T00:00:00Z",
    lastEditedAt: null,
    commentsCount: 0,
    reactionsCount: 0,
  };
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json({
        post: { ...basePost, published: false },
        sha: secondSha,
      }),
    )
    .mockResolvedValueOnce(
      Response.json({
        post: { ...basePost, published: true },
        sha: thirdSha,
      }),
    );
  const confirmMock = vi
    .fn()
    .mockReturnValueOnce(false)
    .mockReturnValueOnce(true)
    .mockReturnValueOnce(true);
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("confirm", confirmMock);

  render(
    <ManagePosts
      posts={[
        {
          slug: basePost.slug,
          title: basePost.title,
          category: basePost.category,
          published: true,
          createdAt: basePost.createdAt,
          publishedAt: basePost.publishedAt,
          lastEditedAt: basePost.lastEditedAt,
          sha: firstSha,
        },
      ]}
    />,
  );

  fireEvent.click(
    screen.getByRole("button", { name: "전환 테스트 글 비공개로 전환" }),
  );
  expect(confirmMock).toHaveBeenCalledWith("이 글을 비공개로 전환할까요?");
  expect(fetchMock).not.toHaveBeenCalled();

  fireEvent.click(
    screen.getByRole("button", { name: "전환 테스트 글 비공개로 전환" }),
  );
  await waitFor(() =>
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/write/posts/toggle-post",
      expect.objectContaining({
        method: "PATCH",
        body: JSON.stringify({ sha: firstSha, published: false }),
      }),
    ),
  );
  expect(screen.queryByText("전환 테스트 글")).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "비공개" }));
  expect(screen.getByText("전환 테스트 글")).toBeInTheDocument();

  fireEvent.click(
    screen.getByRole("button", { name: "전환 테스트 글 공개로 전환" }),
  );
  expect(confirmMock).toHaveBeenLastCalledWith("이 글을 다시 공개할까요?");
  await waitFor(() =>
    expect(fetchMock).toHaveBeenLastCalledWith(
      "/api/write/posts/toggle-post",
      expect.objectContaining({
        method: "PATCH",
        body: JSON.stringify({ sha: secondSha, published: true }),
      }),
    ),
  );
  expect(screen.getByText("비공개 글이 없습니다.")).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "발행됨" }));
  expect(screen.getByText("전환 테스트 글")).toBeInTheDocument();
  expect(refresh).toHaveBeenCalledTimes(2);
});

it("shows the management page's empty state when no posts remain", () => {
  render(<ManagePosts posts={[]} />);
  expect(screen.getByText("아직 발행한 포스트가 없어요")).toBeInTheDocument();
  expect(screen.getByText("새 글을 작성해 보세요.")).toBeInTheDocument();
  expect(
    screen.getByRole("heading", { name: "글 관리 0" }),
  ).toBeInTheDocument();
});
