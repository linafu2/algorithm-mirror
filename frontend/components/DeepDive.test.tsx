import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { FeedAuditState } from "@/hooks/useFeedAudit";
import { afterLikeResponse, auditResponse } from "@/test/fixtures";

import { DeepDive } from "./DeepDive";

function auditState(overrides: Partial<FeedAuditState> = {}): FeedAuditState {
  return { data: null, loading: false, error: null, run: vi.fn(), ...overrides };
}

describe("DeepDive", () => {
  it("disables tracing until a recommendation exists", () => {
    render(<DeepDive trace={null} audit={auditState()} />);
    expect(screen.getByRole("button", { name: "Trace this recommendation" })).toBeDisabled();
  });

  it("opens panels only on demand", async () => {
    render(<DeepDive trace={afterLikeResponse().trace} audit={auditState()} />);
    expect(screen.queryByText("Score breakdown")).not.toBeInTheDocument();

    const traceButton = screen.getByRole("button", { name: "Trace this recommendation" });
    await userEvent.click(traceButton);

    expect(screen.getByText("Score breakdown")).toBeInTheDocument();
    expect(traceButton).toHaveAttribute("aria-pressed", "true");
  });

  it("runs the audit and switches to its view", async () => {
    const audit = auditState();
    render(<DeepDive trace={afterLikeResponse().trace} audit={audit} />);

    await userEvent.click(screen.getByRole("button", { name: "Trace this recommendation" }));
    await userEvent.click(screen.getByRole("button", { name: "Audit my algorithm" }));

    expect(audit.run).toHaveBeenCalledOnce();
    expect(screen.queryByText("Score breakdown")).not.toBeInTheDocument();
  });

  it("shows audit errors even if the trace was open before", async () => {
    const { rerender } = render(
      <DeepDive trace={afterLikeResponse().trace} audit={auditState()} />
    );
    await userEvent.click(screen.getByRole("button", { name: "Trace this recommendation" }));
    await userEvent.click(screen.getByRole("button", { name: "Audit my algorithm" }));

    rerender(
      <DeepDive
        trace={afterLikeResponse().trace}
        audit={auditState({ error: "Something went wrong while auditing the feed." })}
      />
    );

    expect(screen.getByRole("alert")).toHaveTextContent("auditing the feed");
  });

  it("shows a loading label and results", () => {
    const { rerender } = render(
      <DeepDive trace={null} audit={auditState({ loading: true })} />
    );
    expect(screen.getByRole("button", { name: "Auditing feed..." })).toBeDisabled();

    rerender(<DeepDive trace={null} audit={auditState({ data: auditResponse() })} />);
    expect(screen.getByRole("button", { name: "Audit my algorithm" })).toBeEnabled();
  });
});
