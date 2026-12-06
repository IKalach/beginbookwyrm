"use client";
/* Keeps a review's timer honest about whether the student is here. While the review or its reading is open, the page
   checks in every 20 seconds; when the page closes (tab or browser closed, another website) it asks the server to pause
   the clock. The server also pauses on its own if check-ins stop, and gives the time back when the student returns. */
import { useEffect, useRef } from "react";
import { api, token } from "./api";

export function useReviewPresence(sid: string | null | undefined, active: boolean, onSync: (remainingSeconds: number | null) => void) {
  const sync = useRef(onSync);
  sync.current = onSync;
  useEffect(() => {
    if (!sid || !active) return;
    const beat = () => api<{ remaining_seconds: number | null }>(`/reviews/session/${sid}/heartbeat`, { method: "POST" })
      .then((r) => sync.current(r.remaining_seconds)).catch(() => {});
    const t = setInterval(beat, 20000);
    const leave = () => {
      // keepalive lets the request finish after the page is gone
      fetch(`/api/reviews/session/${sid}/pause`, { method: "POST", keepalive: true, headers: { Authorization: `Bearer ${token.get()}` } }).catch(() => {});
    };
    const back = (e: PageTransitionEvent) => { if (e.persisted) beat(); };
    const seen = () => { if (!document.hidden) beat(); };
    window.addEventListener("pagehide", leave);
    window.addEventListener("pageshow", back);
    document.addEventListener("visibilitychange", seen);
    return () => {
      clearInterval(t);
      window.removeEventListener("pagehide", leave);
      window.removeEventListener("pageshow", back);
      document.removeEventListener("visibilitychange", seen);
    };
  }, [sid, active]);
}
