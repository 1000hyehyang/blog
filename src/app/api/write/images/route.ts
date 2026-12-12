import { issueSignedToken } from "@vercel/blob";
import {
  handleUploadPresigned,
  type GeneratePresignedUrlEvent,
} from "@vercel/blob/client";
import { NextResponse } from "next/server";
import { isWriter, sameOrigin } from "@/lib/writer-auth";
import { readWriterJson } from "@/lib/writer-api";
import { IMAGE_UPLOAD_TYPES, MAX_IMAGE_UPLOAD_BYTES } from "@/config/images";

const headers = { "Cache-Control": "no-store" };

function failure(status: number, message: string) {
  return NextResponse.json({ message }, { status, headers });
}

export async function POST(request: Request) {
  let stage: "request" | "signing" | "presigning" = "request";
  try {
    const authenticated = await isWriter();
    const originAllowed = sameOrigin(request);
    // Malformed envelopes have always returned 400, even without a session.
    const body = (await readWriterJson(
      request,
      16_000,
    )) as GeneratePresignedUrlEvent;
    if (body?.type !== "blob.generate-presigned-url")
      return failure(400, "잘못된 요청입니다.");
    if (!authenticated) return failure(401, "로그인이 필요합니다.");
    if (!originAllowed) return failure(403, "요청 출처를 확인할 수 없습니다.");
    const result = await handleUploadPresigned({
      request,
      body,
      getSignedToken: async (pathname) => {
        if (
          !/^posts\/[a-z0-9-]+\/[a-zA-Z0-9_-]{1,100}\/[a-f0-9-]{36}\.(png|jpg|jpeg|gif|webp|avif)$/.test(
            pathname,
          )
        )
          throw new Error("Invalid image path");
        stage = "signing";
        const token = await issueSignedToken({
          pathname,
          operations: ["put"],
          allowedContentTypes: IMAGE_UPLOAD_TYPES,
          maximumSizeInBytes: MAX_IMAGE_UPLOAD_BYTES,
          validUntil: Date.now() + 5 * 60 * 1000,
        });
        stage = "presigning";
        return { token, urlOptions: { addRandomSuffix: true } };
      },
    });
    return NextResponse.json(result, { headers });
  } catch {
    if (stage !== "request")
      console.error("[writer] Image authorization failed", { stage });
    return failure(
      400,
      "이미지 업로드를 승인하지 못했습니다. 로그인과 Blob 설정을 확인해 주세요.",
    );
  }
}
