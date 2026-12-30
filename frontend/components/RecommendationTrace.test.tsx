import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import {
  BOSTON,
  afterLikeResponse,
  coldStartResponse,
  exhaustedResponse,
} from "@/test/fixtures";

import { RecommendationTrace } from "./RecommendationTrace";

describe("RecommendationTrace", () => {
  it("explains the cold-start tie-break and has no impact section", () => {
    render(<RecommendationTrace trace={coldStartResponse().trace} />);

    expect(screen.getByText(/computed from your 0 previous interactions\./)).toBeInTheDocument();
    expect(screen.getByText(/Ties are broken by post ID/)).toBeInTheDocument();
    expect(screen.queryByText("Last interaction impact")).not.toBeInTheDocument();
    expect(screen.getAllByTestId("ranking-row")).toHaveLength(3);
  });

  it("names the served post and shows breakdown, impact, and ranking", () => {
    render(<RecommendationTrace trace={afterLikeResponse().trace} />);

    expect(screen.getByText(/Snapshot recorded when/)).toHaveTextContent(
      `Snapshot recorded when ${BOSTON.title} was served, computed from your 1 previous interaction.`
    );
    expect(screen.getByRole("heading", { name: "Score breakdown" })).toBeInTheDocument();
    expect(screen.getByText(/not a probability/)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Last interaction impact" })).toBeInTheDocument();
    expect(screen.getAllByTestId("ranking-row")[0]).toHaveTextContent("served");
    expect(screen.getByText("Scoring: tag-affinity-v1")).toBeInTheDocument();
  });

  it("still shows the last impact when the feed is exhausted", () => {
    render(<RecommendationTrace trace={exhaustedResponse().trace} />);

    expect(screen.getByText(/no post is being served/)).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Score breakdown" })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Last interaction impact" })).toBeInTheDocument();
    expect(screen.queryByTestId("ranking-row")).not.toBeInTheDocument();
  });
});
