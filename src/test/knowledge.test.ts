import { beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError, apiFetch, apiFetchBlob } from "@/lib/api";
import {
  createKnowledgeBase,
  deleteDocument,
  downloadDocument,
  fetchDocuments,
  fetchKnowledgeBase,
  fetchKnowledgeBases,
  formatFileSize,
  knowledgeErrorMessage,
  MAX_DOCUMENT_BYTES,
  uploadDocument,
  validateDocumentFile,
} from "@/lib/knowledge";

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  apiFetch: vi.fn(),
  apiFetchBlob: vi.fn(),
}));

const apiFetchMock = vi.mocked(apiFetch);
const apiFetchBlobMock = vi.mocked(apiFetchBlob);

beforeEach(() => {
  apiFetchMock.mockReset().mockResolvedValue(undefined);
  apiFetchBlobMock.mockReset().mockResolvedValue(new Blob());
});

function fileOfSize(name: string, size: number) {
  const file = new File(["x"], name);
  Object.defineProperty(file, "size", { value: size });
  return file;
}

describe("Knowledge API paths", () => {
  it("lists and gets knowledge bases in the company", async () => {
    await fetchKnowledgeBases("c1");
    await fetchKnowledgeBase("c1", "kb1");

    expect(apiFetchMock.mock.calls.map((c) => c[0])).toEqual([
      "/api/companies/c1/knowledge-bases",
      "/api/companies/c1/knowledge-bases/kb1",
    ]);
  });

  it("creates a knowledge base with only the trimmed name and description", async () => {
    await createKnowledgeBase("c1", { name: "  Policies  ", description: "  Internal  " });

    const [path, init] = apiFetchMock.mock.calls[0]!;
    expect(path).toBe("/api/companies/c1/knowledge-bases");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(init?.body as string)).toEqual({ name: "Policies", description: "Internal" });
  });

  it("sends a blank description as null", async () => {
    await createKnowledgeBase("c1", { name: "Policies", description: "   " });

    expect(JSON.parse(apiFetchMock.mock.calls[0]![1]?.body as string)).toEqual({
      name: "Policies",
      description: null,
    });
  });

  it("lists documents in the knowledge base", async () => {
    await fetchDocuments("c1", "kb1");

    expect(apiFetchMock).toHaveBeenCalledWith("/api/companies/c1/knowledge-bases/kb1/documents");
  });

  it("uploads the file as multipart form data in the 'file' field", async () => {
    const file = new File(["hello"], "notes.txt", { type: "text/plain" });

    await uploadDocument("c1", "kb1", file);

    const [path, init] = apiFetchMock.mock.calls[0]!;
    expect(path).toBe("/api/companies/c1/knowledge-bases/kb1/documents");
    expect(init?.method).toBe("POST");
    const form = init?.body as FormData;
    expect(form).toBeInstanceOf(FormData);
    expect([...form.keys()]).toEqual(["file"]);
    expect((form.get("file") as File).name).toBe("notes.txt");
  });

  it("downloads through the backend content endpoint", async () => {
    await downloadDocument("c1", "kb1", "d1");

    expect(apiFetchBlobMock).toHaveBeenCalledWith(
      "/api/companies/c1/knowledge-bases/kb1/documents/d1/content",
    );
  });

  it("deletes a document with DELETE", async () => {
    await deleteDocument("c1", "kb1", "d1");

    expect(apiFetchMock).toHaveBeenCalledWith(
      "/api/companies/c1/knowledge-bases/kb1/documents/d1",
      {
        method: "DELETE",
      },
    );
  });

  it("encodes ids so they can never change the path", async () => {
    await fetchKnowledgeBase("c1", "../../other-company");

    expect(apiFetchMock).toHaveBeenCalledWith(
      "/api/companies/c1/knowledge-bases/..%2F..%2Fother-company",
    );
  });
});

describe("validateDocumentFile", () => {
  it.each(["report.pdf", "Avtal.DOCX", "notes.txt"])("accepts %s", (name) => {
    expect(validateDocumentFile(fileOfSize(name, 10))).toBeNull();
  });

  it.each(["image.png", "old.doc", "setup.exe", "invoice.pdf.exe", "noextension"])(
    "rejects %s",
    (name) => {
      expect(validateDocumentFile(fileOfSize(name, 10))).toMatch(/only PDF, DOCX and TXT/);
    },
  );

  it("rejects empty files", () => {
    expect(validateDocumentFile(fileOfSize("a.pdf", 0))).toMatch(/empty/);
  });

  it("accepts exactly 25 MB and rejects anything larger", () => {
    expect(validateDocumentFile(fileOfSize("a.pdf", MAX_DOCUMENT_BYTES))).toBeNull();
    expect(validateDocumentFile(fileOfSize("a.pdf", MAX_DOCUMENT_BYTES + 1))).toMatch(/25 MB/);
  });
});

describe("knowledgeErrorMessage", () => {
  const problem = (status: number, body: object) =>
    new ApiError(status, JSON.stringify(body), body as never);

  it("shows the server's field error for 400", () => {
    const error = problem(400, { errors: { file: ["The file is not a valid PDF document."] } });

    expect(knowledgeErrorMessage(error, "fallback")).toBe("The file is not a valid PDF document.");
  });

  it("shows the server's title for 409", () => {
    const error = problem(409, { title: "A knowledge base with this name already exists." });

    expect(knowledgeErrorMessage(error, "fallback")).toBe(
      "A knowledge base with this name already exists.",
    );
  });

  it.each([
    [403, /permission/],
    [404, /removed/],
    [413, /25 MB/],
    [503, /temporarily unavailable/],
  ])("maps %i to a readable message", (status, expected) => {
    expect(knowledgeErrorMessage(new ApiError(status, "raw"), "fallback")).toMatch(expected);
  });

  it("never shows raw server text or unknown errors", () => {
    expect(knowledgeErrorMessage(new ApiError(500, "System.Exception at ..."), "fallback")).toBe(
      "fallback",
    );
    expect(knowledgeErrorMessage(new Error("boom"), "fallback")).toBe("fallback");
  });
});

describe("formatFileSize", () => {
  it.each([
    [0, "0 B"],
    [512, "512 B"],
    [1536, "1.5 KB"],
    [250 * 1024, "250 KB"],
    [MAX_DOCUMENT_BYTES, "25 MB"],
    [3.4 * 1024 * 1024 * 1024, "3.4 GB"],
  ])("%i bytes -> %s", (bytes, expected) => {
    expect(formatFileSize(bytes)).toBe(expected);
  });
});
