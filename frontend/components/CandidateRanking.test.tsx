import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { BOSTON, CAT, candidate } from "@/test/fixtures";

import { CandidateRanking } from "./CandidateRanking";

describe("CandidateRanking", () => {
  const candidates = [candidate(BOSTON, { urbanism: 2, transportation: 2, policy: 2 }), candidate(CAT)];

  it("lists candidates in ranked order with scores", () => {
    render(<CandidateRanking candidates={candidates} servedPostId={BOSTON.id} />);

    const rows = screen.getAllByTestId("ranking-row");
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent(`1${BOSTON.title}served6`);
    expect(rows[1]).toHaveTextContent(`2${CAT.title}0`);
  });

  it("marks only the served post", () => {
    render(<CandidateRanking candidates={candidates} servedPostId={BOSTON.id} />);

    const [served, other] = screen.getAllByTestId("ranking-row");
    expect(served).toHaveAttribute("aria-current", "true");
    expect(within(served).getByText("served")).toBeInTheDocument();
    expect(other).not.toHaveAttribute("aria-current");
    expect(within(other).queryByText("served")).not.toBeInTheDocument();
  });

  it("labels the ranking as historical, not a forecast", () => {
    render(<CandidateRanking candidates={candidates} servedPostId={BOSTON.id} />);
    expect(screen.getByRole("heading", { name: "Ranking when this post was served" })).toBeInTheDocument();
    expect(screen.getByText(/not a forecast/)).toBeInTheDocument();
  });
});
