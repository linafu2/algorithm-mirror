import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { UserModel } from "./UserModel";

describe("UserModel", () => {
  it("explains the empty profile", () => {
    render(<UserModel profile={{}} />);
    expect(screen.getByText(/let the algorithm form a profile/)).toBeInTheDocument();
  });

  it("lists tags from strongest to weakest with signed values", () => {
    render(<UserModel profile={{ humor: -2, urbanism: 2, policy: 0.5 }} />);

    const items = within(screen.getByRole("list")).getAllByRole("listitem");
    expect(items.map((item) => item.textContent)).toEqual([
      "urbanism+2.0",
      "policy+0.5",
      "humor-2.0",
    ]);
  });
});
