"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Home, LogOut, UserRound } from "lucide-react";
import {
  Alert,
  AlertContent,
  AlertIcon,
  AlertTitle,
} from "@/components/ui/alert";
import { siteConfig } from "@/config/site";
import { routes } from "@/lib/routes";
import styles from "./writer.module.css";
import { IconButton, IconLink } from "./icon-button";

export function WriterHeader({
  children,
  onLogout,
}: {
  children?: ReactNode;
  onLogout?: () => Promise<void>;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function logout() {
    if (onLogout) return onLogout();
    setBusy(true);
    try {
      const response = await fetch("/api/write/session", { method: "DELETE" });
      if (!response.ok) throw new Error();
      router.replace("/login");
      router.refresh();
    } catch {
      setError("로그아웃하지 못했습니다. 다시 시도해 주세요.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <header className={styles.topbar}>
        <Link href="/manage" className={styles.brand}>
          {siteConfig.shortName}
          <span>STUDIO</span>
        </Link>
        {children && <div className={styles.toolbarSlot}>{children}</div>}
        <nav className={styles.account} aria-label="관리자 메뉴">
          <span className={styles.identity}>
            <UserRound size={16} aria-hidden="true" />
            {siteConfig.author.name}
          </span>
          <IconLink
            href={routes.home}
            label="블로그 홈"
            className={styles.homeLink}
          >
            <Home size={17} aria-hidden="true" />
          </IconLink>
          <IconButton label="로그아웃" disabled={busy} onClick={logout}>
            <LogOut size={17} />
          </IconButton>
        </nav>
      </header>
      {error && (
        <div className="mx-auto w-[min(calc(100%-3rem),var(--container-width))] pt-4">
          <Alert variant="destructive">
            <AlertIcon />
            <AlertContent>
              <AlertTitle>{error}</AlertTitle>
            </AlertContent>
          </Alert>
        </div>
      )}
    </>
  );
}
