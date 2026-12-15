import { supabase } from "@/lib/supabase";

/** ASP.NET Core ProblemDetails (RFC 9457) som backend svarar med vid fel. */
export type ProblemDetails = {
  title?: string;
  status?: number;
  /** Valideringsfel per fält, t.ex. { file: ["The file is empty."] }. */
  errors?: Record<string, string[]>;
};

export class ApiError extends Error {
  readonly status: number;
  /** Tolkad ProblemDetails när backend skickade en; annars null. */
  readonly problem: ProblemDetails | null;

  constructor(status: number, message: string, problem: ProblemDetails | null = null) {
    super(message);
    this.status = status;
    this.problem = problem;
  }
}

/**
 * Anropar Nodia API via Vite-proxyn (/api/...) och skickar med
 * användarens access token som Bearer-token.
 */
export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await authorizedFetch(path, init);
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

/** Som apiFetch men returnerar svaret som en Blob, t.ex. för att ladda ned en fil. */
export async function apiFetchBlob(path: string, init: RequestInit = {}): Promise<Blob> {
  const response = await authorizedFetch(path, init);
  return response.blob();
}

async function authorizedFetch(path: string, init: RequestInit): Promise<Response> {
  // getSession() förnyar token automatiskt om den har gått ut.
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;

  const headers = new Headers(init.headers);
  if (token) headers.set("Authorization", `Bearer ${token}`);
  // FormData får INTE en egen Content-Type: webbläsaren sätter multipart/form-data
  // tillsammans med boundary-värdet, som servern behöver för att läsa filen.
  if (init.body && !(init.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(path, { ...init, headers });

  if (response.status === 401) {
    // Token godtogs inte av backend -> logga ut lokalt så att användaren loggar in igen.
    await supabase.auth.signOut({ scope: "local" });
    throw new ApiError(401, "Your session has expired. Please sign in again.");
  }
  if (!response.ok) {
    const text = await response.text();
    throw new ApiError(response.status, text || response.statusText, parseProblem(text));
  }
  return response;
}

function parseProblem(text: string): ProblemDetails | null {
  if (!text) return null;
  try {
    const value: unknown = JSON.parse(text);
    return typeof value === "object" && value !== null ? (value as ProblemDetails) : null;
  } catch {
    return null;
  }
}
