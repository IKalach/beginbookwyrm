"use client";
import { Shell } from "@/components/shell";
export default function L({ children }: { children: React.ReactNode }) {
  return <Shell role="teacher">{children}</Shell>;
}
