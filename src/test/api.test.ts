import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError, apiFetch, apiFetchBlob } from "@/lib/api";
import { supabase } from "@/lib/supabase";

vi.mock("@/lib/supabase", () => ({
  supabase: {
    auth: {
      getSession: vi.fn(async () => ({ data: { session: { access_token: "test-token" } } })),
      signOut: vi.fn(async () => ({ error: null })),
    },
  },
}));

const fetchMock = vi.fn<typeof fetch>();

function lastRequest() {
  const [path, init] = fetchMock.mock.calls.at(-1)!;
  return { path, init: init!, headers: new Headers(init!.headers) };
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  vi.mocked(supabase.auth.signOut).mockClear();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("apiFetch", () => {
  it("sends the access token and JSON content type for JSON bodies", async () => {
    fetchMock.mockResolvedValue(Response.json({ ok: true }));

    const result = await apiFetch("/api/x", { method: "POST", body: JSON.stringify({ a: 1 }) });

    expect(result).toEqual({ ok: true });
    const { headers } = lastRequest();
    expect(headers.get("Authorization")).toBe("Bearer test-token");
    expect(headers.get("Content-Type")).toBe("application/json");
  });

  it("does not set a Content-Type for FormData, so the browser can add the multipart boundary", async () => {
    fetchMock.mockResolvedValue(Response.json({}));
    const form = new FormData();
    form.append("file", new File(["hello"], "a.txt"));

    await apiFetch("/api/upload", { method: "POST", body: form });

    const { init, headers } = lastRequest();
    expect(headers.has("Content-Type")).toBe(false);
    expect(headers.get("Authorization")).toBe("Bearer test-token");
    expect(init.body).toBe(form);
  });

  it("keeps an explicitly set Content-Type", async () => {
    fetchMock.mockResolvedValue(Response.json({}));

    await apiFetch("/api/x", {
      method: "POST",
      body: "x",
      headers: { "Content-Type": "text/plain" },
    });

    expect(lastRequest().headers.get("Content-Type")).toBe("text/plain");
  });

  it("returns undefined for 204 No Content", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));

    expect(await apiFetch("/api/x", { method: "DELETE" })).toBeUndefined();
  });

  it("throws an ApiError with the parsed ProblemDetails", async () => {
    fetchMock.mockResolvedValue(
      Response.json(
        {
          title: "One or more validation errors occurred.",
          status: 400,
          errors: { file: ["Empty."] },
        },
        { status: 400 },
      ),
    );

    const error = await apiFetch("/api/x").catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(400);
    expect((error as ApiError).problem?.errors?.["file"]).toEqual(["Empty."]);
  });

  it("throws an ApiError without problem details for non-JSON errors", async () => {
    fetchMock.mockResolvedValue(new Response("Bad gateway", { status: 502 }));

    const error = (await apiFetch("/api/x").catch((e: unknown) => e)) as ApiError;

    expect(error.status).toBe(502);
    expect(error.message).toBe("Bad gateway");
    expect(error.problem).toBeNull();
  });

  it("signs out locally on 401", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 401 }));

    const error = (await apiFetch("/api/x").catch((e: unknown) => e)) as ApiError;

    expect(error.status).toBe(401);
    expect(supabase.auth.signOut).toHaveBeenCalledWith({ scope: "local" });
  });
});

describe("apiFetchBlob", () => {
  it("returns the response body as a Blob and sends the access token", async () => {
    fetchMock.mockResolvedValue(
      new Response("%PDF-1.7", { headers: { "Content-Type": "application/pdf" } }),
    );

    const blob = await apiFetchBlob("/api/file");

    // jsdom ersätter den globala Blob-klassen, så innehållet kontrolleras via storlek och typ.
    expect(blob.size).toBe("%PDF-1.7".length);
    expect(blob.type).toBe("application/pdf");
    expect(lastRequest().headers.get("Authorization")).toBe("Bearer test-token");
  });

  it("throws an ApiError when the download is not allowed", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 404 }));

    await expect(apiFetchBlob("/api/file")).rejects.toMatchObject({ status: 404 });
  });
});
