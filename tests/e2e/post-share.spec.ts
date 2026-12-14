import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.route("https://t1.kakaocdn.net/kakao_js_sdk/**", (route) =>
    route.abort(),
  );
  await page.goto("/fixture-id-8?from=home#comments-title");
  await expect(page.locator('[data-reveal="scroll"]').first()).toHaveAttribute(
    "style",
    /opacity: 1/,
  );
});

test("태그와 공유 아이콘을 화면 너비에 맞게 정렬한다", async ({
  page,
  isMobile,
}, testInfo) => {
  const footer = page.locator("article footer");
  const group = footer.getByRole("group", { name: "공유하기" });
  const tags = footer.getByLabel("포스트 태그");
  const copy = group.getByRole("button", { name: "URL 복사" });
  await expect(group.locator("button, a")).toHaveCount(3);
  await expect(copy).toHaveCSS("width", "44px");
  await expect(copy.locator("span")).toHaveCSS("width", "36px");
  await expect(group).toHaveText("");

  const checkLayout = async () => {
    // Measure all elements together so scroll anchoring cannot shift one reading.
    const layout = await footer.evaluate((element) => {
      const row = element.getBoundingClientRect();
      const tags = element
        .querySelector('[aria-label="포스트 태그"]')!
        .getBoundingClientRect();
      const share = element
        .querySelector('[aria-label="공유하기"]')!
        .getBoundingClientRect();
      const middle = element
        .querySelector('[aria-label="카카오톡으로 공유하기"]')!
        .getBoundingClientRect();
      const comments = document
        .getElementById("comments-title")!
        .getBoundingClientRect();
      return {
        row,
        tags,
        share,
        center: middle.left + middle.width / 2,
        commentsTop: comments.top,
        overflow: element.scrollWidth - element.clientWidth,
      };
    });
    const { row, tags, share } = layout;
    expect(layout.overflow).toBe(0);
    expect(row.bottom).toBeLessThan(layout.commentsTop);
    if (isMobile) {
      expect(layout.center).toBeCloseTo(row.left + row.width / 2);
      expect(share.top).toBeGreaterThan(tags.bottom);
    } else {
      expect(share.right).toBeCloseTo(row.right);
      expect(tags.right).toBeLessThan(share.left);
      expect(share.top).toBeGreaterThan(tags.top);
      expect(share.top + share.height / 2).toBeLessThan(tags.bottom);
    }
  };

  await checkLayout();
  await footer.screenshot({ path: testInfo.outputPath("share.png") });
  if (isMobile) {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.evaluate(() => document.documentElement.classList.add("dark"));
    await footer.screenshot({ path: testInfo.outputPath("share-small.png") });
  }

  await tags.locator("ul").evaluate((list) => {
    const item = list.firstElementChild!;
    for (let i = 0; i < 12; i++) list.append(item.cloneNode(true));
    item.querySelector("a")!.textContent = "#" + "long".repeat(40);
  });
  await checkLayout();
});

test("X 작성 링크에 제목과 대표 주소를 전달한다", async ({ page }) => {
  const group = page.getByRole("group", { name: "공유하기" });
  const url = await page.locator('link[rel="canonical"]').getAttribute("href");
  expect(url).toMatch(/\/fixture-id-8$/);
  const x = group.getByRole("link", { name: /X에 게시하기/ });
  const intent = new URL((await x.getAttribute("href"))!);
  expect(intent.origin + intent.pathname).toBe("https://x.com/intent/tweet");
  expect(intent.searchParams.get("text")).toBe("Fixture Post 8");
  expect(intent.searchParams.get("url")).toBe(url);
});

test("카카오톡 SDK가 없으면 기기 공유 창에 글 제목과 URL을 전달한다", async ({
  page,
}) => {
  const shares: ShareData[] = [];
  await page.exposeFunction("sharePost", (data: ShareData) =>
    shares.push(data),
  );
  await page.evaluate(() => {
    Object.defineProperty(navigator, "share", {
      value: Reflect.get(window, "sharePost"),
    });
  });
  await page.getByRole("button", { name: /카카오톡/ }).click();
  const url = await page.locator('link[rel="canonical"]').getAttribute("href");
  await expect.poll(() => shares).toEqual([{ title: "Fixture Post 8", url }]);
});

test("기기 공유를 취소하면 링크를 복사하지 않는다", async ({ page }) => {
  await page.evaluate(() => {
    Object.defineProperty(navigator, "share", {
      value: async () => {
        throw new DOMException("Cancelled", "AbortError");
      },
    });
    Object.defineProperty(navigator, "clipboard", { value: undefined });
  });
  await page.getByRole("button", { name: /카카오톡/ }).click();
  await expect(page.getByRole("textbox", { name: "게시글 URL" })).toHaveCount(
    0,
  );
});

test("URL 복사 버튼으로 게시글 대표 주소를 복사한다", async ({ page }) => {
  const url = await page.locator('link[rel="canonical"]').getAttribute("href");
  const copies: string[] = [];
  await page.exposeFunction("copyLink", (value: string) => copies.push(value));
  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: Reflect.get(window, "copyLink") },
    });
  });
  const group = page.getByRole("group", { name: "공유하기" });
  await group.getByRole("button", { name: "URL 복사" }).click();
  await expect.poll(() => copies).toEqual([url]);
  await expect(group).toHaveText("");
});

test("공유와 복사가 모두 불가능하면 이동하지 않고 URL을 표시한다", async ({
  page,
}) => {
  const url = await page.locator('link[rel="canonical"]').getAttribute("href");
  await page.evaluate(() => {
    Object.defineProperty(navigator, "share", { value: undefined });
    Object.defineProperty(navigator, "clipboard", { value: undefined });
  });
  const group = page.getByRole("group", { name: "공유하기" });
  await group.getByRole("button", { name: /카카오톡/ }).click();
  await expect(group.getByRole("textbox", { name: "게시글 URL" })).toHaveValue(
    url!,
  );
  await expect(group).toHaveText("");
});
