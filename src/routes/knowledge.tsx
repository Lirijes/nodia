import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { format } from "date-fns";
import { Library, Plus } from "lucide-react";

import { CreateKnowledgeBaseDialog } from "@/components/knowledge/create-knowledge-base-dialog";
import { DataTable, Td, Th, Tr } from "@/components/workspace/data";
import { EmptyState, ErrorState, LoadingRows } from "@/components/workspace/feedback";
import { Page, PageHeader, Panel } from "@/components/workspace/layout";
import { Button } from "@/components/ui/button";
import { fetchKnowledgeBases, knowledgeErrorMessage } from "@/lib/knowledge";
import { useApiData } from "@/lib/use-api-data";
import { useWorkspace } from "@/lib/workspace-context";
import type { Workspace } from "@/lib/workspaces";

export default function KnowledgePage() {
  const { activeWorkspace } = useWorkspace();
  // RequireWorkspace garanterar en aktiv workspace; skyddet här är bara för typerna.
  if (!activeWorkspace) return null;
  return <KnowledgeBaseList workspace={activeWorkspace} />;
}

function KnowledgeBaseList({ workspace }: { workspace: Workspace }) {
  const navigate = useNavigate();
  const [createOpen, setCreateOpen] = useState(false);
  const knowledgeBases = useApiData(workspace.id, () => fetchKnowledgeBases(workspace.id));

  const newButton = (
    <Button onClick={() => setCreateOpen(true)}>
      <Plus /> New knowledge base
    </Button>
  );

  return (
    <Page>
      {/* Knappen ligger ALLTID här – även under laddning, vid fel och i tomt läge – så att
          den aldrig flyttas (då skulle en öppen dialog tappa sin knapp och stängas). */}
      <PageHeader
        eyebrow="Nodia"
        title="Knowledge"
        description="Collect and manage your company's documents in knowledge bases."
        actions={newButton}
      />

      <div className="mt-6">
        {knowledgeBases.status === "loading" && (
          <Panel flush>
            <div role="status" aria-label="Loading knowledge bases">
              <LoadingRows />
            </div>
          </Panel>
        )}

        {knowledgeBases.status === "error" && (
          <ErrorState
            title="Could not load knowledge bases"
            message={knowledgeErrorMessage(knowledgeBases.error, "Please try again in a moment.")}
            onRetry={knowledgeBases.reload}
          />
        )}

        {knowledgeBases.status === "ready" && knowledgeBases.data.length === 0 && (
          <Panel>
            <EmptyState
              icon={Library}
              title="No knowledge bases yet"
              description="Use “New knowledge base” to start collecting your company's documents."
            />
          </Panel>
        )}

        {knowledgeBases.status === "ready" && knowledgeBases.data.length > 0 && (
          <Panel flush>
            <DataTable>
              <thead>
                <tr>
                  <Th>Name</Th>
                  <Th className="w-32 text-right">Documents</Th>
                  <Th className="w-40">Created</Th>
                </tr>
              </thead>
              <tbody>
                {knowledgeBases.data.map((kb) => (
                  <Tr key={kb.id} interactive onClick={() => navigate(`/knowledge/${kb.id}`)}>
                    <Td className="max-w-0">
                      <Link
                        to={`/knowledge/${kb.id}`}
                        className="block truncate font-medium text-foreground hover:underline"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {kb.name}
                      </Link>
                      {kb.description && (
                        <p className="truncate text-xs text-muted-foreground">{kb.description}</p>
                      )}
                    </Td>
                    <Td className="num text-right">{kb.documentCount}</Td>
                    <Td className="text-muted-foreground">
                      {format(new Date(kb.createdAt), "d MMM yyyy")}
                    </Td>
                  </Tr>
                ))}
              </tbody>
            </DataTable>
          </Panel>
        )}
      </div>

      <CreateKnowledgeBaseDialog
        companyId={workspace.id}
        open={createOpen}
        onOpenChange={setCreateOpen}
        onCreated={(kb) => {
          setCreateOpen(false);
          navigate(`/knowledge/${kb.id}`);
        }}
      />
    </Page>
  );
}
