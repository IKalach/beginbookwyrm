"use client";
import { FileText } from "lucide-react";
import { fmtDate } from "@/lib/api";
import { useLoad } from "@/lib/hooks";
import { useCrumbs } from "@/components/shell";
import { Card, Empty, PageHead, Skeleton } from "@/components/ui";

const LABEL: Record<string, string> = { rating_override: "Changed a rating", grade_approved: "Approved a grade", attempt_reset: "Granted another attempt", outcome_new_version: "New outcome version",
  deletion_requested: "Account deletion requested", deletion_approved: "Approved an account deletion", deletion_declined: "Declined an account deletion", deletion_cancelled: "Deletion request cancelled" };
const show = (o: any) => (o && Object.keys(o).length ? Object.entries(o).map(([k, v]) => `${k.replace(/_/g, " ")}: ${v ?? "none"}`).join(", ") : "—");

export default function Audit() {
  useCrumbs([{ label: "Overview", href: "/teacher" }, { label: "Audit trail" }]);
  const { data } = useLoad<any[]>("/audit");
  return (
    <>
      <PageHead title="Audit trail" sub="Every grade you approve and every rating you change, with the value before and after. Records can't be edited." />
      <Card pad={false}>
        {!data ? <div className="pad"><Skeleton h={200} /></div> : !data.length ? <Empty icon={FileText} title="Nothing recorded yet">Approve a grade or change a rating and it will be listed here.</Empty> : (
          <div className="table-wrap">
            <table className="t">
              <thead><tr><th>When</th><th>Action</th><th>Record</th><th>Before</th><th>After</th></tr></thead>
              <tbody>{data.map((a, i) => <tr key={i}><td className="muted nowrap">{fmtDate(a.at, true)}</td><td>{LABEL[a.action] ?? a.action}</td><td className="faint nowrap" style={{ fontSize: 12 }}>{a.entity}</td><td className="muted" style={{ fontSize: 13 }}>{show(a.before)}</td><td style={{ fontSize: 13 }}>{show(a.after)}</td></tr>)}</tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
