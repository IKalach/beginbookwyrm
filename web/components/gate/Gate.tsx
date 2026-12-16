"use client";

// The owner gate: the same frame as Offshoot's gate (a variant of the portfolio's admin sign-in).
// Same layout, tokens, type, pixel wave and components; the words are Bookwyrm's and the wave
// takes Bookwyrm's red.
import { useSearchParams } from "next/navigation";
import { type FormEvent, useEffect, useState } from "react";
import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import { AuthStep } from "./AuthStep";
import { PixelWave } from "./PixelWave";
import { GitHubIcon, ProviderButton } from "./ProviderButton";
import "./Gate.css";

type Config = { on: boolean; ready: boolean; password: boolean; github: boolean; missing: string[] };

const Fact = ({ label, value }: { label: string; value: string }) => (
  <div className="gt-fact">
    <span className="gt-fact-k">{label}</span>
    <span className="gt-fact-v">{value}</span>
  </div>
);

export function Gate() {
  const denied = useSearchParams().has("denied");
  const [config, setConfig] = useState<Config | null>(null);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [opened, setOpened] = useState(false);

  useEffect(() => {
    fetch("/owner/config")
      .then((r) => r.json())
      .then(setConfig)
      .catch(() => setError("The gate couldn't load. Refresh the page."));
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await fetch("/owner/password", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password }) });
      if (!r.ok) throw new Error((await r.json().catch(() => null))?.error ?? "That didn't work.");
      setOpened(true);
      // A full page load on purpose, so pages answered with the gate while signed out are asked for again.
      window.location.assign("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "That didn't work.");
      setBusy(false);
    }
  }

  const turnedAway = denied || !!error;
  const ways = [config?.github && "your GitHub account", config?.password && "the owner's password"].filter(Boolean).join(" or ");

  return (
    <div className="gate">
      <div className="gt-stage">
        <PixelWave className="gt-wave" />
        <div className="gt-wrap">
          <header className="gt-top">
            <span className="gt-logo" data-wave-quiet>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/icon.svg" alt="" width={32} height={32} />
              <span className="gt-word">Bookwyrm</span>
            </span>
          </header>
        </div>
        <main className="gt-main" id="main">
          <div className="gt-wrap">
            <div className="gt-gate">
              <section className="gt-intro" data-wave-quiet>
                <h1 className="gt-display">Owner only.</h1>
                <p className="gt-lead">Sign in to open Bookwyrm. Every review calls a paid AI model, so only the owner&apos;s account gets through.</p>
              </section>
              <section className="gt-panel" data-wave-quiet aria-labelledby="auth-title">
                <p className="gt-small">Authorization</p>
                <h2 id="auth-title" className="gt-title">
                  Sign in to continue
                </h2>
                <div className="gt-ways">
                  {config?.ready && config.github && <ProviderButton label="Continue with GitHub" href="/owner/github" icon={GitHubIcon} />}
                  {config?.ready && config.password && (
                    <form onSubmit={submit} className="gt-form">
                      <div className="fd">
                        <label className="fd-label" htmlFor="gate-password">
                          Password
                        </label>
                        <span className="fd-box">
                          <input
                            className="fd-value"
                            id="gate-password"
                            type="password"
                            autoComplete="current-password"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            aria-describedby="gate-password-hint"
                            required
                          />
                        </span>
                        <span className="fd-hint" id="gate-password-hint">
                          The owner&apos;s password. It is checked on the server and never kept in the browser.
                        </span>
                      </div>
                      <ProviderButton submit label={busy ? "Checking" : "Continue with the password"} tone={config.github ? "ghost" : "solid"} disabled={busy || !password} />
                    </form>
                  )}
                </div>
                <ol className="gt-steps">
                  <AuthStep num="01" label="Sign in" detail={ways ? `With ${ways}` : "With your GitHub account or the owner's password"} state={opened || turnedAway ? "done" : "active"} />
                  <AuthStep
                    num="02"
                    label="Owner check"
                    detail={turnedAway ? "That sign-in isn't the owner's" : "The sign-in is matched against the owner's"}
                    state={opened ? "done" : turnedAway ? "active" : "pending"}
                  />
                  <AuthStep num="03" label="Bookwyrm opens" detail="Then the usual teacher or student sign-in" state={opened ? "active" : "pending"} />
                </ol>
                {config && !config.ready ? (
                  <p role="alert" className="gt-note" data-tone="alert">
                    Sign-in isn&apos;t set up yet. Still needed: {config.missing.join(", ")}.
                  </p>
                ) : turnedAway ? (
                  <p role="alert" className="gt-note" data-tone="alert">
                    {error ?? "That account was turned away. Only the owner's account gets through."}
                  </p>
                ) : (
                  <p className="gt-note">No page and no AI call works without this sign-in. One that isn&apos;t the owner&apos;s is turned away.</p>
                )}
              </section>
              <section className="gt-can" data-wave-quiet aria-label="What is behind the gate">
                <Fact label="Read" value="An assigned text, with the teacher's checkpoints" />
                <Fact label="Discuss" value="A short timed conversation that asks, never answers" />
                <Fact label="Evidence" value="A suggested level per outcome, quoting the student" />
                <Fact label="Approve" value="The teacher reviews, changes and releases every grade" />
              </section>
            </div>
          </div>
        </main>
        <div className="gt-wrap">
          <footer className="gt-foot">
            <span data-wave-quiet>© 2026 Bookwyrm</span>
          </footer>
        </div>
        <span className="gt-stamp" data-wave-quiet aria-hidden="true">
          [OWNER]
        </span>
      </div>
    </div>
  );
}
