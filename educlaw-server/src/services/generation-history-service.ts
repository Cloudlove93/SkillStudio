import type { GuidedCreationDocument } from '@educlaw/shared';
import { query } from './db.js';

type DocumentGenerationHistoryInput = {
  userId: string;
  packageId: string | number;
  displayName: string;
  instruction: string;
  documents: Array<{ name: string; content: string; mime_type?: string }>;
};

function normalizeDocuments(
  documents: DocumentGenerationHistoryInput['documents'],
): GuidedCreationDocument[] {
  return documents
    .filter(
      (document) =>
        typeof document.name === 'string' &&
        document.name.trim() &&
        typeof document.content === 'string' &&
        document.content.trim(),
    )
    .map((document) => ({
      name: document.name.trim().slice(0, 200),
      content: document.content.trim(),
      ...(document.mime_type?.trim()
        ? { mime_type: document.mime_type.trim().slice(0, 100) }
        : {}),
    }));
}

/**
 * Persist document-generation inputs beside guided creation sessions so the
 * sidebar can replay how a generated Skill was produced after a refresh.
 */
export async function recordDocumentGenerationHistory(
  input: DocumentGenerationHistoryInput,
): Promise<void> {
  const displayName =
    input.displayName.trim().slice(0, 200) || '文档生成 Skill';
  const documents = normalizeDocuments(input.documents);
  await query(
    `insert into skill_guided_creation_sessions (
       user_id, status, creation_mode, creation_source, display_name,
       documents_json, structured_fields_json, generation_instruction,
       flow_version, package_id, completed_at, updated_at
     ) values (
       $1, 'completed', 'guided', 'document', $2,
       $3::jsonb, '{}'::jsonb, $4, 3, $5, now(), now()
     )
     on conflict do nothing`,
    [
      input.userId,
      displayName,
      JSON.stringify(documents),
      input.instruction.trim(),
      input.packageId,
    ],
  );
}
