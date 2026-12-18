import { expect, it, vi, beforeEach } from "vitest";
import { writerDestination } from "./writer-navigation";
import WritePage from "@/app/(writer)/write/page";
import ManagePage from "@/app/(writer)/manage/page";
import LoginPage from "@/app/(writer)/login/page";
import { ManagePosts } from "@/features/write/manage-posts";

const mocks = vi.hoisted(() => ({ authenticated: false, read: vi.fn() }));
vi.mock("@/lib/writer-auth", () => ({
  isWriter: async () => mocks.authenticated,
  writerConfigured: () => true,
}));
vi.mock("@/infrastructure/github/post-store", () => ({
  getStoredPost: mocks.read,
  getStoredPosts: mocks.read,
  getStoredPostsWithSha: mocks.read,
  usesGitHubStorage: () => true,
}));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`redirect:${path}`);
  },
  notFound: () => {
    throw new Error("not found");
  },
}));
vi.mock("@/features/write/post-editor", () => ({ PostEditor: () => null }));
vi.mock("@/features/write/writer-login", () => ({ WriterLogin: () => null }));
vi.mock("@/features/write/writer-header", () => ({ WriterHeader: () => null }));
beforeEach(() => {
  mocks.authenticated = false;
  mocks.read.mockClear();
});

it("only permits known admin destinations, never external redirects", () => {
  expect(writerDestination("/write?slug=post-1")).toBe("/write?slug=post-1");
  expect(writerDestination("/write")).toBe("/write");
  expect(writerDestination("/manage?tab=private")).toBe("/manage?tab=private");
  expect(writerDestination("/manage?tab=drafts")).toBe("/manage?tab=drafts");
  const id = crypto.randomUUID();
  expect(writerDestination(`/write?new=${id}`)).toBe(`/write?new=${id}`);
  expect(writerDestination("/write?new=legacy")).toBe("/manage");
  for (const value of [
    undefined,
    ["/write"],
    "https://attacker.example",
    "//attacker.example",
    "/write?slug=../escape",
    "/write?slug=a&next=https://evil",
    "/write?slug=a&slug=b",
    "/write?new=invalid",
    `/write?new=${id}&slug=a`,
  ])
    expect(writerDestination(value)).toBe("/manage");
});
it("assigns a fresh recovery address on each new document request before reading posts", async () => {
  mocks.authenticated = true;
  const destinations: string[] = [];
  for (let i = 0; i < 2; i++) {
    try {
      await WritePage({ searchParams: Promise.resolve({}) });
    } catch (error) {
      destinations.push((error as Error).message);
    }
  }
  expect(destinations).toHaveLength(2);
  expect(destinations[0]).toMatch(/^redirect:\/write\?new=[0-9a-f-]{36}$/);
  expect(destinations[0]).not.toBe(destinations[1]);
  expect(mocks.read).not.toHaveBeenCalled();
});
it("renders local draft management when the remote listing is unavailable", async () => {
  mocks.authenticated = true;
  mocks.read.mockRejectedValueOnce(new Error("GitHub unavailable"));
  const page = await ManagePage({
    searchParams: Promise.resolve({ tab: "drafts" }),
  });
  const management = page.props.children.find(
    (child: { type: unknown }) => child.type === ManagePosts,
  );
  expect(management.props).toMatchObject({
    posts: [],
    initialTab: "drafts",
    unavailable: true,
  });
});
it("redirects before reading any protected content and retains the requested edit", async () => {
  await expect(
    WritePage({ searchParams: Promise.resolve({ slug: "post-1" }) }),
  ).rejects.toThrow("redirect:/login?next=%2Fwrite%3Fslug%3Dpost-1");
  await expect(ManagePage()).rejects.toThrow("redirect:/login?next=%2Fmanage");
  await expect(
    ManagePage({ searchParams: Promise.resolve({ tab: "private" }) }),
  ).rejects.toThrow("redirect:/login?next=%2Fmanage%3Ftab%3Dprivate");
  expect(mocks.read).not.toHaveBeenCalled();
});
it("already authenticated administrators skip login safely", async () => {
  mocks.authenticated = true;
  await expect(
    LoginPage({ searchParams: Promise.resolve({ next: "/write" }) }),
  ).rejects.toThrow("redirect:/write");
  await expect(
    LoginPage({
      searchParams: Promise.resolve({ next: "//attacker.example" }),
    }),
  ).rejects.toThrow("redirect:/manage");
});
