import "server-only";
import {
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
} from "@/domain/comment-limits";
import type {
  CommentAccess,
  Discussion,
  DiscussionAction,
} from "@/domain/discussion";
import {
  checkPassword,
  hashPassword,
  issueEditToken,
  verifyEditToken,
} from "@/lib/comment-password";
import { database } from "./db";

export class DiscussionError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

const pageSize = 20;

export async function getDiscussion(
  postId: string,
  visitor: Buffer,
  admin: boolean,
  page: number,
) {
  // Select only public fields. A locked body never leaves PostgreSQL.
  const result = await database().query<Discussion>(
    `
    WITH totals AS (
      SELECT count(*) FILTER (WHERE deleted_at IS NULL)::int AS count,
        ceil(count(*) FILTER (WHERE parent_id IS NULL)::numeric / $4::bigint)::int AS pages
      FROM post_comments WHERE post_id=$1
    ), pagination AS (
      SELECT count,pages,least($5::int,greatest(1,pages)) AS page FROM totals
    ), roots AS (
      SELECT id,created_at FROM post_comments
      WHERE post_id=$1 AND parent_id IS NULL
      ORDER BY created_at DESC,id DESC LIMIT $4 OFFSET (SELECT (page-1)*$4 FROM pagination)
    ), thread AS (
      SELECT c.id,c.parent_id AS "parentId",c.nickname,c.avatar,c.is_admin AS admin,
        c.is_secret AS secret,c.deleted_at IS NOT NULL AS deleted,
        CASE WHEN NOT c.is_secret OR $3 THEN c.body END AS body,
        c.created_at AS "createdAt",c.updated_at IS NOT NULL AS edited
      FROM roots r JOIN post_comments c
        ON c.post_id=$1 AND (c.id=r.id OR c.parent_id=r.id)
      ORDER BY r.created_at DESC,r.id DESC,c.parent_id NULLS FIRST,c.created_at,c.id
    )
    SELECT $3::boolean AS admin,
      (SELECT count(*)::int FROM post_likes WHERE post_id=$1) AS likes,
      EXISTS(SELECT FROM post_likes WHERE post_id=$1 AND visitor_hash=$2) AS liked,
      count,pages,page,
      coalesce((SELECT json_agg(thread) FROM thread),'[]') AS comments
    FROM pagination`,
    [postId, visitor, admin, pageSize, page],
  );
  return result.rows[0];
}

export async function setLike(postId: string, visitor: Buffer, liked: boolean) {
  const result = await database().query(
    liked
      ? "INSERT INTO post_likes (post_id,visitor_hash) VALUES ($1,$2) ON CONFLICT DO NOTHING"
      : "DELETE FROM post_likes WHERE post_id=$1 AND visitor_hash=$2",
    [postId, visitor],
  );
  return result.rowCount === 1;
}

function missing() {
  return new DiscussionError("이미 삭제되었거나 찾을 수 없는 댓글이에요.", 404);
}

async function removeComment(
  postId: string,
  id: string,
  parentId: string | null,
) {
  const client = await database().connect();
  try {
    await client.query("BEGIN");
    // All insertions/deletions in a thread lock the root first.
    const root = await client.query(
      "SELECT id FROM post_comments WHERE post_id=$1 AND id=$2 FOR UPDATE",
      [postId, parentId ?? id],
    );
    if (!root.rowCount) throw missing();
    if (parentId) {
      const removed = await client.query(
        "DELETE FROM post_comments WHERE post_id=$1 AND id=$2 AND parent_id=$3",
        [postId, id, parentId],
      );
      if (!removed.rowCount) throw missing();
    } else {
      const removed = await client.query(
        `
        UPDATE post_comments SET deleted_at=now(),nickname=NULL,avatar=NULL,body=NULL,
          password_hash=NULL,author_ip=NULL,is_admin=false,is_secret=false,updated_at=NULL
        WHERE post_id=$1 AND id=$2 AND deleted_at IS NULL`,
        [postId, id],
      );
      if (!removed.rowCount) throw missing();
    }
    await client.query(
      `DELETE FROM post_comments WHERE post_id=$1 AND id=$2 AND deleted_at IS NOT NULL
      AND NOT EXISTS (SELECT FROM post_comments WHERE post_id=$1 AND parent_id=$2)`,
      [postId, parentId ?? id],
    );
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function changeComment(
  postId: string,
  action: Exclude<DiscussionAction, { action: "like" }>,
  admin: boolean,
  authorIp: string | null = null,
): Promise<CommentAccess | undefined> {
  const db = database();
  if (action.action === "create") {
    if (!admin && !action.password)
      throw new DiscussionError(
        `비밀번호는 ${PASSWORD_MIN_LENGTH}~${PASSWORD_MAX_LENGTH}자로 입력해 주세요.`,
        400,
      );
    let allowSecretParent = admin;
    if (action.parentId) {
      const {
        rows: [parent],
      } = await db.query<{
        is_secret: boolean;
        is_admin: boolean;
        password_hash: string;
      }>(
        `SELECT is_secret,is_admin,password_hash FROM post_comments
         WHERE post_id=$1 AND id=$2 AND parent_id IS NULL AND deleted_at IS NULL`,
        [postId, action.parentId],
      );
      if (!parent)
        throw new DiscussionError("답글을 달 원본 댓글을 찾을 수 없어요.", 404);
      if (parent.is_secret && !admin) {
        const hasParentAccess =
          !parent.is_admin &&
          ((action.parentToken &&
            verifyEditToken(
              action.parentId,
              parent.password_hash,
              action.parentToken,
            )) ||
            (action.password &&
              (await checkPassword(action.password, parent.password_hash))));
        if (!hasParentAccess)
          throw new DiscussionError(
            "비밀댓글에는 작성자와 관리자만 답글을 달 수 있어요.",
            403,
          );
        allowSecretParent = true;
      }
    }
    if (!admin) {
      const duplicate = await db.query(
        `SELECT 1 FROM post_comments
         WHERE post_id=$1 AND deleted_at IS NULL AND NOT is_admin
           AND body=$2 AND created_at > now() - interval '5 minutes'
         LIMIT 1`,
        [postId, action.body],
      );
      if (duplicate.rowCount)
        throw new DiscussionError(
          "방금 남긴 댓글과 같은 내용이에요. 잠시 후 다시 작성해 주세요.",
          409,
        );
    }
    const hash = action.password
      ? await hashPassword(action.password)
      : "admin-only";
    const result = await db.query(
      `
      INSERT INTO post_comments(post_id,parent_id,nickname,password_hash,avatar,body,author_ip,is_secret,is_admin)
      SELECT $1,$2,$3,$4,$5,$6,$7,$8,$9
      WHERE $2::uuid IS NULL OR EXISTS (
        SELECT FROM post_comments WHERE post_id=$1 AND id=$2 AND parent_id IS NULL
          AND deleted_at IS NULL AND ($10 OR NOT is_secret) FOR UPDATE
      )`,
      [
        postId,
        action.parentId,
        action.nickname,
        hash,
        action.avatar,
        action.body,
        admin ? null : authorIp,
        action.secret,
        admin,
        allowSecretParent,
      ],
    );
    if (!result.rowCount)
      throw new DiscussionError("답글을 달 원본 댓글을 찾을 수 없어요.", 404);
    await db.query(
      `UPDATE post_comments
       SET author_ip=NULL
       WHERE author_ip IS NOT NULL AND created_at < now() - interval '6 months'`,
    );
    return;
  }

  const params = [postId, action.id];
  const {
    rows: [comment],
  } = await db.query<{
    parent_id: string | null;
    password_hash: string;
    is_admin: boolean;
    is_secret: boolean;
    body: string;
  }>(
    "SELECT parent_id,password_hash,is_admin,is_secret,body FROM post_comments WHERE post_id=$1 AND id=$2 AND deleted_at IS NULL",
    params,
  );
  if (!comment) throw missing();

  if (action.action === "reveal") {
    if (comment.is_admin) {
      if (!comment.parent_id || !comment.is_secret)
        throw new DiscussionError("비밀번호가 일치하지 않습니다.", 403);
      const {
        rows: [parent],
      } = await db.query<{ password_hash: string; is_admin: boolean }>(
        `SELECT password_hash,is_admin FROM post_comments
         WHERE post_id=$1 AND id=$2 AND parent_id IS NULL AND deleted_at IS NULL`,
        [postId, comment.parent_id],
      );
      if (
        !parent ||
        parent.is_admin ||
        !(await checkPassword(action.password, parent.password_hash))
      )
        throw new DiscussionError("비밀번호가 일치하지 않습니다.", 403);
      return { body: comment.body, secret: comment.is_secret };
    }
    if (!(await checkPassword(action.password, comment.password_hash)))
      throw new DiscussionError("비밀번호가 일치하지 않습니다.", 403);
    let replies: Record<string, string> | undefined;
    if (!comment.parent_id) {
      const adminReplies = await db.query<{ id: string; body: string }>(
        `SELECT id,body FROM post_comments
         WHERE post_id=$1 AND parent_id=$2 AND is_admin=true AND is_secret=true AND deleted_at IS NULL`,
        params,
      );
      if (adminReplies.rowCount) {
        replies = Object.fromEntries(
          adminReplies.rows.map((row) => [row.id, row.body]),
        );
      }
    }
    return {
      body: comment.body,
      secret: comment.is_secret,
      editToken: issueEditToken(action.id, comment.password_hash),
      ...(replies && { replies }),
    };
  }

  if (action.action === "delete") {
    if (!admin) {
      if (comment.is_admin)
        throw new DiscussionError("관리자 로그인이 필요해요.", 403);
      if (
        !action.password ||
        !(await checkPassword(action.password, comment.password_hash))
      )
        throw new DiscussionError("비밀번호가 일치하지 않습니다.", 403);
    }
    await removeComment(postId, action.id, comment.parent_id);
    return;
  }

  if (comment.is_admin) {
    if (!admin) throw new DiscussionError("관리자 로그인이 필요해요.", 403);
  } else if (action.editToken) {
    if (!verifyEditToken(action.id, comment.password_hash, action.editToken))
      throw new DiscussionError(
        "수정할 수 있는 시간이 지났어요. 비밀번호를 다시 입력해 주세요.",
        403,
      );
  } else if (
    !action.password ||
    !(await checkPassword(action.password, comment.password_hash))
  ) {
    throw new DiscussionError("비밀번호가 일치하지 않습니다.", 403);
  }
  const result = await db.query(
    "UPDATE post_comments SET body=$3,is_secret=$4,updated_at=now() WHERE post_id=$1 AND id=$2 AND deleted_at IS NULL",
    [...params, action.body, action.secret],
  );
  if (!result.rowCount) throw missing();
}
