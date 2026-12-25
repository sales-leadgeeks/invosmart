import { describe, expect, it } from "vitest";

import { showWithin } from "@/lib/scroll";

const at = (top: number, bottom: number) => ({ getBoundingClientRect: () => ({ top, bottom }), scrollTop: 100 }) as unknown as HTMLElement;

describe("showWithin", () => {
  it.each([
    ["below the visible part", [260, 300], 200],
    ["above it", [-40, 0], 60],
    ["inside", [50, 90], 100],
  ] as const)("moves only the box for an entry %s", (_, [top, bottom], scrollTop) => {
    const box = at(0, 200);
    showWithin(box, at(top, bottom));
    expect(box.scrollTop).toBe(scrollTop);
  });
});
