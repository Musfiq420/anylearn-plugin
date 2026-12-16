import { describe, expect, it } from "vitest";
import { SERVER_INSTRUCTIONS } from "../server/mcp";

describe("MCP server instructions", () => {
  it("puts the essential quality rules in the first 512 characters", () => {
    const first = SERVER_INSTRUCTIONS.slice(0, 512);
    expect(first).toMatch(/rich formats/);
    expect(first).toMatch(/SVG or saved image/);
    expect(first).toMatch(/row of labeled boxes/);
    expect(first).toMatch(/add_image/);
  });

  it("stays short enough for hosts to keep the whole instruction", () => {
    expect(SERVER_INSTRUCTIONS.length).toBeLessThan(4500);
  });
});
