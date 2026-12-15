import { test, expect } from "@playwright/test";

test("guest profile, private comment, edit, reply and likes", async ({
  page,
  isMobile,
}, info) => {
  test.setTimeout(90000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setExtraHTTPHeaders({
    "x-forwarded-for": isMobile ? "192.0.2.2" : "192.0.2.1",
  });
  await page.goto((isMobile ? "/post-2" : "/post-1") + "#comments-title");
  const discussion = page.getByRole("region", { name: /Comments/ });
  const form = discussion.getByRole("form", { name: "댓글 작성" });
  await discussion.scrollIntoViewIfNeeded();
  await expect(form).toBeVisible({ timeout: 15000 });
  await form.getByRole("button", { name: "프로필 꾸미기" }).click();
  const dialog = page.getByRole("dialog", { name: "프로필 꾸미기" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "눈", exact: true }).click();
  await dialog.getByRole("button", { name: "눈 2", exact: true }).click();
  await dialog
    .getByRole("button", { name: "눈 색상 하늘", exact: true })
    .click();
  await dialog.getByRole("button", { name: "눈썹", exact: true }).click();
  await dialog.getByRole("button", { name: "눈썹 3", exact: true }).click();
  await dialog
    .getByRole("button", { name: "눈썹 색상 갈색", exact: true })
    .click();
  await dialog.getByRole("button", { name: "머리", exact: true }).click();
  await dialog.getByRole("button", { name: "머리 7", exact: true }).click();
  await expect(
    dialog.getByRole("button", { name: "머리 7", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.screenshot({ path: info.outputPath("profile.png") });
  await dialog.getByRole("button", { name: "소품", exact: true }).click();
  await dialog.getByRole("button", { name: "안경 1", exact: true }).click();
  await dialog.getByRole("button", { name: "헤어 1", exact: true }).click();
  await expect(
    dialog.getByRole("button", { name: "안경 1", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(
    dialog.getByRole("button", { name: "헤어 1", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await dialog.getByRole("button", { name: "적용하기" }).click();
  await expect(dialog).not.toBeVisible();
  const password = "sample-password";
  await form.getByLabel("닉네임").fill("산책을좋아하는고양이님");
  await expect(form.getByLabel("닉네임")).toHaveValue("산책을좋아하는고양이");
  await form.getByLabel("비밀번호").fill(password);
  const body = form.getByLabel("댓글 내용");
  await expect(form.getByText("0 / 2,000", { exact: true })).toBeVisible();
  await body.fill("가".repeat(2000));
  const counter = form.getByText("2000 / 2,000", { exact: true });
  await expect(counter).toBeVisible();
  const fieldBox = (await body.boundingBox())!;
  const counterBox = (await counter.boundingBox())!;
  expect(counterBox.y).toBeGreaterThanOrEqual(fieldBox.y + fieldBox.height);
  expect(counterBox.x).toBeGreaterThan(fieldBox.x + fieldBox.width / 2);
  await body.fill("비밀 내용입니다.");
  const secret = form.getByRole("button", { name: "비밀댓글" });
  await expect(form.getByRole("checkbox")).toHaveCount(0);
  await expect(secret).toHaveAttribute("aria-pressed", "false");
  await secret.click();
  await expect(secret).toHaveAttribute("aria-pressed", "true");
  await expect(secret).toHaveCSS("font-weight", "700");
  await form.getByRole("button", { name: "등록", exact: true }).click();
  await expect(discussion.getByText("비밀댓글입니다.")).toBeVisible();
  await expect(secret).toHaveAttribute("aria-pressed", "false");
  await expect(discussion.getByText("비밀 내용입니다.")).toHaveCount(0);
  await expect(
    discussion.getByRole("button", { name: /댓글쓰기/ }),
  ).toHaveCount(0);
  const modify = discussion.getByRole("button", { name: "수정", exact: true });
  const prompt = discussion.getByRole("dialog", { name: "댓글 수정" });
  const edit = discussion.getByRole("form", { name: "댓글 수정" });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await modify.click();
  await expect(
    prompt.getByPlaceholder("비밀번호", { exact: true }),
  ).toBeFocused();
  await expect(prompt).toBeInViewport({ ratio: 1 });
  await expect(prompt).toHaveText("확인");
  await expect(prompt).toHaveCSS("box-shadow", "none");
  await expect(prompt.locator("form")).toHaveCSS("opacity", "1");
  const inputBox = (await prompt.getByLabel("비밀번호").boundingBox())!;
  const confirmBox = (await prompt.getByRole("button").boundingBox())!;
  expect(inputBox.x + inputBox.width).toBeLessThanOrEqual(confirmBox.x + 1);
  expect(Math.abs(inputBox.y - confirmBox.y)).toBeLessThan(2);
  await page.screenshot({
    path: info.outputPath("password-prompt.png"),
    scale: "css",
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await prompt.getByLabel("비밀번호").fill("incorrect");
  await prompt.getByRole("button", { name: "확인" }).click();
  await expect(prompt.getByRole("alert")).toContainText("일치하지 않습니다");
  await expect(edit).toHaveCount(0);
  await expect(discussion.getByText("비밀댓글입니다.")).toBeVisible();
  await prompt.getByLabel("비밀번호").fill(password);
  await prompt.getByLabel("비밀번호").press("Enter");
  await expect(edit.getByLabel("댓글 내용")).toHaveValue("비밀 내용입니다.");
  await expect(edit.getByLabel("비밀번호")).toHaveCount(0);
  await expect(discussion.getByText("비밀댓글입니다.")).toHaveCount(0);
  const cancel = edit.getByRole("button", { name: "취소" });
  if (!isMobile) {
    await cancel.hover();
    await expect(cancel).toHaveCSS("font-weight", "600");
  }
  await edit.screenshot({ path: info.outputPath("edit.png"), scale: "css" });
  await cancel.click();
  await expect(discussion.getByText("비밀댓글입니다.")).toBeVisible();
  await discussion.getByText("열람", { exact: true }).click();
  const reveal = discussion.getByRole("dialog", { name: "비밀댓글 보기" });
  await reveal.getByLabel("비밀번호").fill("incorrect");
  await reveal.getByRole("button", { name: "확인" }).click();
  await expect(reveal.getByRole("alert")).toContainText("일치하지 않습니다");
  await reveal.getByLabel("비밀번호").fill(password);
  await reveal.getByRole("button", { name: "확인" }).click();
  await expect(discussion.getByText("비밀 내용입니다.")).toBeVisible();
  const replyTrigger = discussion.getByRole("button", { name: /댓글쓰기/ });
  await expect(replyTrigger).toBeVisible();
  await replyTrigger.click();
  const secretReply = discussion.getByRole("form", { name: "답글 등록" });
  await expect(
    secretReply.getByRole("button", { name: "비밀댓글" }),
  ).toHaveAttribute("aria-pressed", "true");
  await secretReply.getByRole("button", { name: "취소" }).click();
  await modify.click();
  await expect(prompt).toHaveCount(0);
  await expect(edit.getByLabel("댓글 내용")).toHaveValue("비밀 내용입니다.");
  const editSecret = edit.getByRole("button", { name: "비밀댓글" });
  await expect(editSecret).toHaveAttribute("aria-pressed", "true");
  await editSecret.press("Space");
  await expect(editSecret).toHaveAttribute("aria-pressed", "false");
  await edit
    .getByLabel("댓글 내용")
    .fill("오랜만에 들렀어요.\n좋은 글 감사합니다!");
  await edit.getByRole("button", { name: "등록" }).click();
  await expect(discussion.getByText(/오랜만에/)).toBeVisible();
  await modify.click();
  await expect(prompt).toBeVisible();
  await prompt.getByLabel("비밀번호").press("Escape");
  await expect(prompt).toHaveCount(0);
  await modify.click();
  await expect(prompt).toBeVisible();
  await prompt.getByLabel("비밀번호").fill("unsent");
  await discussion.getByRole("button", { name: "삭제" }).click();
  const deletion = discussion.getByRole("dialog", { name: "댓글 삭제" });
  await expect(deletion.getByLabel("비밀번호")).toHaveValue("");
  await discussion.getByText(/오랜만에/).click();
  await expect(deletion).toHaveCount(0);
  await discussion.getByRole("button", { name: /댓글쓰기/ }).click();
  const reply = discussion.getByRole("form", { name: "답글 등록" });
  const replySecret = reply.getByRole("button", { name: "비밀댓글" });
  await replySecret.click();
  await expect(replySecret).toHaveAttribute("aria-pressed", "true");
  await replySecret.click();
  const wideName = "W".repeat(10);
  await reply.getByLabel("닉네임").fill(wideName + "W");
  await expect(reply.getByLabel("닉네임")).toHaveValue(wideName);
  await reply.getByLabel("비밀번호").fill(password);
  await reply.getByLabel("답글 내용").fill("저도 잘 읽었습니다 :)");
  await reply.getByRole("button", { name: "등록" }).click();
  await expect(discussion.getByText(wideName)).toBeVisible();
  await expect(
    discussion.getByRole("button", { name: /댓글쓰기/ }),
  ).toHaveCount(1);
  const like = discussion.getByRole("button", { name: /좋아요/ });
  await like.click();
  await expect(like).toHaveAttribute("aria-pressed", "true");
  await expect(like).toBeEnabled();
  await expect(like).toHaveAccessibleName("좋아요 1개");
  await page.reload();
  await discussion.scrollIntoViewIfNeeded();
  await expect(like).toHaveAttribute("aria-pressed", "true");
  await expect(like).toHaveAccessibleName("좋아요 1개");
  await expect(discussion.locator('article [style*="hair-7.png"]')).toHaveCount(
    1,
  );
  await expect(
    discussion.locator('article [style*="face_item-1.png"]'),
  ).toHaveCount(1);
  await expect(
    discussion.locator('article [style*="hair_item-1.png"]'),
  ).toHaveCount(1);
  if (isMobile) {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.evaluate(() => document.documentElement.classList.add("dark"));
  }
  await expect
    .poll(() => discussion.evaluate((el) => el.scrollWidth - el.clientWidth))
    .toBe(0);
  const nickname = discussion.getByText(wideName);
  const time = discussion
    .getByRole("article")
    .filter({ hasText: wideName })
    .locator("time");
  const nameBox = await nickname.boundingBox();
  const timeBox = await time.boundingBox();
  expect(Math.abs(nameBox!.y - timeBox!.y)).toBeLessThan(8);
  await discussion.screenshot({ path: info.outputPath("comments.png") });
  for (const text of ["오랜만에", "저도 잘"]) {
    await discussion
      .getByRole("article")
      .filter({ hasText: text })
      .getByRole("button", { name: "삭제" })
      .click();
    const remove = discussion.getByRole("dialog", { name: "댓글 삭제" });
    await remove.getByLabel("비밀번호").fill(password);
    await remove.getByRole("button", { name: "확인" }).click();
    await expect(discussion.getByText(text, { exact: false })).toHaveCount(0);
  }
  await expect(discussion.getByRole("article")).toHaveCount(0);
});

test("좋아요는 즉시 표시하고 저장 실패 시 개수와 하트를 복구한다", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const response = Promise.withResolvers<void>();
  const original = {
    likes: 9,
    liked: false,
    admin: false,
    count: 0,
    comments: [],
    page: 1,
    pages: 0,
  };
  let requests = 0;
  await page.route("**/api/posts/post-5/discussion*", async (route) => {
    if (route.request().method() === "GET")
      return route.fulfill({ json: original });
    requests++;
    await response.promise;
    if (requests === 2) {
      return route.fulfill({ status: 503, json: { message: "저장 실패" } });
    }
    const { liked } = route.request().postDataJSON();
    return route.fulfill({
      json: { ...original, liked, likes: 9 + Number(liked) },
    });
  });
  await page.goto("/post-5#comments-title");
  await page.getByRole("region", { name: /Comments/ }).scrollIntoViewIfNeeded();
  const like = page.getByRole("button", { name: /좋아요/ });
  await expect(like).toHaveText("9");
  await like.click();
  await expect(like).toBeDisabled();
  await expect(like).toHaveAccessibleName("좋아요 10개");
  await like.evaluate((button: HTMLButtonElement) => button.click());
  response.resolve();
  await expect(like).toBeEnabled();
  await expect(like).toHaveText("10");
  expect(requests).toBe(1);
  await like.click();
  await expect(page.getByText("저장 실패")).toBeVisible();
  await expect(like).toHaveAttribute("aria-pressed", "true");
  await expect(like).toHaveText("10");
  await like.press("Space");
  await expect(like).toBeEnabled();
  await expect(like).toHaveAttribute("aria-pressed", "false");
  await expect(like).toHaveText("9");
});
