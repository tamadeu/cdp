"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

export function NavLink({ href, children }: { href: string; children: React.ReactNode }) {
  const path = usePathname();
  const active = href === "/" ? path === "/" || path.startsWith("/customers") : path.startsWith(href);
  return (
    <Link href={href} aria-current={active ? "page" : undefined}
      className={cn("rounded-md px-3 py-2 text-sm whitespace-nowrap text-muted-foreground hover:text-foreground",
        active && "bg-accent font-medium text-foreground")}>
      {children}
    </Link>
  );
}
