"use client";
import { AnimatePresence, motion } from "framer-motion";
import { RoleIcon } from "@/components/role-icons";
import {
  Bell, BookOpen, ChevronRight, Menu, X, FileText, GraduationCap, LayoutDashboard, LifeBuoy, LogOut, Search, Table2, Shield, ShieldAlert, Sparkles, Users,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { api, initials, token } from "@/lib/api";
import { Wyrm } from "./ui";

export type User = { id: string; name: string; email: string; role: "teacher" | "student" | "admin" | "rater"; extended_time: number; read_aloud: boolean; tutorial_done?: boolean };
type AuthCtx = { user: User | null; ready: boolean; setUser: (u: User | null) => void; logout: () => void; crumbs: Crumb[]; setCrumbs: (c: Crumb[]) => void };
type Crumb = { label: string; href?: string };
const Ctx = createContext<AuthCtx>(null as any);
export const useAuth = () => useContext(Ctx);

export function AuthProvider({ children }: any) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const [crumbs, setCrumbs] = useState<Crumb[]>([]);
  useEffect(() => {
    if (!token.get()) return setReady(true);
    // only a real 401 signs the user out; an aborted request (page navigation, flaky network) must not drop the token
    api<User>("/auth/me").then(setUser).catch((e) => { if (e?.status === 401) token.clear(); }).finally(() => setReady(true));
  }, []);
  const logout = async () => {
    try { await api("/auth/logout", { method: "POST" }); } catch {}
    token.clear();
    setUser(null);
    window.location.href = "/";
  };
  return <Ctx.Provider value={{ user, ready, setUser, logout, crumbs, setCrumbs }}>{children}</Ctx.Provider>;
}

export function useCrumbs(c: Crumb[], deps: any[] = []) {
  const { setCrumbs } = useAuth();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => setCrumbs(c), deps);
}

export function Atmosphere() {
  return null;
}

/* ------------------------------------------------------------------ shell */
const NAV = {
  teacher: [
    { href: "/teacher", label: "Overview", icon: LayoutDashboard },
    { href: "/teacher/classes", label: "Classes", icon: Users },
    { href: "/teacher/gradebook", label: "Gradebook", icon: Table2 },
    { href: "/teacher/alerts", label: "Safety alerts", icon: ShieldAlert, badge: "alerts" },
    { href: "/teacher/audit", label: "Audit trail", icon: FileText },
  ],
  student: [
    { href: "/student", label: "My reading", icon: BookOpen },
    { href: "/student/feedback", label: "Feedback", icon: Sparkles },
  ],
};

export function Shell({ role, children }: { role: "teacher" | "student"; children: React.ReactNode }) {
  const { user, ready, logout, crumbs, setUser } = useAuth();
  const replayTutorial = async () => { const u = await api<User>("/auth/me/tutorial", { body: { done: false } }); setUser(u); };
  const router = useRouter();
  const path = usePathname();
  const [palette, setPalette] = useState(false);
  const [alerts, setAlerts] = useState(0);
  const [navOpen, setNavOpen] = useState(false);  // the sidebar is a drawer on tablets and phones
  useEffect(() => setNavOpen(false), [path]);
  useEffect(() => {
    if (!navOpen) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && setNavOpen(false);
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [navOpen]);

  useEffect(() => {
    if (!ready) return;
    if (!user) router.replace("/");
    else if (user.role !== role) router.replace(user.role === "teacher" ? "/teacher" : "/student");
  }, [ready, user, role, router]);

  useEffect(() => {
    if (user?.role !== "teacher") return;
    const load = () => api<any[]>("/alerts").then((a) => setAlerts(a.length)).catch(() => {});
    load();
    const t = setInterval(load, 20000);
    return () => clearInterval(t);
  }, [user, path]);

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setPalette((p) => !p); }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);

  if (!ready || !user || user.role !== role) return <Atmosphere />;
  const nav = NAV[role];
  const active = (href: string) => (href === `/${role}` ? path === href : path.startsWith(href));

  return (
    <>
      <Atmosphere />
      <div className="shell">
        {navOpen && <div className="side-backdrop" onClick={() => setNavOpen(false)} aria-hidden />}
        <aside className={`side ${navOpen ? "open" : ""}`} id="side-nav">
          <div className="side-inner">
            <button className="icon-btn side-close" onClick={() => setNavOpen(false)} aria-label="Close menu"><X /></button>
            <Link href={`/${role}`} className="brand">
              <Wyrm size={36} />
              <div>
                <div className="brand-name">Bookwyrm</div>
                <div className="brand-sub">{role === "teacher" ? "Teacher studio" : "Reading room"}</div>
              </div>
            </Link>
            <nav className="nav" aria-label="Main">
              {nav.map((n) => (
                <Link key={n.href} href={n.href} className={active(n.href) ? "on" : ""} aria-current={active(n.href) ? "page" : undefined}>
                  {active(n.href) && <span className="nav-pill" />}
                  <n.icon />
                  <span>{n.label}</span>
                  {"badge" in n && alerts > 0 && <span className="nav-count">{alerts}</span>}
                </Link>
              ))}
              <div className="nav-label">Help</div>
              <Link href="/privacy" className={path === "/privacy" ? "on" : ""}><Shield /><span>Privacy and data</span></Link>
              {role === "teacher" && <button type="button" className="nav-btn" onClick={replayTutorial}><LifeBuoy /><span>Replay the tutorial</span></button>}
            </nav>
            <div className="side-foot">
              <div className="me-chip">
                <div className="avatar">{initials(user.name)}</div>
                <div style={{ minWidth: 0 }}>
                  <div className="me-name">{user.name}</div>
                  <div className="me-role role-line"><RoleIcon role={user.role} size={12} />{user.role}</div>
                </div>
                <button className="icon-btn" style={{ marginLeft: "auto", width: 34, height: 34 }} onClick={logout} aria-label="Sign out" title="Sign out"><LogOut /></button>
              </div>
            </div>
          </div>
        </aside>
        <main className="main" id="main">
          <header className="top">
            <button className="icon-btn menu-btn" onClick={() => setNavOpen(true)} aria-label="Open menu" aria-expanded={navOpen} aria-controls="side-nav"><Menu /></button>
            <div className="crumbs" aria-label="Breadcrumb">
              {crumbs.map((c, i) => (
                <React.Fragment key={i}>
                  {i > 0 && <ChevronRight size={14} />}
                  {c.href && i < crumbs.length - 1 ? <Link href={c.href}>{c.label}</Link> : <b>{c.label}</b>}
                </React.Fragment>
              ))}
            </div>
            <button className="search-btn" onClick={() => setPalette(true)} aria-label="Search and jump">
              <Search size={16} /> <span className="lbl">Jump to a class, assignment or page</span> <kbd>Ctrl K</kbd>
            </button>
            {role === "teacher" && (
              <Link href="/teacher/alerts" className="icon-btn" aria-label={`Safety alerts: ${alerts}`}>
                <Bell />
                {alerts > 0 && <span className="count tnum" aria-hidden>{alerts > 9 ? "9+" : alerts}</span>}
              </Link>
            )}
          </header>
          {/* fade only, never slide: a moving page head drew over the text around it while it settled */}
          <div key={path} className="page-fade">{children}</div>
        </main>
      </div>
      <Palette open={palette} onClose={() => setPalette(false)} role={role} />
    </>
  );
}

/* --------------------------------------------------------- command palette */
function Palette({ open, onClose, role }: { open: boolean; onClose: () => void; role: "teacher" | "student" }) {
  const router = useRouter();
  const { logout } = useAuth();
  const [q, setQ] = useState("");
  const [i, setI] = useState(0);
  const [extra, setExtra] = useState<{ label: string; href: string; group: string; icon: any }[]>([]);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setQ(""); setI(0);
    setTimeout(() => input.current?.focus(), 30);
    if (role === "teacher") {
      api<any[]>("/classes").then(async (ks) => {
        const items: any[] = ks.map((k) => ({ label: k.name, href: `/teacher/classes/${k.id}`, group: "Class", icon: Users }));
        const lists = await Promise.all(ks.map((k) => api<any[]>(`/classes/${k.id}/assignments`).catch(() => [])));
        lists.flat().forEach((a) => items.push({ label: a.title, href: `/teacher/assignments/${a.id}`, group: "Assignment", icon: BookOpen }));
        setExtra(items);
      }).catch(() => {});
    } else {
      api<any>("/student/overview").then((o) => setExtra(o.classes.flatMap((k: any) => k.assignments.map((a: any) => ({ label: `Read ${a.title}`, href: `/student/read/${a.id}`, group: k.name, icon: BookOpen }))))).catch(() => {});
    }
  }, [open, role]);

  const items = useMemo(() => {
    const base = [
      ...NAV[role].map((n) => ({ label: n.label, href: n.href, group: "Go to", icon: n.icon })),
      { label: "Privacy and data", href: "/privacy", group: "Go to", icon: Shield },
      ...(role === "teacher" ? [{ label: "Create a class", href: "/teacher/classes?new=1", group: "Action", icon: GraduationCap }] : [{ label: "Join a class", href: "/student?join=1", group: "Action", icon: GraduationCap }]),
      ...extra,
      { label: "Sign out", href: "#logout", group: "Account", icon: LogOut },
    ];
    const s = q.trim().toLowerCase();
    return s ? base.filter((x) => x.label.toLowerCase().includes(s) || x.group.toLowerCase().includes(s)) : base;
  }, [q, extra, role]);

  const go = (it: (typeof items)[number]) => {
    onClose();
    if (it.href === "#logout") logout();
    else router.push(it.href);
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div className="overlay" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
          <motion.div className="palette" role="dialog" aria-label="Command palette" initial={{ opacity: 0, y: -12, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.98 }} transition={{ type: "spring", stiffness: 420, damping: 34 }}>
            <input ref={input} value={q} placeholder="Search classes, assignments and pages" aria-label="Search"
              onChange={(e) => { setQ(e.target.value); setI(0); }}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") { e.preventDefault(); setI((x) => Math.min(items.length - 1, x + 1)); }
                if (e.key === "ArrowUp") { e.preventDefault(); setI((x) => Math.max(0, x - 1)); }
                if (e.key === "Enter" && items[i]) go(items[i]);
                if (e.key === "Escape") onClose();
              }} />
            <ul role="listbox">
              {items.map((it, n) => (
                <li key={it.href + it.label} role="option" aria-selected={n === i} className={n === i ? "on" : ""} onMouseEnter={() => setI(n)} onClick={() => go(it)}>
                  {n === i && <span className="nav-pill" style={{ animation: "none" }} />}
                  <it.icon />
                  <span>{it.label}</span>
                  <span className="grp">{it.group}</span>
                </li>
              ))}
              {!items.length && <li style={{ cursor: "default" }}>No matches. Try a class or assignment name.</li>}
            </ul>
            <div className="pal-foot"><span><kbd>↑</kbd> <kbd>↓</kbd> move</span><span><kbd>Enter</kbd> open</span><span><kbd>Esc</kbd> close</span></div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
