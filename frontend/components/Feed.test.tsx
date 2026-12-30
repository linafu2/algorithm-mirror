import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { TRAINS } from "@/test/fixtures";

import { Feed } from "./Feed";

const base = {
  loading: false,
  error: "",
  post: TRAINS,
  position: 2,
  catalogSize: 16,
  actionsDisabled: false,
  onAction: () => {},
};

describe("Feed", () => {
  it("shows a loading state", () => {
    render(<Feed {...base} loading post={null} />);
    expect(screen.getByText("Loading your mock feed...")).toBeInTheDocument();
  });

  it("renders the post with its position in the catalog", () => {
    render(<Feed {...base} />);
    expect(screen.getByRole("heading", { name: TRAINS.title })).toBeInTheDocument();
    expect(screen.getByText(/2 of 16/)).toBeInTheDocument();
    expect(screen.getByText("#urbanism")).toBeInTheDocument();
  });

  it("reports which action was taken", async () => {
    const onAction = vi.fn();
    render(<Feed {...base} onAction={onAction} />);

    await userEvent.click(screen.getByRole("button", { name: "Like" }));
    await userEvent.click(screen.getByRole("button", { name: "Skip" }));
    await userEvent.click(screen.getByRole("button", { name: "Not interested" }));

    expect(onAction.mock.calls.map(([action]) => action)).toEqual([
      "like",
      "skip",
      "not_interested",
    ]);
  });

  it("disables actions while a request is in flight", () => {
    render(<Feed {...base} actionsDisabled />);
    for (const name of ["Like", "Skip", "Not interested"]) {
      expect(screen.getByRole("button", { name })).toBeDisabled();
    }
  });

  it("shows the completed state when nothing is served", () => {
    render(<Feed {...base} post={null} />);
    expect(screen.getByRole("heading", { name: "Feed complete" })).toBeInTheDocument();
  });

  it("announces errors", () => {
    render(<Feed {...base} error="Something went wrong" />);
    expect(screen.getByRole("alert")).toHaveTextContent("Something went wrong");
  });
});
