"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Atualiza a página enquanto houver sincronização em andamento. */
export function AutoRefresh({ active }: { active: boolean }) {
  const router = useRouter();
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => router.refresh(), 4000);
    return () => clearInterval(timer);
  }, [active, router]);
  return null;
}
