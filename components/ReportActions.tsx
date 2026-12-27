"use client";

import Link from "next/link";
import { Lbl } from "./Btn";

/** Download the month as CSV, or print it (the browser's print dialog saves a PDF). */
export function ReportActions({ csv, file, vault }: { csv: string; file: string; vault: string }) {
  return (
    <div className="no-print flex flex-wrap gap-3">
      <button
        type="button"
        className="btn btn-quark"
        onClick={() => {
          const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
          const a = document.createElement("a");
          a.href = url;
          a.download = file;
          a.click();
          window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        }}
      >
        <Lbl>Download CSV</Lbl>
      </button>
      <button type="button" className="btn btn-ghost" onClick={() => window.print()}>
        <Lbl>Print or save as PDF</Lbl>
      </button>
      <Link href={`/v/${vault}`} className="btn btn-ghost">
        <Lbl>Vault page</Lbl>
      </Link>
    </div>
  );
}
