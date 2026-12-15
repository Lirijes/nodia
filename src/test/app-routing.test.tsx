import { matchRoutes } from "react-router-dom";
import { describe, expect, it } from "vitest";

import { appRoutes } from "@/router";

describe("App routing", () => {
  it.each([
    "/",
    "/playground",
    "/knowledge",
    "/tools",
    "/workflows",
    "/logs",
    "/settings",
    "/design-system",
    "/login",
    "/signup",
    "/onboarding",
  ])("matches %s", (path) => {
    const matches = matchRoutes(appRoutes, path);

    expect(matches?.at(-1)?.route.path).toBe(path);
  });

  it("matches a knowledge base page", () => {
    const matches = matchRoutes(appRoutes, "/knowledge/kb-123");

    expect(matches?.at(-1)?.route.path).toBe("/knowledge/:knowledgeBaseId");
    expect(matches?.at(-1)?.params).toEqual({ knowledgeBaseId: "kb-123" });
  });

  it("falls back to not found for unknown paths", () => {
    const matches = matchRoutes(appRoutes, "/missing");

    expect(matches?.at(-1)?.route.path).toBe("*");
  });
});
