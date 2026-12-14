import "server-only";
import { createHmac, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import type { CommentAccess } from "@/domain/discussion";

function derive(password: string, salt: string) {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(
      password,
      salt,
      32,
      { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 },
      (error, key) => (error ? reject(error) : resolve(key)),
    );
  });
}

export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  return `scrypt-v1:${salt}:${(await derive(password, salt)).toString("hex")}`;
}
export async function checkPassword(password: string, hash: string) {
  const [version, salt, value] = hash.split(":");
  if (version !== "scrypt-v1" || !salt || !value) return false;
  const expected = Buffer.from(value, "hex");
  return (
    expected.length === 32 &&
    timingSafeEqual(expected, await derive(password, salt))
  );
}

// 댓글마다 다른 salt가 포함된 해시로 서명해 다른 댓글의 수정에는 쓸 수 없다.
function editSignature(id: string, hash: string, expiresAt: number) {
  return createHmac("sha256", hash)
    .update(`edit:${id}:${expiresAt}`)
    .digest("hex");
}

export function issueEditToken(id: string, hash: string) {
  const expiresAt = Date.now() + 15 * 60_000;
  return { expiresAt, signature: editSignature(id, hash, expiresAt) };
}

export function verifyEditToken(
  id: string,
  hash: string,
  { expiresAt, signature }: CommentAccess["editToken"],
) {
  return (
    expiresAt > Date.now() &&
    timingSafeEqual(
      Buffer.from(signature, "hex"),
      Buffer.from(editSignature(id, hash, expiresAt), "hex"),
    )
  );
}
