import config from "../next.config";

import { describe, expect, it } from "vitest";

describe("next.js configuration", () => {
  it("enables modern performance optimizations", () => {
    expect(config.compress).toBe(true);
    expect(config.images?.formats).toEqual([
      "image/avif",
      "image/webp",
    ]);
  });

  it("leaves the caching of its build files to Next.js", async () => {
    // It marks them immutable in production. A header of ours would do so in
    // development too, where the browser would go on running the code from before an edit.
    const headers = await config.headers?.();
    expect(headers?.filter(({ source }) => source.startsWith("/_next/"))).toEqual([]);
  });
});
