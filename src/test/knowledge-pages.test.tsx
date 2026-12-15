import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { Context } from "react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError, apiFetch, apiFetchBlob } from "@/lib/api";
import * as authModule from "@/lib/auth";
import type { KnowledgeBase, KnowledgeDocument } from "@/lib/knowledge";
import type { Workspace } from "@/lib/workspaces";
import { AppRoutes } from "@/router";

// --- Mockar (samma upplägg som workspaces.test.tsx) ---------------------------

type FakeUser = { id: string; email: string };

const auth = vi.hoisted(() => ({
  current: null as null | {
    session: { user: FakeUser };
    user: FakeUser;
    loading: boolean;
    signIn: () => Promise<void>;
    signUp: () => Promise<{ needsConfirmation: boolean }>;
    signOut: () => Promise<void>;
  },
}));

vi.mock("@/lib/auth", async () => {
  const React = await import("react");
  const TestAuthContext = React.createContext<typeof auth.current>(null);
  return { TestAuthContext, useAuth: () => React.useContext(TestAuthContext) };
});

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  apiFetch: vi.fn(),
  apiFetchBlob: vi.fn(),
}));

const { TestAuthContext } = authModule as unknown as {
  TestAuthContext: Context<typeof auth.current>;
};

// --- Testdata -------------------------------------------------------------------

const ws = (id: string, name: string, role: Workspace["role"] = "owner"): Workspace => ({
  id,
  name,
  role,
  createdAt: "2026-11-17T08:00:00Z",
});

const kb = (id: string, name: string, extra: Partial<KnowledgeBase> = {}): KnowledgeBase => ({
  id,
  name,
  description: null,
  documentCount: 0,
  createdAt: "2026-12-01T09:00:00Z",
  ...extra,
});

const doc = (
  id: string,
  fileName: string,
  extra: Partial<KnowledgeDocument> = {},
): KnowledgeDocument => ({
  id,
  fileName,
  fileType: "pdf",
  sizeBytes: 1536,
  uploadedAt: "2026-12-10T14:30:00Z",
  ...extra,
});

// --- API-mock per route --------------------------------------------------------

type Call = { method: string; path: string; init: RequestInit | undefined };
type Handler = (init: RequestInit | undefined) => Promise<unknown>;

let routes: Record<string, Handler> = {};
let calls: Call[] = [];

/** "GET /api/companies" -> svar. Oväntade anrop får testet att fallera. */
function mockApi(handlers: Record<string, Handler>) {
  routes = { ...routes, ...handlers };
}

const ok =
  <T,>(value: T): Handler =>
  () =>
    Promise.resolve(value);

const fail =
  (status: number, problem: object | null = null): Handler =>
  () =>
    Promise.reject(new ApiError(status, "error", problem));

function handle(path: string, init: RequestInit | undefined) {
  const method = init?.method ?? "GET";
  calls.push({ method, path, init });
  const handler = routes[`${method} ${path}`];
  if (!handler) throw new Error(`Unexpected API call: ${method} ${path}`);
  return handler(init);
}

const callsTo = (method: string, path: string) =>
  calls.filter((c) => c.method === method && c.path === path);

const KB_BASE = "/api/companies/a/knowledge-bases";

function signInAs(id: string) {
  const user = { id, email: `${id}@example.test` };
  auth.current = {
    session: { user },
    user,
    loading: false,
    signIn: vi.fn(),
    signUp: vi.fn(),
    signOut: vi.fn(),
  };
}

function renderApp(path: string) {
  return render(
    <TestAuthContext.Provider value={auth.current}>
      <MemoryRouter initialEntries={[path]}>
        <AppRoutes />
      </MemoryRouter>
    </TestAuthContext.Provider>,
  );
}

function selectFiles(...files: File[]) {
  fireEvent.change(screen.getByTestId("document-file-input"), { target: { files } });
}

function fileOfSize(name: string, size: number) {
  const file = new File(["x"], name);
  Object.defineProperty(file, "size", { value: size });
  return file;
}

async function switchWorkspace(from: string, to: string) {
  fireEvent.keyDown(await screen.findByRole("button", { name: `Workspace: ${from}` }), {
    key: "Enter",
  });
  fireEvent.click(await screen.findByRole("menuitem", { name: to }));
}

beforeEach(() => {
  localStorage.clear();
  routes = {};
  calls = [];
  vi.mocked(apiFetch)
    .mockReset()
    .mockImplementation(handle as typeof apiFetch);
  vi.mocked(apiFetchBlob)
    .mockReset()
    .mockImplementation(handle as typeof apiFetchBlob);
  signInAs("user-a");
  mockApi({ "GET /api/companies": ok([ws("a", "Alpha")]) });
});

afterEach(() => {
  vi.restoreAllMocks();
});

// --- Navigation --------------------------------------------------------------

describe("Navigation", () => {
  it("shows only implemented sections and hides placeholders, search and cost", async () => {
    mockApi({ [`GET ${KB_BASE}`]: ok([]) });

    renderApp("/knowledge");

    expect(await screen.findAllByRole("link", { name: "Knowledge" })).not.toHaveLength(0);
    expect(screen.getAllByRole("link", { name: "Overview" })).not.toHaveLength(0);
    for (const hidden of ["Playground", "Tools & Integrations", "Workflows", "Execution logs"]) {
      expect(screen.queryByRole("link", { name: hidden })).toBeNull();
    }
    expect(screen.queryByText("Search workspace")).toBeNull();
    expect(screen.queryByText(/this month/)).toBeNull();
  });

  it.each(["/playground", "/tools", "/workflows", "/logs"])(
    "shows 'Page not found' for the removed page %s",
    async (path) => {
      renderApp(path);

      expect(await screen.findByRole("heading", { name: "Page not found" })).toBeInTheDocument();
    },
  );
});

// --- Kunskapsbaser -------------------------------------------------------------

describe("Knowledge bases", () => {
  it("lists the active workspace's knowledge bases with document counts", async () => {
    mockApi({
      [`GET ${KB_BASE}`]: ok([
        kb("kb1", "Policies", { description: "Internal policies", documentCount: 3 }),
        kb("kb2", "Contracts"),
      ]),
    });

    renderApp("/knowledge");

    const row = (await screen.findByRole("link", { name: "Policies" })).closest("tr")!;
    expect(within(row).getByText("Internal policies")).toBeInTheDocument();
    expect(within(row).getByText("3")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Contracts" })).toHaveAttribute(
      "href",
      "/knowledge/kb2",
    );
  });

  it("shows an empty state with a create action", async () => {
    mockApi({ [`GET ${KB_BASE}`]: ok([]) });

    renderApp("/knowledge");

    expect(await screen.findByText("No knowledge bases yet")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "New knowledge base" })).toHaveLength(1);
  });

  it("shows exactly one create button when knowledge bases exist", async () => {
    mockApi({ [`GET ${KB_BASE}`]: ok([kb("kb1", "Policies")]) });

    renderApp("/knowledge");

    await screen.findByRole("link", { name: "Policies" });
    expect(screen.getAllByRole("button", { name: "New knowledge base" })).toHaveLength(1);
  });

  it("offers the create button while the list is still loading", async () => {
    mockApi({ [`GET ${KB_BASE}`]: () => new Promise(() => {}) });

    renderApp("/knowledge");

    await screen.findByRole("status", { name: "Loading knowledge bases" });
    expect(screen.getByRole("button", { name: "New knowledge base" })).toBeInTheDocument();
  });

  it("keeps the create dialog open when the list finishes loading", async () => {
    let resolveList!: (value: KnowledgeBase[]) => void;
    mockApi({ [`GET ${KB_BASE}`]: () => new Promise<KnowledgeBase[]>((r) => (resolveList = r)) });
    renderApp("/knowledge");
    await screen.findByRole("status", { name: "Loading knowledge bases" });

    fireEvent.click(screen.getByRole("button", { name: "New knowledge base" }));
    await screen.findByLabelText("Name");
    await act(async () => resolveList([]));

    expect(await screen.findByText("No knowledge bases yet")).toBeInTheDocument();
    expect(screen.getByLabelText("Name")).toBeInTheDocument();
  });

  it("still lets the user create a knowledge base when the list could not be loaded", async () => {
    mockApi({
      [`GET ${KB_BASE}`]: fail(503),
      [`POST ${KB_BASE}`]: ok(kb("new", "Policies")),
      [`GET ${KB_BASE}/new`]: ok(kb("new", "Policies")),
      [`GET ${KB_BASE}/new/documents`]: ok([]),
    });
    renderApp("/knowledge");
    expect(await screen.findByText("Could not load knowledge bases")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "New knowledge base" }));
    fireEvent.change(await screen.findByLabelText("Name"), { target: { value: "Policies" } });
    fireEvent.click(screen.getByRole("button", { name: "Create knowledge base" }));

    expect(await screen.findByRole("heading", { name: "Policies" })).toBeInTheDocument();
    expect(callsTo("POST", KB_BASE)).toHaveLength(1);
  });

  it("shows a loading state and then an error with retry", async () => {
    // Första anropet hålls öppet tills testet själv låter det misslyckas.
    let rejectFirst!: (reason: unknown) => void;
    let attempt = 0;
    mockApi({
      [`GET ${KB_BASE}`]: () =>
        ++attempt === 1
          ? new Promise((_, reject) => (rejectFirst = reject))
          : Promise.resolve([kb("kb1", "Policies")]),
    });

    renderApp("/knowledge");

    expect(
      await screen.findByRole("status", { name: "Loading knowledge bases" }),
    ).toBeInTheDocument();
    await act(async () => rejectFirst(new ApiError(503, "x")));
    expect(await screen.findByText("Could not load knowledge bases")).toBeInTheDocument();
    expect(screen.getByText(/temporarily unavailable/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByRole("link", { name: "Policies" })).toBeInTheDocument();
  });

  it("creates a knowledge base with name and description and opens it", async () => {
    mockApi({
      [`GET ${KB_BASE}`]: ok([]),
      [`POST ${KB_BASE}`]: ok(kb("new", "Policies", { description: "Internal" })),
      [`GET ${KB_BASE}/new`]: ok(kb("new", "Policies", { description: "Internal" })),
      [`GET ${KB_BASE}/new/documents`]: ok([]),
    });
    renderApp("/knowledge");

    fireEvent.click(await screen.findByRole("button", { name: "New knowledge base" }));
    fireEvent.change(await screen.findByLabelText("Name"), { target: { value: "  Policies " } });
    fireEvent.change(screen.getByLabelText("Description"), { target: { value: "Internal" } });
    fireEvent.click(screen.getByRole("button", { name: "Create knowledge base" }));

    expect(await screen.findByRole("heading", { name: "Policies" })).toBeInTheDocument();
    expect(await screen.findByText("No documents yet")).toBeInTheDocument();
    const [post] = callsTo("POST", KB_BASE);
    expect(JSON.parse(post!.init!.body as string)).toEqual({
      name: "Policies",
      description: "Internal",
    });
  });

  it("does not call the API for a blank name", async () => {
    mockApi({ [`GET ${KB_BASE}`]: ok([]) });
    renderApp("/knowledge");

    fireEvent.click(await screen.findByRole("button", { name: "New knowledge base" }));
    fireEvent.change(await screen.findByLabelText("Name"), { target: { value: "   " } });
    fireEvent.click(screen.getByRole("button", { name: "Create knowledge base" }));

    expect(await screen.findByText(/between 1 and 100 characters/)).toBeInTheDocument();
    expect(callsTo("POST", KB_BASE)).toHaveLength(0);
  });

  it("shows the server's message for a duplicate name", async () => {
    mockApi({
      [`GET ${KB_BASE}`]: ok([]),
      [`POST ${KB_BASE}`]: fail(409, { title: "A knowledge base with this name already exists." }),
    });
    renderApp("/knowledge");

    fireEvent.click(await screen.findByRole("button", { name: "New knowledge base" }));
    fireEvent.change(await screen.findByLabelText("Name"), { target: { value: "Policies" } });
    fireEvent.click(screen.getByRole("button", { name: "Create knowledge base" }));

    expect(
      await screen.findByText("A knowledge base with this name already exists."),
    ).toBeInTheDocument();
  });

  it("loads the new workspace's knowledge bases after a switch and never shows the old ones", async () => {
    mockApi({
      "GET /api/companies": ok([ws("a", "Alpha"), ws("b", "Beta")]),
      [`GET ${KB_BASE}`]: ok([kb("kb1", "Alpha secrets")]),
      "GET /api/companies/b/knowledge-bases": ok([kb("kb2", "Beta handbook")]),
    });
    renderApp("/knowledge");
    await screen.findByRole("link", { name: "Alpha secrets" });

    await switchWorkspace("Alpha", "Beta");

    expect(await screen.findByRole("link", { name: "Beta handbook" })).toBeInTheDocument();
    expect(screen.queryByText("Alpha secrets")).toBeNull();
  });
});

// --- Dokument ------------------------------------------------------------------

describe("Knowledge base documents", () => {
  const KB1 = `${KB_BASE}/kb1`;
  const DOCS = `${KB1}/documents`;

  function mockKnowledgeBase(documents: KnowledgeDocument[]) {
    mockApi({
      [`GET ${KB1}`]: ok(kb("kb1", "Policies", { description: "Internal policies" })),
      [`GET ${DOCS}`]: ok(documents),
    });
  }

  it("shows the knowledge base and its documents", async () => {
    mockKnowledgeBase([
      doc("d1", "Handbook.pdf"),
      doc("d2", "Notes.txt", { fileType: "txt", sizeBytes: 512 }),
    ]);

    renderApp("/knowledge/kb1");

    expect(await screen.findByRole("heading", { name: "Policies" })).toBeInTheDocument();
    expect(screen.getByText("Internal policies")).toBeInTheDocument();
    const row = (await screen.findByText("Handbook.pdf")).closest("tr")!;
    expect(within(row).getByText("PDF")).toBeInTheDocument();
    expect(within(row).getByText("1.5 KB")).toBeInTheDocument();
    expect(within(row).getByText(/10 Dec 2026/)).toBeInTheDocument();
    expect(
      within(screen.getByText("Notes.txt").closest("tr")!).getByText("512 B"),
    ).toBeInTheDocument();
  });

  it("shows an empty state when there are no documents", async () => {
    mockKnowledgeBase([]);

    renderApp("/knowledge/kb1");

    expect(await screen.findByText("No documents yet")).toBeInTheDocument();
  });

  it("shows 'not found' for a knowledge base that does not exist or belongs to another workspace", async () => {
    mockApi({ [`GET ${KB1}`]: fail(404), [`GET ${DOCS}`]: fail(404) });

    renderApp("/knowledge/kb1");

    expect(await screen.findByText("Knowledge base not found")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to Knowledge" })).toHaveAttribute(
      "href",
      "/knowledge",
    );
  });

  it("shows an error with retry when the documents cannot be loaded", async () => {
    let attempt = 0;
    mockApi({
      [`GET ${KB1}`]: ok(kb("kb1", "Policies")),
      [`GET ${DOCS}`]: () =>
        ++attempt === 1
          ? Promise.reject(new ApiError(500, "x"))
          : Promise.resolve([doc("d1", "a.pdf")]),
    });

    renderApp("/knowledge/kb1");

    expect(await screen.findByText("Could not load documents")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("a.pdf")).toBeInTheDocument();
  });

  it("uploads selected files as multipart form data and adds them to the list", async () => {
    mockKnowledgeBase([]);
    mockApi({ [`POST ${DOCS}`]: ok(doc("d9", "report.pdf")) });
    renderApp("/knowledge/kb1");
    await screen.findByText("No documents yet");

    selectFiles(new File(["%PDF-1.7"], "report.pdf", { type: "application/pdf" }));

    expect(await screen.findByText("report.pdf")).toBeInTheDocument();
    expect(await screen.findByText("Document uploaded.")).toBeInTheDocument();
    const [post] = callsTo("POST", DOCS);
    const form = post!.init!.body as FormData;
    expect((form.get("file") as File).name).toBe("report.pdf");
  });

  it("rejects unsupported and too large files without calling the API", async () => {
    mockKnowledgeBase([]);
    renderApp("/knowledge/kb1");
    await screen.findByText("No documents yet");

    selectFiles(new File(["MZ"], "setup.exe"), fileOfSize("huge.pdf", 26 * 1024 * 1024));

    expect(await screen.findByText(/setup\.exe: only PDF, DOCX and TXT/)).toBeInTheDocument();
    expect(await screen.findByText(/huge\.pdf: the file is larger than 25 MB/)).toBeInTheDocument();
    expect(callsTo("POST", DOCS)).toHaveLength(0);
  });

  it("shows the server's validation message when an upload is rejected", async () => {
    mockKnowledgeBase([]);
    mockApi({
      [`POST ${DOCS}`]: fail(400, { errors: { file: ["The file is not a valid PDF document."] } }),
    });
    renderApp("/knowledge/kb1");
    await screen.findByText("No documents yet");

    selectFiles(new File(["not a pdf"], "fake.pdf"));

    expect(
      await screen.findByText("fake.pdf: The file is not a valid PDF document."),
    ).toBeInTheDocument();
    expect(screen.getByText("No documents yet")).toBeInTheDocument();
  });

  it("downloads a document through the backend with its file name", async () => {
    mockKnowledgeBase([doc("d1", "Rapport åäö.pdf")]);
    mockApi({ [`GET ${DOCS}/d1/content`]: ok(new Blob(["%PDF"])) });
    const createObjectURL = vi.fn(() => "blob:test");
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() }));
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    renderApp("/knowledge/kb1");

    fireEvent.click(await screen.findByRole("button", { name: "Download Rapport åäö.pdf" }));

    await waitFor(() => expect(click).toHaveBeenCalled());
    const link = click.mock.contexts[0] as HTMLAnchorElement;
    expect(link.download).toBe("Rapport åäö.pdf");
    expect(link.href).toBe("blob:test");
    expect(callsTo("GET", `${DOCS}/d1/content`)).toHaveLength(1);
  });

  it("lets an owner delete a document after confirming", async () => {
    mockKnowledgeBase([doc("d1", "Old.pdf"), doc("d2", "Keep.pdf")]);
    mockApi({ [`DELETE ${DOCS}/d1`]: ok(undefined) });
    renderApp("/knowledge/kb1");

    fireEvent.click(await screen.findByRole("button", { name: "Delete Old.pdf" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText(/"Old\.pdf" will be permanently removed/)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));

    await waitFor(() => expect(screen.queryByText("Old.pdf")).toBeNull());
    expect(screen.getByText("Keep.pdf")).toBeInTheDocument();
    expect(callsTo("DELETE", `${DOCS}/d1`)).toHaveLength(1);
  });

  it("does not delete anything when the owner cancels", async () => {
    mockKnowledgeBase([doc("d1", "Old.pdf")]);
    renderApp("/knowledge/kb1");

    fireEvent.click(await screen.findByRole("button", { name: "Delete Old.pdf" }));
    fireEvent.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Cancel" }),
    );

    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(screen.getByText("Old.pdf")).toBeInTheDocument();
    expect(calls.filter((c) => c.method === "DELETE")).toHaveLength(0);
  });

  it("hides delete for members but still lets them upload and download", async () => {
    mockApi({ "GET /api/companies": ok([ws("a", "Alpha", "member")]) });
    mockKnowledgeBase([doc("d1", "Handbook.pdf")]);

    renderApp("/knowledge/kb1");

    expect(
      await screen.findByRole("button", { name: "Download Handbook.pdf" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Upload documents" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Delete Handbook.pdf" })).toBeNull();
  });

  it("goes back to the list when the user switches workspace", async () => {
    mockApi({
      "GET /api/companies": ok([ws("a", "Alpha"), ws("b", "Beta")]),
      "GET /api/companies/b/knowledge-bases": ok([kb("kb2", "Beta handbook")]),
    });
    mockKnowledgeBase([doc("d1", "Alpha secret.pdf")]);
    renderApp("/knowledge/kb1");
    await screen.findByText("Alpha secret.pdf");

    await switchWorkspace("Alpha", "Beta");

    expect(await screen.findByRole("link", { name: "Beta handbook" })).toBeInTheDocument();
    expect(screen.queryByText("Alpha secret.pdf")).toBeNull();
    // Beta:s id används aldrig tillsammans med Alphas kunskapsbas.
    expect(calls.some((c) => c.path.startsWith("/api/companies/b/knowledge-bases/kb1"))).toBe(
      false,
    );
  });
});

// Sena svar efter navigering ska inte orsaka varningar eller krascher.
it("ignores responses that arrive after leaving the page", async () => {
  let resolve!: (value: KnowledgeBase[]) => void;
  mockApi({
    [`GET ${KB_BASE}`]: () => new Promise<KnowledgeBase[]>((r) => (resolve = r)),
  });
  const { unmount } = renderApp("/knowledge");
  await screen.findByRole("status", { name: "Loading knowledge bases" });

  unmount();
  await act(async () => resolve([kb("kb1", "Late")]));

  expect(screen.queryByText("Late")).toBeNull();
});
