// Small line icons for the three kinds of account, drawn to match lucide (24px grid, 2px stroke, round joins).
type P = { size?: number; className?: string; strokeWidth?: number };

const svg = (size: number, sw: number, className: string | undefined, children: React.ReactNode) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
    {children}
  </svg>
);

/** A student: head and shoulders under a graduation cap. */
export function StudentIcon({ size = 16, className, strokeWidth = 2 }: P) {
  return svg(size, strokeWidth, className, <>
    <path d="M12 2.5 20 6l-8 3.5L4 6z" />
    <path d="M20 6v4" />
    <path d="M8.5 8.2V10a3.5 3.5 0 0 0 7 0V8.2" />
    <path d="M5 21.5a7 7 0 0 1 14 0" />
  </>);
}

/** A teacher: a person standing in front of a blackboard. */
export function TeacherIcon({ size = 16, className, strokeWidth = 2 }: P) {
  return svg(size, strokeWidth, className, <>
    <path d="M7 3h14v11h-6" />
    <path d="M11 7h6" />
    <path d="M14 10h3" />
    <circle cx="7" cy="10" r="2.5" />
    <path d="M2.5 21.5v-1.5a4.5 4.5 0 0 1 9 0v1.5" />
  </>);
}

/** Anyone else (administrators, guardians): a plain person. */
export function OtherIcon({ size = 16, className, strokeWidth = 2 }: P) {
  return svg(size, strokeWidth, className, <>
    <circle cx="12" cy="8" r="4" />
    <path d="M5 21a7 7 0 0 1 14 0" />
  </>);
}

export function RoleIcon({ role, size = 16, className }: { role: string; size?: number; className?: string }) {
  if (role === "student") return <StudentIcon size={size} className={className} />;
  if (role === "teacher") return <TeacherIcon size={size} className={className} />;
  return <OtherIcon size={size} className={className} />;
}
