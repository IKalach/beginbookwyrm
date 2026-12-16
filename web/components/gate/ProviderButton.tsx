import type { ReactNode } from "react";
import "./ProviderButton.css";

type Props = { label: string; tone?: "solid" | "ghost"; icon?: ReactNode } & ({ href: string } | { submit: true; disabled?: boolean });

export const GitHubIcon = (
  <svg className="pvb-icon" viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="currentColor"
      d="M12 .5a11.5 11.5 0 0 0-3.64 22.41c.58.1.79-.25.79-.56v-2c-3.2.7-3.88-1.36-3.88-1.36-.52-1.33-1.28-1.69-1.28-1.69-1.05-.71.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.7 1.26 3.36.96.1-.75.4-1.26.73-1.55-2.55-.29-5.24-1.28-5.24-5.68 0-1.26.45-2.28 1.19-3.09-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.78 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.83 1.19 3.09 0 4.41-2.69 5.38-5.25 5.67.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 12 .5Z"
    />
  </svg>
);

/** Doop component "ProviderButton", as on the portfolio's admin sign-in: a full-width sign-in button. */
export function ProviderButton(props: Props) {
  const tone = props.tone === "ghost" ? "ghost" : undefined;
  const inner = (
    <>
      {props.icon}
      <span>{props.label}</span>
    </>
  );
  if ("href" in props) {
    return (
      <a className="pvb" href={props.href} data-tone={tone}>
        {inner}
      </a>
    );
  }
  return (
    <button className="pvb" type="submit" data-tone={tone} disabled={props.disabled}>
      {inner}
    </button>
  );
}
