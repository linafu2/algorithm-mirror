import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { auditMetrics, auditResponse, smallAuditMetrics } from "@/test/fixtures";

import { FeedAudit } from "./FeedAudit";

describe("FeedAudit", () => {
  it("shows the deterministic narrowing level with its comparison", () => {
    render(<FeedAudit audit={auditResponse()} />);
    const narrowing = screen.getByRole("region", { name: "Feed narrowing" });

    expect(within(narrowing).getByText("high")).toBeInTheDocument();
    expect(narrowing).toHaveTextContent("Much less varied than a random feed.");
    expect(narrowing).toHaveTextContent(
      "99.8% of random feeds with the same 6 posts covered a wider mix of topics than yours."
    );
    expect(narrowing).toHaveTextContent("as varied as 6.39 evenly mixed topics; a typical random feed, 11.12.");
  });

  it("keeps what was shown separate from what was liked", () => {
    render(<FeedAudit audit={auditResponse()} />);
    const shown = screen.getByRole("region", { name: "What the algorithm showed you" });
    const liked = screen.getByRole("region", { name: "What you liked" });

    expect(shown).toHaveTextContent("6 posts you responded to.");
    expect(shown).toHaveTextContent("As varied as 6.39 evenly mixed topics (the catalog has 19).");
    expect(within(shown).getByText("lifestyle").closest("li")).toHaveTextContent("25%");
    // 7 topics, 5 listed.
    expect(shown).toHaveTextContent("and 2 more topics");

    expect(liked).toHaveTextContent("4 posts you liked.");
    expect(liked).toHaveTextContent("As varied as 4.9 evenly mixed topics");
    expect(within(liked).getByText("fashion").closest("li")).toHaveTextContent("25%");
    expect(within(liked).queryByText("fitness")).not.toBeInTheDocument();
  });

  it("explains why numbers are withheld for small samples", () => {
    render(<FeedAudit audit={auditResponse({ metrics: smallAuditMetrics() })} />);

    const narrowing = screen.getByRole("region", { name: "Feed narrowing" });
    expect(narrowing).toHaveTextContent("Not measured yet");
    expect(narrowing).toHaveTextContent("Needs at least 5 posts; 1 so far.");

    const shown = screen.getByRole("region", { name: "What the algorithm showed you" });
    expect(shown).toHaveTextContent("Variety is shown after 5 posts; 1 so far.");
    expect(shown).not.toHaveTextContent("evenly mixed");

    const liked = screen.getByRole("region", { name: "What you liked" });
    expect(liked).toHaveTextContent("0 posts you liked.");
    expect(liked).toHaveTextContent("Nothing yet.");
  });

  it("shows Claude's interpretation separately from the metrics", () => {
    const audit = auditResponse();
    render(<FeedAudit audit={audit} />);
    const interpretation = screen.getByRole("region", { name: "Claude interpretation" });

    expect(interpretation).toHaveTextContent(audit.ai_analysis!.summary);
    expect(interpretation).toHaveTextContent(audit.ai_analysis!.user_reflection);
    expect(interpretation).toHaveTextContent(audit.ai_analysis!.suggested_action);
    // The level comes from the metrics, not from Claude.
    expect(interpretation).not.toHaveTextContent(/narrowing/i);
  });

  it.each([
    ["not_configured", "Claude interpretation is off because no ANTHROPIC_API_KEY is configured."],
    ["failed", "Claude could not interpret this audit right now. The metrics are unaffected."],
  ] as const)("still shows every metric when Claude is %s", (status, message) => {
    render(
      <FeedAudit
        audit={auditResponse({ ai_status: status, ai_analysis: null, ai_message: message })}
      />
    );

    expect(screen.queryByRole("region", { name: "Claude interpretation" })).not.toBeInTheDocument();
    const notice = screen.getByRole("status");
    expect(notice).toHaveTextContent(message);
    expect(notice).toHaveTextContent("computed without Claude");

    expect(screen.getByRole("region", { name: "Feed narrowing" })).toHaveTextContent("high");
    expect(screen.getByRole("region", { name: "What you liked" })).toHaveTextContent("fashion");
  });

  it("puts method and limitations behind a disclosure", async () => {
    const metrics = auditMetrics();
    render(<FeedAudit audit={auditResponse()} />);

    const limitation = screen.getByText(metrics.limitations[0]);
    expect(limitation).not.toBeVisible();

    await userEvent.click(screen.getByText("How these numbers are computed"));
    expect(limitation).toBeVisible();
    expect(screen.getByText(/2,000 random/)).toBeVisible();
  });
});
