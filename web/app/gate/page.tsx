import type { Metadata } from "next";
import { Suspense } from "react";
import { Gate } from "@/components/gate/Gate";

export const metadata: Metadata = { title: "Bookwyrm: owner sign-in", robots: { index: false, follow: false } };

export default function GatePage() {
  return (
    <Suspense fallback={null}>
      <Gate />
    </Suspense>
  );
}
