import { createHmac, webcrypto } from "node:crypto";
import { issueSignedToken } from "@vercel/blob";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createWriterSession,
  verifyWriterSession,
  sameOrigin,
  allowLoginAttempt,
} from "./writer-auth";
import {
  POST as uploadChunk,
  PUT,
  DELETE,
} from "@/app/api/write/posts/[slug]/route";
import { POST as imageUpload } from "@/app/api/write/images/route";
import { POST as login, DELETE as logout } from "@/app/api/write/session/route";
const state = vi.hoisted(() => ({ cookie: "" }));
vi.mock("server-only", () => ({}));
vi.mock("@vercel/blob", () => ({
  issueSignedToken: vi.fn(async (options) => ({
    delegationToken: `${Buffer.from(JSON.stringify(options)).toString("base64url")}.test-signature`,
    clientSigningToken: "test-signing-key",
    validUntil: options.validUntil,
  })),
}));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => ({ value: state.cookie }) }),
}));
vi.mock("next/cache", () => ({
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
}));
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("crypto", webcrypto);
  vi.stubEnv("BLOB_WEBHOOK_PUBLIC_KEY", "test-public-key");
  vi.stubEnv("WRITE_GITHUB_CLIENT_ID", "test-client");
  vi.stubEnv("WRITE_GITHUB_CLIENT_SECRET", "test-client-secret");
  vi.stubEnv("WRITE_GITHUB_USER_ID", "12345");
  vi.stubEnv("WRITE_SESSION_SECRET", "a".repeat(40));
  vi.stubEnv("WRITE_ORIGIN", "https://blog.example");
  state.cookie = "";
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
describe("writer trust boundaries", () => {
  it("keeps image authorization failures private and preserves response contracts", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const body = JSON.stringify({
      type: "blob.generate-presigned-url",
      payload: {
        pathname: "posts/art/cover/b4300eb9-7058-4f2b-82e0-857745ccc2a9.png",
      },
    });
    async function check(
      status: number,
      data = body,
      origin = "https://blog.example",
    ) {
      const response = await imageUpload(
        new Request("https://blog.example/api/write/images", {
          method: "POST",
          headers: { origin, "content-type": "application/json" },
          body: data,
        }),
      );
      expect(response.status).toBe(status);
      expect(response.headers.get("cache-control")).toBe("no-store");
      return response.json();
    }
    expect(await check(400, "{}")).toEqual({ message: "잘못된 요청입니다." });
    await check(401);
    state.cookie = createWriterSession();
    await check(403, body, "https://other.example");
    await check(400, "{");
    expect(issueSignedToken).not.toHaveBeenCalled();
    vi.mocked(issueSignedToken).mockRejectedValueOnce(
      new Error("sensitive provider detail"),
    );
    expect(await check(400)).toEqual({
      message:
        "이미지 업로드를 승인하지 못했습니다. 로그인과 Blob 설정을 확인해 주세요.",
    });
    expect(log).toHaveBeenLastCalledWith(
      "[writer] Image authorization failed",
      { stage: "signing" },
    );
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/sensitive|b4300eb9/);
  });
  it("accepts current post image folders while rejecting old and unsafe paths", async () => {
    state.cookie = createWriterSession();
    const id = "b4300eb9-7058-4f2b-82e0-857745ccc2a9";
    const request = (pathname: string) =>
      new Request("https://blog.example/api/write/images", {
        method: "POST",
        headers: {
          origin: "https://blog.example",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          type: "blob.generate-presigned-url",
          payload: { pathname },
        }),
      });
    for (const path of [
      `posts/essay/${id}/${id}.webp`,
      `posts/art/post-id/${id}.png`,
    ]) {
      const response = await imageUpload(request(path));
      expect(response.status).toBe(200);
      expect(issueSignedToken).toHaveBeenLastCalledWith({
        pathname: path,
        operations: ["put"],
        allowedContentTypes: [
          "image/png",
          "image/jpeg",
          "image/gif",
          "image/webp",
          "image/avif",
        ],
        maximumSizeInBytes: 20 * 1024 * 1024,
        validUntil: expect.any(Number),
      });
      const expiry = vi.mocked(issueSignedToken).mock.calls.at(-1)![0]
        .validUntil!;
      expect(expiry).toBeGreaterThan(Date.now());
      expect(expiry).toBeLessThanOrEqual(Date.now() + 5 * 60 * 1000);
      expect(await response.json()).toMatchObject({
        type: "blob.generate-presigned-url",
        presignedUrlPayload: { signature: expect.any(String) },
      });
    }
    for (const path of [
      `posts/${id}.jpg`,
      `posts/../${id}/${id}.png`,
      `posts/essay/../${id}.png`,
      `posts/essay/a%2Fb/${id}.png`,
      `posts/essay/a\\b/${id}.png`,
      `posts/essay/${id}/${id}.svg`,
      `other/essay/${id}/${id}.png`,
    ])
      expect((await imageUpload(request(path))).status).toBe(400);
    expect(issueSignedToken).toHaveBeenCalledTimes(2);
  });
  it("rejects forged, expired, malformed, legacy and rotated sessions", () => {
    const now = Date.now();
    const token = createWriterSession(now);
    expect(verifyWriterSession(token, now)).toBe(true);
    expect(verifyWriterSession(`${token.slice(0, -1)}!`, now)).toBe(false);
    expect(verifyWriterSession(token, now + 8 * 3600_000)).toBe(false);
    expect(verifyWriterSession("x".repeat(1000))).toBe(false);
    const payload = token.slice(0, token.lastIndexOf("."));
    const legacy = createHmac("sha256", "a".repeat(40))
      .update(`old-password-hash:${payload}`)
      .digest("base64url");
    expect(verifyWriterSession(`${payload}.${legacy}`, now)).toBe(false);
    vi.stubEnv("WRITE_GITHUB_USER_ID", "67890");
    expect(verifyWriterSession(token, now)).toBe(false);
    vi.stubEnv("WRITE_GITHUB_USER_ID", "12345");
    vi.stubEnv("WRITE_SESSION_SECRET", "b".repeat(40));
    expect(verifyWriterSession(token, now)).toBe(false);
  });
  it("denies all post mutations and image token requests before storage is called", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const context = { params: Promise.resolve({ slug: "post-a" }) };
    const request = (method: string, origin = "https://blog.example") =>
      new Request("https://blog.example/api/write/posts/post-a", {
        method,
        headers: { origin, "content-type": "application/json" },
        body: "{}",
      });
    expect((await PUT(request("PUT"), context)).status).toBe(401);
    expect((await uploadChunk(request("POST"), context)).status).toBe(401);
    expect((await DELETE(request("DELETE"), context)).status).toBe(401);
    expect(
      (
        await imageUpload(
          new Request("https://blog.example/api/write/images", {
            method: "POST",
            headers: {
              origin: "https://blog.example",
              "content-type": "application/json",
            },
            body: JSON.stringify({
              type: "blob.generate-presigned-url",
              payload: { pathname: "posts/a.png" },
            }),
          }),
        )
      ).status,
    ).toBe(401);
    state.cookie = createWriterSession();
    expect(
      (
        await imageUpload(
          new Request("https://blog.example/api/write/images", {
            method: "POST",
            headers: {
              origin: "https://attacker.example",
              "content-type": "application/json",
            },
            body: JSON.stringify({
              type: "blob.generate-presigned-url",
              payload: { pathname: "posts/a.png" },
            }),
          }),
        )
      ).status,
    ).toBe(403);
    expect(issueSignedToken).not.toHaveBeenCalled();
    expect(
      (await PUT(request("PUT", "https://attacker.example"), context)).status,
    ).toBe(403);
    expect(
      (await uploadChunk(request("POST", "https://attacker.example"), context))
        .status,
    ).toBe(403);
    expect(
      (await DELETE(request("DELETE", "https://attacker.example"), context))
        .status,
    ).toBe(403);
    expect(sameOrigin(new Request("https://blog.example"))).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("checks the request origin in development and the configured origin in production", () => {
    const request = new Request("http://localhost:3001/api/write/session", {
      method: "POST",
      headers: { origin: "http://localhost:3001" },
    });
    vi.stubEnv("WRITE_ORIGIN", "http://localhost:3000");
    vi.stubEnv("NODE_ENV", "development");
    expect(sameOrigin(request)).toBe(true);
    expect(
      sameOrigin(
        new Request(request.url, {
          headers: { host: "127.0.0.1:3100", origin: "http://127.0.0.1:3100" },
        }),
      ),
    ).toBe(true);
    expect(
      sameOrigin(
        new Request(request.url, {
          headers: { origin: "http://localhost:3000" },
        }),
      ),
    ).toBe(false);
    vi.stubEnv("NODE_ENV", "production");
    expect(sameOrigin(request)).toBe(false);
    expect(
      sameOrigin(
        new Request(request.url, {
          headers: { origin: "http://localhost:3000" },
        }),
      ),
    ).toBe(true);
    vi.stubEnv("NODE_ENV", "development");
    expect(
      sameOrigin(
        new Request(request.url, {
          headers: { origin: "http://attacker.example" },
        }),
      ),
    ).toBe(false);
    expect(sameOrigin(new Request(request.url))).toBe(false);
  });
  it("rejects the old password login and clears sessions on logout", async () => {
    const request = () =>
      new Request("https://blog.example/api/write/session", {
        method: "POST",
        headers: {
          origin: "https://blog.example",
          "content-type": "application/json",
        },
        body: JSON.stringify({ password: "previous-password" }),
      });
    const failure = await login(request());
    expect(failure.status).toBe(400);
    expect(failure.headers.get("set-cookie")).toBeNull();
    const cleared = await logout(
      new Request("https://blog.example/api/write/session", {
        method: "DELETE",
        headers: { origin: "https://blog.example" },
      }),
    );
    expect(cleared.headers.get("set-cookie")).toContain("Max-Age=0");
    expect(cleared.headers.get("set-cookie")).toContain("HttpOnly");
    expect(cleared.headers.get("set-cookie")).toContain("SameSite=strict");
  });
  it("isolates login attempts by trusted client IP and rejects missing or spoofed proxy chains", () => {
    vi.stubEnv("VERCEL", "1");
    const request = (ip: string) =>
      new Request("https://blog.example/api/write/session", {
        headers: { "x-forwarded-for": ip },
      });
    const now = Date.now() + 100_000;
    for (let i = 0; i < 5; i++)
      expect(allowLoginAttempt(request("192.0.2.1"), now)).toBe(true);
    expect(allowLoginAttempt(request("192.0.2.1"), now)).toBe(false);
    expect(allowLoginAttempt(request("192.0.2.2"), now)).toBe(true);
    expect(allowLoginAttempt(request("192.0.2.1"), now + 60_001)).toBe(true);
    expect(allowLoginAttempt(request(""), now)).toBe(false);
    expect(allowLoginAttempt(request("fe80::1%eth0"), now)).toBe(false);
    expect(allowLoginAttempt(request("192.0.2.1, 192.0.2.2"), now)).toBe(false);
    for (let i = 0; i < 5; i++)
      expect(allowLoginAttempt(request("2001:4860:4860::8888"), now)).toBe(
        true,
      );
    expect(allowLoginAttempt(request("2001:4860:4860:0:0:0:0:8888"), now)).toBe(
      false,
    );
  });
});
