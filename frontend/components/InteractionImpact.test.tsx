import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { BOSTON, CAT, LIKE_TRAINS_IMPACT, TRAINS } from "@/test/fixtures";

import { InteractionImpact } from "./InteractionImpact";

describe("InteractionImpact", () => {
  it("shows the action, the profile change, and rank movement", () => {
    render(<InteractionImpact impact={LIKE_TRAINS_IMPACT} />);

    expect(screen.getByText("Like")).toBeInTheDocument();
    expect(screen.getByText(TRAINS.title)).toBeInTheDocument();
    expect(screen.getByText("urbanism").closest("li")).toHaveTextContent("urbanism0→2+2");
    expect(screen.getByText(BOSTON.title).closest("li")).toHaveTextContent("0 → 6");
    expect(screen.getByLabelText("up 1")).toBeInTheDocument();
    expect(screen.getByLabelText("down 1")).toBeInTheDocument();
  });

  it("uses readable labels for every action", () => {
    render(
      <InteractionImpact
        impact={{
          ...LIKE_TRAINS_IMPACT,
          interaction: { post_id: CAT.id, title: CAT.title, action: "not_interested" },
        }}
      />
    );
    expect(screen.getByText("Not interested")).toBeInTheDocument();
  });

  it("limits the shift list", () => {
    render(<InteractionImpact impact={LIKE_TRAINS_IMPACT} maxShifts={1} />);
    expect(screen.getByText(BOSTON.title)).toBeInTheDocument();
    expect(screen.queryByText(CAT.title)).not.toBeInTheDocument();
  });

  it("explains an empty re-rank list when the feed is exhausted", () => {
    render(<InteractionImpact impact={{ ...LIKE_TRAINS_IMPACT, candidate_changes: [] }} />);
    expect(screen.getByText(/nothing left to re-rank/)).toBeInTheDocument();
  });
});
