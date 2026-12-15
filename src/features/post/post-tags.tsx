import Link from "next/link";

import { routes } from "@/lib/routes";

type PostTagsProps = {
  tags: string[];
  loading?: boolean;
};

const tagClass =
  "inline-flex max-w-full rounded-full bg-muted px-3 py-1.5 text-xs wrap-anywhere";

export function PostTags({ tags, loading = false }: PostTagsProps) {
  if (!tags.length) return null;

  return (
    <div
      role="group"
      className="min-w-0 text-sm text-muted-foreground"
      aria-label="포스트 태그"
    >
      {loading ? (
        <div className="h-4 w-8 rounded bg-muted" />
      ) : (
        <p className="section-label">Tag</p>
      )}
      <ul className="mt-3 flex flex-wrap gap-2">
        {tags.map((tag) => (
          <li key={tag} className="min-w-0">
            {loading ? (
              <span className={`${tagClass} text-transparent`}>#{tag}</span>
            ) : (
              <Link
                href={{ pathname: routes.search, query: { q: tag } }}
                className={`${tagClass} transition-colors hover:bg-foreground hover:text-background`}
              >
                #{tag}
              </Link>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
