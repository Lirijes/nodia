import { useRef, useState, type ChangeEvent } from "react";
import { Link, Navigate, useParams } from "react-router-dom";
import { format } from "date-fns";
import { ArrowLeft, Download, FileText, FolderX, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";

import { DataTable, Td, Th, Tr } from "@/components/workspace/data";
import { EmptyState, ErrorState, LoadingRows, Tag } from "@/components/workspace/feedback";
import { Page, PageHeader, Panel } from "@/components/workspace/layout";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button, buttonVariants } from "@/components/ui/button";
import { ApiError } from "@/lib/api";
import { saveBlob } from "@/lib/download";
import {
  ACCEPTED_DOCUMENT_EXTENSIONS,
  deleteDocument,
  downloadDocument,
  fetchDocuments,
  fetchKnowledgeBase,
  formatFileSize,
  knowledgeErrorMessage,
  uploadDocument,
  validateDocumentFile,
  type KnowledgeBase,
  type KnowledgeDocument,
} from "@/lib/knowledge";
import { useApiData } from "@/lib/use-api-data";
import { useWorkspace } from "@/lib/workspace-context";
import type { Workspace } from "@/lib/workspaces";

export default function KnowledgeBasePage() {
  const { activeWorkspace } = useWorkspace();
  const { knowledgeBaseId } = useParams();
  const openedIn = useRef(activeWorkspace?.id);

  if (!activeWorkspace || !knowledgeBaseId) return null;
  // En kunskapsbas tillhör EN workspace. Byter användaren workspace går vi tillbaka till
  // listan direkt – innan något hämtas med den nya workspacens id och den gamla kunskapsbasen.
  if (activeWorkspace.id !== openedIn.current) return <Navigate to="/knowledge" replace />;

  return <KnowledgeBaseDetails workspace={activeWorkspace} knowledgeBaseId={knowledgeBaseId} />;
}

function KnowledgeBaseDetails({
  workspace,
  knowledgeBaseId,
}: {
  workspace: Workspace;
  knowledgeBaseId: string;
}) {
  const companyId = workspace.id;
  const key = `${companyId}/${knowledgeBaseId}`;

  const knowledgeBase = useApiData(key, () => fetchKnowledgeBase(companyId, knowledgeBaseId));
  const documents = useApiData(key, () => fetchDocuments(companyId, knowledgeBaseId));

  const backLink = (
    <Link
      to="/knowledge"
      className="mb-3 inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
    >
      <ArrowLeft className="size-3.5" /> Knowledge
    </Link>
  );

  if (knowledgeBase.status === "loading") {
    return (
      <Page>
        {backLink}
        <div role="status" aria-label="Loading knowledge base">
          <LoadingRows rows={3} />
        </div>
      </Page>
    );
  }

  if (knowledgeBase.status === "error") {
    const notFound = knowledgeBase.error instanceof ApiError && knowledgeBase.error.status === 404;
    return (
      <Page>
        {backLink}
        {notFound ? (
          <Panel>
            <EmptyState
              icon={FolderX}
              title="Knowledge base not found"
              description="It may have been removed, or it belongs to another workspace."
              action={
                <Link to="/knowledge" className={buttonVariants({ variant: "secondary" })}>
                  Back to Knowledge
                </Link>
              }
            />
          </Panel>
        ) : (
          <ErrorState
            title="Could not load the knowledge base"
            message={knowledgeErrorMessage(knowledgeBase.error, "Please try again in a moment.")}
            onRetry={() => {
              knowledgeBase.reload();
              documents.reload();
            }}
          />
        )}
      </Page>
    );
  }

  return (
    <Page>
      {backLink}
      <KnowledgeBaseContent
        workspace={workspace}
        knowledgeBase={knowledgeBase.data}
        documents={documents}
      />
    </Page>
  );
}

function KnowledgeBaseContent({
  workspace,
  knowledgeBase,
  documents,
}: {
  workspace: Workspace;
  knowledgeBase: KnowledgeBase;
  documents: ReturnType<typeof useApiData<KnowledgeDocument[]>>;
}) {
  const companyId = workspace.id;
  // Endast för visning – backend kräver Owner och svarar 403 för andra.
  const canDelete = workspace.role === "owner";

  const fileInput = useRef<HTMLInputElement>(null);
  const [upload, setUpload] = useState<{ current: number; total: number } | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<KnowledgeDocument | null>(null);
  const [deleting, setDeleting] = useState(false);

  async function handleFilesSelected(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = ""; // samma fil ska kunna väljas igen
    if (files.length === 0 || upload) return;

    let uploaded = 0;
    for (const [index, file] of files.entries()) {
      const problem = validateDocumentFile(file);
      if (problem) {
        toast.error(problem);
        continue;
      }

      setUpload({ current: index + 1, total: files.length });
      try {
        const document = await uploadDocument(companyId, knowledgeBase.id, file);
        documents.setData((current) => [document, ...current]);
        uploaded++;
      } catch (err) {
        toast.error(
          `${file.name}: ${knowledgeErrorMessage(err, "The upload failed. Please try again.")}`,
        );
      }
    }
    setUpload(null);

    if (uploaded > 0) {
      toast.success(uploaded === 1 ? "Document uploaded." : `${uploaded} documents uploaded.`);
    }
  }

  async function handleDownload(document: KnowledgeDocument) {
    setDownloadingId(document.id);
    try {
      saveBlob(await downloadDocument(companyId, knowledgeBase.id, document.id), document.fileName);
    } catch (err) {
      toast.error(knowledgeErrorMessage(err, "The download failed. Please try again."));
    } finally {
      setDownloadingId(null);
    }
  }

  async function handleConfirmDelete() {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      await deleteDocument(companyId, knowledgeBase.id, pendingDelete.id);
      documents.setData((current) => current.filter((d) => d.id !== pendingDelete.id));
      toast.success(`"${pendingDelete.fileName}" was deleted.`);
      setPendingDelete(null);
    } catch (err) {
      toast.error(knowledgeErrorMessage(err, "The document could not be deleted."));
    } finally {
      setDeleting(false);
    }
  }

  const uploadButton = (
    <Button onClick={() => fileInput.current?.click()} disabled={upload !== null}>
      <Upload />
      {upload ? `Uploading ${upload.current} of ${upload.total}…` : "Upload documents"}
    </Button>
  );

  return (
    <>
      <PageHeader
        title={knowledgeBase.name}
        {...(knowledgeBase.description ? { description: knowledgeBase.description } : {})}
        actions={uploadButton}
      />
      <input
        ref={fileInput}
        type="file"
        multiple
        hidden
        accept={ACCEPTED_DOCUMENT_EXTENSIONS.join(",")}
        onChange={(e) => void handleFilesSelected(e)}
        data-testid="document-file-input"
      />

      <div className="mt-6">
        {documents.status === "loading" && (
          <Panel flush>
            <div role="status" aria-label="Loading documents">
              <LoadingRows />
            </div>
          </Panel>
        )}

        {documents.status === "error" && (
          <ErrorState
            title="Could not load documents"
            message={knowledgeErrorMessage(documents.error, "Please try again in a moment.")}
            onRetry={documents.reload}
          />
        )}

        {documents.status === "ready" && documents.data.length === 0 && (
          <Panel>
            <EmptyState
              icon={FileText}
              title="No documents yet"
              description="Upload PDF, DOCX or TXT files, up to 25 MB each."
              action={uploadButton}
            />
          </Panel>
        )}

        {documents.status === "ready" && documents.data.length > 0 && (
          <Panel flush title="Documents" description="PDF, DOCX or TXT · up to 25 MB per file">
            <DataTable>
              <thead>
                <tr>
                  <Th>Name</Th>
                  <Th className="w-20">Type</Th>
                  <Th className="w-24 text-right">Size</Th>
                  <Th className="w-44">Uploaded</Th>
                  <Th className="w-24">
                    <span className="sr-only">Actions</span>
                  </Th>
                </tr>
              </thead>
              <tbody>
                {documents.data.map((document) => (
                  <Tr key={document.id}>
                    <Td className="max-w-0">
                      <span className="flex items-center gap-2">
                        <FileText className="size-4 shrink-0 text-subtle-foreground" />
                        <span className="truncate" title={document.fileName}>
                          {document.fileName}
                        </span>
                      </span>
                    </Td>
                    <Td>
                      <Tag>{document.fileType.toUpperCase()}</Tag>
                    </Td>
                    <Td className="num text-right text-muted-foreground">
                      {formatFileSize(document.sizeBytes)}
                    </Td>
                    <Td className="text-muted-foreground">
                      {format(new Date(document.uploadedAt), "d MMM yyyy, HH:mm")}
                    </Td>
                    <Td>
                      <div className="flex justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Download ${document.fileName}`}
                          disabled={downloadingId === document.id}
                          onClick={() => void handleDownload(document)}
                        >
                          <Download />
                        </Button>
                        {canDelete && (
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Delete ${document.fileName}`}
                            onClick={() => setPendingDelete(document)}
                          >
                            <Trash2 />
                          </Button>
                        )}
                      </div>
                    </Td>
                  </Tr>
                ))}
              </tbody>
            </DataTable>
          </Panel>
        )}
      </div>

      {canDelete && (
        <AlertDialog
          open={pendingDelete !== null}
          onOpenChange={(open) => {
            if (!open && !deleting) setPendingDelete(null);
          }}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete document?</AlertDialogTitle>
              <AlertDialogDescription>
                "{pendingDelete?.fileName}" will be permanently removed from {knowledgeBase.name}.
                This cannot be undone.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
              <AlertDialogAction
                className={buttonVariants({ variant: "destructive" })}
                disabled={deleting}
                onClick={(e) => {
                  // Stäng inte dialogen förrän borttagningen är klar.
                  e.preventDefault();
                  void handleConfirmDelete();
                }}
              >
                {deleting ? "Deleting…" : "Delete"}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </>
  );
}
