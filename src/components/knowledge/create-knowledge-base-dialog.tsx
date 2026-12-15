import { useRef, useState, type FormEvent } from "react";

import { FormError } from "@/components/workspace/auth-layout";
import { Field } from "@/components/workspace/layout";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  createKnowledgeBase,
  knowledgeErrorMessage,
  KNOWLEDGE_BASE_DESCRIPTION_MAX_LENGTH,
  KNOWLEDGE_BASE_NAME_MAX_LENGTH,
  type KnowledgeBase,
} from "@/lib/knowledge";

/** Dialog för att skapa en kunskapsbas i den aktiva workspacen. */
export function CreateKnowledgeBaseDialog({
  companyId,
  open,
  onOpenChange,
  onCreated,
}: {
  companyId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (knowledgeBase: KnowledgeBase) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>New knowledge base</DialogTitle>
          <DialogDescription>
            A knowledge base collects related documents, for example policies or contracts.
          </DialogDescription>
        </DialogHeader>
        {/* Monteras om varje gång dialogen öppnas, så formuläret alltid börjar tomt. */}
        {open && <CreateKnowledgeBaseForm companyId={companyId} onCreated={onCreated} />}
      </DialogContent>
    </Dialog>
  );
}

function CreateKnowledgeBaseForm({
  companyId,
  onCreated,
}: {
  companyId: string;
  onCreated: (knowledgeBase: KnowledgeBase) => void;
}) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  // Ref i stället för bara state: stoppar även ett andra klick/Enter innan omrendering.
  const inFlight = useRef(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current) return;

    const trimmedName = name.trim();
    if (trimmedName.length === 0 || trimmedName.length > KNOWLEDGE_BASE_NAME_MAX_LENGTH) {
      setError(`Enter a name between 1 and ${KNOWLEDGE_BASE_NAME_MAX_LENGTH} characters.`);
      return;
    }
    if (description.trim().length > KNOWLEDGE_BASE_DESCRIPTION_MAX_LENGTH) {
      setError(
        `The description can be at most ${KNOWLEDGE_BASE_DESCRIPTION_MAX_LENGTH} characters.`,
      );
      return;
    }

    inFlight.current = true;
    setSubmitting(true);
    setError(null);
    try {
      onCreated(await createKnowledgeBase(companyId, { name: trimmedName, description }));
    } catch (err) {
      setError(
        knowledgeErrorMessage(err, "Could not create the knowledge base. Please try again."),
      );
    } finally {
      inFlight.current = false;
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="grid gap-4" noValidate>
      <Field label="Name" htmlFor="knowledge-base-name">
        <Input
          id="knowledge-base-name"
          autoFocus
          autoComplete="off"
          maxLength={KNOWLEDGE_BASE_NAME_MAX_LENGTH}
          value={name}
          onChange={(e) => setName(e.target.value)}
          disabled={submitting}
        />
      </Field>
      <Field
        label="Description"
        htmlFor="knowledge-base-description"
        hint={`Optional · ${description.length}/${KNOWLEDGE_BASE_DESCRIPTION_MAX_LENGTH}`}
      >
        <Textarea
          id="knowledge-base-description"
          rows={3}
          maxLength={KNOWLEDGE_BASE_DESCRIPTION_MAX_LENGTH}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          disabled={submitting}
        />
      </Field>
      <FormError message={error} />
      <Button type="submit" disabled={submitting}>
        {submitting ? "Creating…" : "Create knowledge base"}
      </Button>
    </form>
  );
}
