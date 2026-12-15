import { ApiError, apiFetch, apiFetchBlob } from "@/lib/api";

/**
 * API-lagret för Knowledge: kunskapsbaser och dokument i en workspace (= company i backend).
 *
 * Behörighet avgörs ALLTID av backend (medlemskap och roll). Kontrollerna här – filtyp,
 * storlek, vem som ser "Delete" – finns bara för snabb återkoppling i UI:t.
 */

export type KnowledgeBase = {
  id: string;
  name: string;
  description: string | null;
  documentCount: number;
  createdAt: string;
};

export type DocumentFileType = "pdf" | "docx" | "txt";

export type KnowledgeDocument = {
  id: string;
  fileName: string;
  fileType: DocumentFileType;
  sizeBytes: number;
  uploadedAt: string;
};

// Samma gränser som i backend (KnowledgeBase / DocumentUploadLimits).
export const KNOWLEDGE_BASE_NAME_MAX_LENGTH = 100;
export const KNOWLEDGE_BASE_DESCRIPTION_MAX_LENGTH = 1000;
export const MAX_DOCUMENT_BYTES = 25 * 1024 * 1024;
export const ACCEPTED_DOCUMENT_EXTENSIONS = [".pdf", ".docx", ".txt"] as const;

const knowledgeBasesPath = (companyId: string) =>
  `/api/companies/${encodeURIComponent(companyId)}/knowledge-bases`;

const knowledgeBasePath = (companyId: string, knowledgeBaseId: string) =>
  `${knowledgeBasesPath(companyId)}/${encodeURIComponent(knowledgeBaseId)}`;

const documentsPath = (companyId: string, knowledgeBaseId: string) =>
  `${knowledgeBasePath(companyId, knowledgeBaseId)}/documents`;

const documentPath = (companyId: string, knowledgeBaseId: string, documentId: string) =>
  `${documentsPath(companyId, knowledgeBaseId)}/${encodeURIComponent(documentId)}`;

// ------------------------------------------------------------------ kunskapsbaser

export function fetchKnowledgeBases(companyId: string): Promise<KnowledgeBase[]> {
  return apiFetch<KnowledgeBase[]>(knowledgeBasesPath(companyId));
}

export function fetchKnowledgeBase(
  companyId: string,
  knowledgeBaseId: string,
): Promise<KnowledgeBase> {
  return apiFetch<KnowledgeBase>(knowledgeBasePath(companyId, knowledgeBaseId));
}

/** Skickar BARA namn och beskrivning – företag och skapare bestäms av servern. */
export function createKnowledgeBase(
  companyId: string,
  input: { name: string; description: string },
): Promise<KnowledgeBase> {
  const description = input.description.trim();
  return apiFetch<KnowledgeBase>(knowledgeBasesPath(companyId), {
    method: "POST",
    body: JSON.stringify({ name: input.name.trim(), description: description || null }),
  });
}

// ------------------------------------------------------------------ dokument

export function fetchDocuments(
  companyId: string,
  knowledgeBaseId: string,
): Promise<KnowledgeDocument[]> {
  return apiFetch<KnowledgeDocument[]>(documentsPath(companyId, knowledgeBaseId));
}

/** Laddar upp en fil som multipart/form-data i fältet "file". */
export function uploadDocument(
  companyId: string,
  knowledgeBaseId: string,
  file: File,
): Promise<KnowledgeDocument> {
  const form = new FormData();
  form.append("file", file, file.name);
  return apiFetch<KnowledgeDocument>(documentsPath(companyId, knowledgeBaseId), {
    method: "POST",
    body: form,
  });
}

/** Hämtar filens innehåll via backend (som kontrollerar medlemskapet). */
export function downloadDocument(
  companyId: string,
  knowledgeBaseId: string,
  documentId: string,
): Promise<Blob> {
  return apiFetchBlob(`${documentPath(companyId, knowledgeBaseId, documentId)}/content`);
}

/** Endast Owner – backend svarar 403 för andra. */
export function deleteDocument(
  companyId: string,
  knowledgeBaseId: string,
  documentId: string,
): Promise<void> {
  return apiFetch<void>(documentPath(companyId, knowledgeBaseId, documentId), { method: "DELETE" });
}

// ------------------------------------------------------------------ hjälpare för UI

/**
 * Snabb kontroll innan uppladdning. Returnerar ett felmeddelande eller null.
 * Backend kontrollerar dessutom filens faktiska innehåll.
 */
export function validateDocumentFile(file: File): string | null {
  const name = file.name.toLowerCase();
  if (!ACCEPTED_DOCUMENT_EXTENSIONS.some((ext) => name.endsWith(ext))) {
    return `${file.name}: only PDF, DOCX and TXT files are supported.`;
  }
  if (file.size === 0) return `${file.name}: the file is empty.`;
  if (file.size > MAX_DOCUMENT_BYTES) return `${file.name}: the file is larger than 25 MB.`;
  return null;
}

/** Läsbart felmeddelande för ett misslyckat Knowledge-anrop. */
export function knowledgeErrorMessage(error: unknown, fallback: string): string {
  if (!(error instanceof ApiError)) return fallback;

  const fieldError = Object.values(error.problem?.errors ?? {}).flat()[0];
  switch (error.status) {
    case 400:
      return fieldError ?? fallback;
    case 401:
      return error.message;
    case 403:
      return "You don't have permission to do this.";
    case 404:
      return "It may have been removed, or you no longer have access.";
    case 409:
      return error.problem?.title ?? "It already exists.";
    case 413:
      return "The file is larger than 25 MB.";
    case 503:
      return "The document storage is temporarily unavailable. Please try again.";
    default:
      return fallback;
  }
}

const sizeUnits = ["KB", "MB", "GB"] as const;

/** 1536 -> "1.5 KB". */
export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < sizeUnits.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${value < 10 ? value.toFixed(1) : Math.round(value)} ${sizeUnits[unit]}`;
}
