import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { auditResponse } from "@/test/fixtures";

import { FeedAudit } from "./FeedAudit";

describe("FeedAudit", () => {
  it("shows deterministic metrics and Claude's interpretation separately", () => {
    const audit = auditResponse();
    render(<FeedAudit audit={audit} />);

    expect(screen.getByText("Dominant topic").nextSibling).toHaveTextContent("urbanism");
    expect(screen.getByText("urbanism", { selector: "li span" }).closest("li")).toHaveTextContent("33.3%");
    expect(screen.getByText("Claude interpretation")).toBeInTheDocument();
    expect(screen.getByText(audit.ai_analysis.summary)).toBeInTheDocument();
    expect(screen.getByText(audit.ai_analysis.user_reflection)).toBeInTheDocument();
  });
});
