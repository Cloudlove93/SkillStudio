import type {
  GuidedCreationSession,
  GuidedCreationSessionDetail,
} from '@educlaw/shared';

type LoadGuidedCreationDetail = (payload: {
  session_id: string;
}) => Promise<GuidedCreationSessionDetail>;

export function findLatestGuidedCreationForSkill(
  sessions: GuidedCreationSession[],
  packageId: string,
  skillId: string,
): GuidedCreationSession | null {
  return (
    sessions
      .filter(
        (session) =>
          session.package_id === packageId && session.skill_id === skillId,
      )
      .sort(
        (a, b) =>
          new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime(),
      )[0] ?? null
  );
}

export async function loadGuidedCreationHistory(
  summary: GuidedCreationSession,
  loadDetail: LoadGuidedCreationDetail,
): Promise<GuidedCreationSessionDetail> {
  if (
    summary.history_kind === 'legacy_asset' ||
    summary.history_available === false
  ) {
    return {
      ...summary,
      history_kind: 'legacy_asset',
      history_available: false,
      messages: [],
    };
  }

  return loadDetail({ session_id: summary.id });
}
