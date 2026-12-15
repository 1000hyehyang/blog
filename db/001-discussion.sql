BEGIN;

-- The public catalog owns post IDs. Unpublishing a post keeps both tables intact.
CREATE TABLE IF NOT EXISTS post_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id text NOT NULL CHECK (length(post_id) BETWEEN 1 AND 200),
  parent_id uuid,
  nickname text,
  password_hash text,
  avatar jsonb,
  body text,
  author_ip text,
  is_secret boolean NOT NULL DEFAULT false,
  is_admin boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz,
  deleted_at timestamptz,

  -- A reply can only reference a root in the same post, even on direct SQL writes.
  is_root boolean GENERATED ALWAYS AS (parent_id IS NULL) STORED,
  parent_is_root boolean GENERATED ALWAYS AS (true) STORED,
  UNIQUE (post_id, id, is_root),
  FOREIGN KEY (post_id, parent_id, parent_is_root)
    REFERENCES post_comments (post_id, id, is_root) ON DELETE RESTRICT,
  CHECK (
    (deleted_at IS NULL
      AND nickname IS NOT NULL AND length(trim(nickname)) BETWEEN 1 AND 24
      AND password_hash IS NOT NULL AND password_hash <> ''
      AND avatar IS NOT NULL AND jsonb_typeof(avatar) = 'object'
      AND body IS NOT NULL AND length(trim(body)) BETWEEN 1 AND 2000)
    OR
    (deleted_at IS NOT NULL AND parent_id IS NULL
      AND nickname IS NULL AND password_hash IS NULL AND avatar IS NULL
      AND body IS NULL AND NOT is_secret AND NOT is_admin)
  )
);

CREATE INDEX IF NOT EXISTS post_comments_thread_idx
  ON post_comments (post_id, parent_id, created_at, id);

ALTER TABLE post_comments
  ADD COLUMN IF NOT EXISTS author_ip text;

CREATE INDEX IF NOT EXISTS post_comments_author_ip_idx
  ON post_comments (created_at)
  WHERE author_ip IS NOT NULL;

CREATE TABLE IF NOT EXISTS post_likes (
  post_id text NOT NULL CHECK (length(post_id) BETWEEN 1 AND 200),
  visitor_hash bytea NOT NULL CHECK (octet_length(visitor_hash) = 32),
  PRIMARY KEY (post_id, visitor_hash)
);

COMMIT;
