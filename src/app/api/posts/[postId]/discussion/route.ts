import { createHash, randomBytes } from "node:crypto";
import { revalidateTag } from "next/cache";
import { NextResponse, type NextRequest } from "next/server";
import {
  NICKNAME_MAX_LENGTH,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
} from "@/domain/comment-limits";
import { actionSchema } from "@/domain/discussion";
import { isPostPublic } from "@/infrastructure/github/posts";
import {
  changeComment,
  DiscussionError,
  getDiscussion,
  setLike,
} from "@/infrastructure/postgres/discussion";
import { createRateLimiter, isWriter, sameOrigin } from "@/lib/writer-auth";
import { readLimitedResponseText } from "@/lib/limited-response";

type Context = { params: Promise<{ postId: string }> };
const production = process.env.NODE_ENV === "production";
const visitorCookie = production ? "__Host-blog-visitor" : "blog-visitor";
const allowComment = createRateLimiter(10);
const allowPassword = createRateLimiter(12);
const allowLike = createRateLimiter(30);
const headers = { "Cache-Control": "private, no-store" };

async function readAction(request: NextRequest) {
  if (!sameOrigin(request))
    throw new DiscussionError("요청 출처를 확인할 수 없습니다.", 403);
  if (
    request.headers.get("content-type")?.split(";")[0].trim() !==
    "application/json"
  )
    throw new DiscussionError("JSON 요청이 필요합니다.", 415);
  try {
    const text = await readLimitedResponseText(
      new Response(request.body, { headers: request.headers }),
      16384,
    );
    return actionSchema.parse(JSON.parse(text));
  } catch {
    throw new DiscussionError(
      `입력값과 프로필을 확인해 주세요. 닉네임은 1~${NICKNAME_MAX_LENGTH}자, 비밀번호는 ${PASSWORD_MIN_LENGTH}~${PASSWORD_MAX_LENGTH}자입니다.`,
      400,
    );
  }
}

async function handle(request: NextRequest, { params }: Context) {
  try {
    const { postId } = await params;
    const page = Number(request.nextUrl.searchParams.get("page") ?? 1);
    if (
      !Number.isSafeInteger(page) ||
      page < 1 ||
      page > 100000 ||
      !postId ||
      postId.length > 200
    )
      throw new DiscussionError("잘못된 주소입니다.", 400);

    const action = request.method === "POST" ? await readAction(request) : null;
    if (action) {
      const allowed =
        action.action === "like"
          ? allowLike
          : action.action === "create"
            ? allowComment
            : allowPassword;
      if (!allowed(request))
        throw new DiscussionError(
          "요청이 많습니다. 1분 후 다시 시도해 주세요.",
          429,
        );
    }
    if (!(await isPostPublic(postId)))
      return NextResponse.json(
        {
          code: "POST_UNAVAILABLE",
          message: "공개된 게시글을 찾을 수 없습니다.",
        },
        { status: 404, headers },
      );
    const admin = await isWriter();
    const cookie = request.cookies.get(visitorCookie)?.value;
    const known = cookie && /^[a-f0-9]{64}$/.test(cookie);
    if (!known && action?.action === "like")
      throw new DiscussionError(
        "좋아요를 누르려면 쿠키를 허용하고 새로고침해 주세요.",
        400,
      );
    const token = known ? cookie : randomBytes(32).toString("hex");
    const visitor = createHash("sha256")
      .update(postId)
      .update(":")
      .update(token)
      .digest();

    let currentPage = page;
    if (action) {
      let changed = true;
      if (action.action === "like") {
        changed = await setLike(postId, visitor, action.liked);
      } else {
        const revealed = await changeComment(postId, action, admin);
        if (revealed) return NextResponse.json(revealed, { headers });
        if (action.action === "create" && !action.parentId) currentPage = 1;
      }
      if (changed) revalidateTag(`discussion:${postId}`, { expire: 0 });
    }
    const result = await getDiscussion(postId, visitor, admin, currentPage);
    const response = NextResponse.json(result, { headers });
    if (!known)
      response.cookies.set(visitorCookie, token, {
        path: "/",
        httpOnly: true,
        secure: production,
        sameSite: "lax",
        maxAge: 365 * 86400,
      });
    return response;
  } catch (error) {
    if (error instanceof DiscussionError)
      return NextResponse.json(
        { message: error.message },
        { status: error.status, headers },
      );
    console.error("[discussion] Request failed", {
      method: request.method,
      code: error instanceof Error && "code" in error ? error.code : undefined,
    });
    return NextResponse.json(
      {
        message:
          "지금은 댓글과 좋아요를 이용할 수 없습니다. 잠시 후 다시 시도해 주세요.",
      },
      { status: 503, headers },
    );
  }
}

export const GET = handle;
export const POST = handle;
