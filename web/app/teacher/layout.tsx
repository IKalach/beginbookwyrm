"use client";
import { Shell, useAuth } from "@/components/shell";
import { TeacherTutorial } from "@/components/onboarding";

function Tutorial() {
  const { user, setUser } = useAuth();
  // US-04: starts on its own the first time a teacher signs in, and again whenever Help relaunches it
  return <TeacherTutorial open={user?.role === "teacher" && user.tutorial_done === false} onClose={() => user && setUser({ ...user, tutorial_done: true })} />;
}

export default function L({ children }: { children: React.ReactNode }) {
  return <Shell role="teacher"><Tutorial />{children}</Shell>;
}
