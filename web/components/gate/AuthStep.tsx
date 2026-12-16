import "./AuthStep.css";

type Props = { num: string; label: string; detail: string; state?: "pending" | "active" | "done" };

/** One step of the sign-in sequence, as a list item. Ported from Offshoot's gate (the portfolio's admin sign-in). */
export function AuthStep({ num, label, detail, state = "pending" }: Props) {
  return (
    <li className="aus" data-state={state} aria-current={state === "active" ? "step" : undefined}>
      <span className="aus-dot" aria-hidden="true" />
      <span className="aus-num">{num}</span>
      <span className="aus-body">
        <span className="aus-label">
          {label}
          {state === "done" && <span className="vh"> (done)</span>}
        </span>
        <span className="aus-detail">{detail}</span>
      </span>
    </li>
  );
}
