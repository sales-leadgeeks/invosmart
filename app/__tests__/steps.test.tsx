// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { Steps, type StepState } from "@/components/ui/Steps";

const list = (...states: StepState[]) => <Steps label="Steps" doneLabel="Done" steps={states.map((state, index) => ({ key: `${index}`, label: `Step ${index + 1}`, state }))} />;

describe("Steps", () => {
  it("says which step is current and which are done, and draws a check when one is finished", () => {
    const { rerender, container } = render(list("current", "ahead"));
    expect(screen.getByRole("listitem", { current: "step" })).toHaveTextContent("Step 1");
    expect(container.querySelectorAll("[data-drawn]")).toHaveLength(0);
    const check = container.querySelector(".drawn");

    rerender(list("done", "current"));
    expect(screen.getAllByRole("listitem")[0]).toHaveTextContent("Step 1, Done");
    expect(screen.getByRole("listitem", { current: "step" })).toHaveTextContent("Step 2");
    // The same line, so its transition draws it.
    expect(container.querySelector("[data-drawn]")).toBe(check);
  });
});
