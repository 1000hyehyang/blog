import { expect, test } from "@playwright/test";
import { defaultAvatar } from "../../src/domain/avatar";
import { mockGitHubAuthorization } from "./github-login";
import { testSessionCookie, testSessionSecure } from "./writer-credentials";

test("discussion API masks bodies, enforces ownership, depth and post scope and cleans up threads", async ({
  request,
  page,
  baseURL,
}, info) => {
  test.setTimeout(90000);
  const mobile = info.project.name === "mobile";
  const url = `/api/posts/${mobile ? "post-4" : "post-3"}/discussion`;
  const headers = {
    origin: baseURL!,
    "x-forwarded-for": mobile ? "192.0.2.4" : "192.0.2.3",
  };
  const send = (data: object, path = url) =>
    request.post(path, { data, headers });
  const password = "comment-password";
  const body = "Private text <strong>for author only</strong>";
  const create = {
    action: "create",
    nickname: "산책을좋아하는고양이",
    avatar: defaultAvatar,
    parentId: null,
    body,
    password,
    secret: true,
  };
  expect((await send({ ...create, admin: true })).status()).toBe(400);
  expect((await send({ ...create, password: undefined })).status()).toBe(400);
  expect(
    (await send({ ...create, website: "https://spam.example" })).status(),
  ).toBe(400);
  const tooLong = await send({ ...create, nickname: create.nickname + "님" });
  expect(tooLong.status()).toBe(400);
  expect((await tooLong.json()).message).toContain("닉네임은 1~10자");
  expect(
    (
      await send({ ...create, avatar: { ...defaultAvatar, hair: "hair-999" } })
    ).status(),
  ).toBe(400);
  expect((await send(create, "/api/posts/absent/discussion")).status()).toBe(
    404,
  );
  expect(
    (
      await request.post(url, {
        headers: { ...headers, origin: "https://other.example" },
        data: create,
      })
    ).status(),
  ).toBe(403);
  const created = await send(create);
  expect(created.status(), await created.text()).toBe(200);
  expect((await send(create)).status()).toBe(409);
  expect(created.headers()["cache-control"]).toContain("no-store");
  // The standalone HTTP client won't replay Secure cookies on loopback HTTP.
  const visitor = created.headers()["set-cookie"];
  expect(visitor).toContain("HttpOnly");
  if (testSessionSecure) expect(visitor).toContain("Secure");
  const visitorHeaders = { ...headers, cookie: visitor.split(";")[0] };
  expect(await created.text()).not.toMatch(
    /Private text|scrypt|password|author_ip|192\.0\.2\./,
  );
  const [parent] = (await created.json()).comments;
  expect(parent).toMatchObject({ body: null, secret: true, admin: false });
  const id = parent.id;
  const reveal = { action: "reveal", password, id };
  expect((await send({ ...reveal, password: "wrong-password" })).status()).toBe(
    403,
  );
  expect((await send(reveal, "/api/posts/post-5/discussion")).status()).toBe(
    404,
  );
  const access = await (await send(reveal)).json();
  expect(access).toMatchObject({ body, secret: true });
  expect(access.editToken.expiresAt).toBeGreaterThan(Date.now());
  expect(JSON.stringify(access)).not.toContain("scrypt");
  const edit = { action: "edit", id, password, body: "changed", secret: true };
  expect((await send({ ...edit, password: "wrong-password" })).status()).toBe(
    403,
  );
  expect((await send(edit)).ok()).toBeTruthy();
  expect(await (await send(reveal)).json()).toMatchObject({ body: "changed" });
  const reply = { ...create, body: "reply", parentId: id, secret: false };
  expect((await send(reply, "/api/posts/post-5/discussion")).status()).toBe(
    404,
  );
  const child = (await (await send(reply)).json()).comments[1];
  const tokenEdit = {
    ...edit,
    password: undefined,
    editToken: access.editToken,
  };
  expect((await send({ ...tokenEdit, id: child.id })).status()).toBe(403);
  expect(
    (
      await send({
        ...tokenEdit,
        editToken: {
          ...access.editToken,
          expiresAt: access.editToken.expiresAt + 1,
        },
      })
    ).status(),
  ).toBe(403);
  expect((await send({ ...reply, parentId: child.id })).status()).toBe(404);
  expect((await send({ action: "delete", id })).status()).toBe(403);
  for (const liked of [true, true, false, false]) {
    const response = await request.post(url, {
      headers: visitorHeaders,
      data: { action: "like", liked },
    });
    const data = await response.json();
    expect(data).toMatchObject({ liked, likes: Number(liked) });
    expect(JSON.stringify(data)).not.toContain("changed");
  }

  await mockGitHubAuthorization(page);
  await page.goto("/manage");
  await page.getByRole("button", { name: "GitHub로 로그인" }).click();
  await expect(page).toHaveURL("/manage");
  const admin = page.request;
  const session = (await page.context().cookies()).find(
    (cookie) => cookie.name === testSessionCookie,
  );
  expect(session?.httpOnly).toBe(true);
  const adminHeaders = {
    ...headers,
    "x-forwarded-for": mobile ? "192.0.2.6" : "192.0.2.5",
    cookie: `${testSessionCookie}=${session!.value}`,
  };
  const list = await (await admin.get(url, { headers: adminHeaders })).json();
  expect(list.admin).toBe(true);
  expect(list.comments[0].body).toBe("changed");
  const posted = await admin.post(url, {
    headers: adminHeaders,
    data: { ...reply, nickname: "owner", password: undefined },
  });
  expect(posted.status(), await posted.text()).toBe(200);
  const owner = (await posted.json()).comments[2];
  expect(owner.admin).toBe(true);
  const adminEdited = await admin.post(url, {
    headers: adminHeaders,
    data: {
      action: "edit",
      id: owner.id,
      body: "owner edited",
      secret: false,
    },
  });
  expect(adminEdited.status()).toBe(200);
  expect((await adminEdited.json()).comments[2].body).toBe("owner edited");
  expect(
    (
      await admin.post(url, {
        headers: adminHeaders,
        data: {
          action: "edit",
          id: child.id,
          body: "unauthorized",
          secret: false,
        },
      })
    ).status(),
  ).toBe(403);
  const deleted = await admin.post(url, {
    headers: adminHeaders,
    data: { action: "delete", id },
  });
  const data = await deleted.json();
  expect(data.comments[0]).toMatchObject({
    deleted: true,
    nickname: null,
    avatar: null,
    body: null,
  });
  expect(data.count).toBe(2);
  expect((await send(reply)).status()).toBe(404);
  const remove = (id: string) => send({ action: "delete", id, password });
  expect((await (await remove(child.id)).json()).comments).toHaveLength(2);
  expect((await remove(owner.id)).status()).toBe(403);
  const removeOwner = await admin.post(url, {
    headers: adminHeaders,
    data: { action: "delete", id: owner.id },
  });
  expect((await removeOwner.json()).comments).toHaveLength(0);
  expect((await send(reveal)).status()).toBe(404);
});

test("secret thread restricts guest replies and lets root author reveal admin secret replies", async ({
  request,
  page,
  baseURL,
}, info) => {
  test.setTimeout(90000);
  const mobile = info.project.name === "mobile";
  const url = `/api/posts/${mobile ? "post-7" : "post-6"}/discussion`;
  const headers = {
    origin: baseURL!,
    "x-forwarded-for": mobile ? "192.0.2.12" : "192.0.2.11",
  };
  const send = (data: object) => request.post(url, { data, headers });
  const rootPassword = "root-secret-password";
  const rootBody = "친구만 볼 수 있는 비밀 질문";
  const adminReplyBody = "관리자의 1:1 비밀 답변";
  const baseCreate = {
    action: "create",
    nickname: "비밀질문자",
    avatar: defaultAvatar,
    parentId: null,
    body: rootBody,
    password: rootPassword,
    secret: true,
  };

  const created = await send(baseCreate);
  expect(created.status(), await created.text()).toBe(200);
  const [root] = (await created.json()).comments;

  // Stranger cannot reply to a secret root without root password or valid parentToken.
  expect(
    (
      await send({
        ...baseCreate,
        parentId: root.id,
        password: "stranger-password",
        body: "무단 침입 답글",
      })
    ).status(),
  ).toBe(403);

  await mockGitHubAuthorization(page);
  await page.goto("/manage");
  await page.getByRole("button", { name: "GitHub로 로그인" }).click();
  await expect(page).toHaveURL("/manage");
  const session = (await page.context().cookies()).find(
    (cookie) => cookie.name === testSessionCookie,
  );
  const adminHeaders = {
    ...headers,
    "x-forwarded-for": mobile ? "192.0.2.14" : "192.0.2.13",
    cookie: `${testSessionCookie}=${session!.value}`,
  };
  const sendAdmin = (data: object) =>
    page.request.post(url, { data, headers: adminHeaders });

  // Admin posts a secret reply under the guest's secret root.
  const adminReplyResponse = await sendAdmin({
    ...baseCreate,
    nickname: "owner",
    password: undefined,
    parentId: root.id,
    body: adminReplyBody,
    secret: true,
  });
  expect(adminReplyResponse.status(), await adminReplyResponse.text()).toBe(
    200,
  );
  const adminReply = (await adminReplyResponse.json()).comments.find(
    (comment: { parentId: string | null; admin: boolean }) =>
      comment.parentId === root.id && comment.admin,
  );
  expect(adminReply).toBeTruthy();

  // Public GET masks both root and admin secret reply.
  const guestView = await (await request.get(url, { headers })).json();
  expect(guestView.comments).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ id: root.id, body: null, secret: true }),
      expect.objectContaining({ id: adminReply.id, body: null, secret: true }),
    ]),
  );

  // Unlocking root returns editToken AND one-shot map of admin secret replies.
  const rootReveal = await send({
    action: "reveal",
    id: root.id,
    password: rootPassword,
  });
  expect(rootReveal.status()).toBe(200);
  const rootAccess = await rootReveal.json();
  expect(rootAccess).toMatchObject({
    body: rootBody,
    secret: true,
    replies: { [adminReply.id]: adminReplyBody },
  });
  expect(rootAccess.editToken).toBeTruthy();

  // Direct reveal of admin secret reply succeeds only with root password, without issuing editToken.
  expect(
    (
      await send({
        action: "reveal",
        id: adminReply.id,
        password: "wrong-password",
      })
    ).status(),
  ).toBe(403);
  const adminReveal = await send({
    action: "reveal",
    id: adminReply.id,
    password: rootPassword,
  });
  expect(adminReveal.status()).toBe(200);
  const adminAccess = await adminReveal.json();
  expect(adminAccess).toEqual({ body: adminReplyBody, secret: true });
  expect(adminAccess.editToken).toBeUndefined();

  // Guest still cannot edit or delete admin's secret reply even with root password.
  expect(
    (
      await send({
        action: "edit",
        id: adminReply.id,
        password: rootPassword,
        body: "변조 시도",
        secret: false,
      })
    ).status(),
  ).toBe(403);
  expect(
    (
      await send({
        action: "delete",
        id: adminReply.id,
        password: rootPassword,
      })
    ).status(),
  ).toBe(403);

  // Tampered parentToken is rejected, and parentToken on a root comment is schema-rejected.
  expect(
    (
      await send({
        ...baseCreate,
        parentId: null,
        parentToken: rootAccess.editToken,
        body: "잘못된 토큰 사용",
      })
    ).status(),
  ).toBe(400);
  expect(
    (
      await send({
        ...baseCreate,
        parentId: root.id,
        password: "stranger-password",
        parentToken: {
          ...rootAccess.editToken,
          expiresAt: rootAccess.editToken.expiresAt + 1,
        },
        body: "위조 토큰 답글",
      })
    ).status(),
  ).toBe(403);

  // Root author can reply with valid parentToken even using a different reply password.
  const authorReply = await send({
    ...baseCreate,
    parentId: root.id,
    parentToken: rootAccess.editToken,
    password: "another-reply-password",
    body: "답변 감사합니다!",
    secret: true,
  });
  expect(authorReply.status(), await authorReply.text()).toBe(200);
  const replyComments = (await authorReply.json()).comments;
  const guestReply = replyComments.find(
    (comment: { parentId: string | null; admin: boolean }) =>
      comment.parentId === root.id && !comment.admin,
  );
  expect(guestReply).toBeTruthy();

  // Admin secret root comment cannot be revealed or replied to by guests.
  const adminRootResponse = await sendAdmin({
    ...baseCreate,
    nickname: "owner",
    password: undefined,
    parentId: null,
    body: "관리자 전용 비밀 메모",
    secret: true,
  });
  expect(adminRootResponse.status()).toBe(200);
  const adminRoot = (await adminRootResponse.json()).comments[0];
  expect(
    (
      await send({
        action: "reveal",
        id: adminRoot.id,
        password: rootPassword,
      })
    ).status(),
  ).toBe(403);
  expect(
    (
      await send({
        ...baseCreate,
        parentId: adminRoot.id,
        password: rootPassword,
        body: "관리자 비밀글 답글 시도",
      })
    ).status(),
  ).toBe(403);

  // Clean up all comments created in this test.
  for (const commentId of [
    adminRoot.id,
    guestReply.id,
    adminReply.id,
    root.id,
  ]) {
    const removed = await sendAdmin({ action: "delete", id: commentId });
    expect(removed.status()).toBe(200);
  }
  const finalList = await (await request.get(url, { headers })).json();
  expect(finalList.comments).toHaveLength(0);
});
