"use client";
/* Opened by the class QR code (US-03): keeps the code, then sends the student to sign in or straight to Join a class. */
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect } from "react";
import { useAuth } from "@/components/shell";
import { Wyrm } from "@/components/ui";

function JoinRedirect() {
  const params = useSearchParams();
  const router = useRouter();
  const { user, ready } = useAuth();
  useEffect(() => {
    const code = (params.get("code") || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
    if (code) sessionStorage.setItem("bw_join_code", code);
    if (!ready) return;
    router.replace(user?.role === "student" ? "/student" : "/?join=1");
  }, [params, ready, user, router]);
  return <div style={{ display: "grid", placeItems: "center", minHeight: "60vh", gap: 16 }}><Wyrm size={48} /><p className="muted">Opening your class&hellip;</p></div>;
}

export default function JoinPage() {
  return <Suspense><JoinRedirect /></Suspense>;
}
