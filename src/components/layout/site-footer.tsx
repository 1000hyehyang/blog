import { Rss } from "lucide-react";
import Link from "next/link";

import { siteConfig } from "@/config/site";
import { routes } from "@/lib/routes";

const footerLinks = [
  { label: "포트폴리오", href: siteConfig.socialLinks.portfolio },
  { label: "GitHub", href: siteConfig.socialLinks.github },
] as const;

export function SiteFooter() {
  return (
    <footer className="container-shell mt-[var(--spacing-section)] border-t py-10 text-center text-xs text-subtle-foreground">
      <nav
        aria-label="푸터 링크"
        className="mb-4 flex flex-wrap items-center justify-center gap-x-4 gap-y-2"
      >
        {footerLinks.map((link) => (
          <a
            key={link.label}
            href={link.href}
            target="_blank"
            rel="noopener noreferrer"
            className="text-muted-foreground transition-colors hover:text-foreground"
          >
            {link.label}
          </a>
        ))}
        <a
          href={routes.feed}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-muted-foreground transition-colors hover:text-foreground"
        >
          <Rss size={13} aria-hidden="true" />
          RSS
        </a>
        <Link
          href={routes.privacy}
          className="text-muted-foreground transition-colors hover:text-foreground"
        >
          개인정보처리방침
        </Link>
        <span className="text-muted-foreground">
          {siteConfig.socialLinks.email}
        </span>
      </nav>
      <p>Copyright ⓒ {siteConfig.author.name}</p>
    </footer>
  );
}
