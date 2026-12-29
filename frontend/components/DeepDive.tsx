"use client";

import { useState } from "react";

import type { FeedAuditState } from "@/hooks/useFeedAudit";
import type { RecommendationTrace as Trace } from "@/lib/types";

import { FeedAudit } from "./FeedAudit";
import { RecommendationTrace } from "./RecommendationTrace";

type View = "none" | "trace" | "audit";

type DeepDiveProps = {
  trace: Trace | null;
  audit: FeedAuditState;
};

/**
 * Progressive disclosure: the trace and audit panels open on demand.
 *
 * The parent remounts this component (via `key`) whenever a new post is
 * served, so the open panel never outlives the recommendation it describes.
 */
export function DeepDive({ trace, audit }: DeepDiveProps) {
  const [view, setView] = useState<View>("none");

  function buttonClass(target: Exclude<View, "none">) {
    const base = "w-full px-4 py-3 rounded-xl font-medium disabled:opacity-50";
    return view === "none" || view === target
      ? `${base} bg-white text-black`
      : `${base} bg-neutral-800 text-neutral-200 hover:bg-neutral-700`;
  }

  function openAudit() {
    // Switch first so loading, errors, and results all appear in the audit view.
    setView("audit");
    void audit.run();
  }

  return (
    <section className="bg-neutral-900 rounded-2xl p-6">
      <h2 className="text-xl font-semibold mb-3">Deep dive</h2>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-2xl">
        <button
          type="button"
          onClick={() => setView("trace")}
          disabled={!trace}
          aria-pressed={view === "trace"}
          className={buttonClass("trace")}
        >
          Trace this recommendation
        </button>

        <button
          type="button"
          onClick={openAudit}
          disabled={audit.loading}
          aria-pressed={view === "audit"}
          className={buttonClass("audit")}
        >
          {audit.loading ? "Auditing feed..." : "Audit my algorithm"}
        </button>
      </div>

      {view === "trace" && trace && <RecommendationTrace trace={trace} />}

      {view === "audit" && audit.error && (
        <p role="alert" className="mt-3 text-sm text-red-400">
          {audit.error}
        </p>
      )}
      {view === "audit" && audit.data && <FeedAudit audit={audit.data} />}
    </section>
  );
}
