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
