import { describe, expect, it, vi } from 'vitest';
import type {
  GuidedCreationSession,
  GuidedCreationSessionDetail,
} from '@educlaw/shared';
import {
  findLatestGuidedCreationForSkill,
  loadGuidedCreationHistory,
} from './guided-creation-history';

function summary(
  overrides: Partial<GuidedCreationSession> = {},
): GuidedCreationSession {
  return {
    id: '12',
    display_name: '课堂观察 Skill',
    deleted_at: null,
    status: 'completed',
    model: null,
    creation_source: 'conversation',
    documents: [],
    draft: {},
    field_states: {} as GuidedCreationSession['field_states'],
    flow_version: 3,
    confirmed_stages: [],
    next_stage: null,
    confirmation: null,
    revision_no: 1,
    package_id: '7',
    skill_id: '11',
    skill_version_id: '13',
    error: null,
    created_at: '2026-11-10T00:00:00Z',
    updated_at: '2026-11-10T00:00:00Z',
    completed_at: '2026-11-10T00:00:00Z',
    ...overrides,
  };
}

describe('loadGuidedCreationHistory', () => {
  it('loads a real persisted creation session by its positive session id', async () => {
    const detail = { ...summary(), messages: [] } as GuidedCreationSessionDetail;
    const loadDetail = vi.fn().mockResolvedValue(detail);

    await expect(loadGuidedCreationHistory(summary(), loadDetail)).resolves.toBe(
      detail,
    );
    expect(loadDetail).toHaveBeenCalledWith({ session_id: '12' });
  });

  it('shows a legacy asset summary without calling the session detail API', async () => {
    const legacy = summary({
      id: 'legacy:7:11',
      history_kind: 'legacy_asset',
      history_available: false,
    });
    const loadDetail = vi.fn();

    await expect(loadGuidedCreationHistory(legacy, loadDetail)).resolves.toEqual({
      ...legacy,
      history_kind: 'legacy_asset',
      history_available: false,
      messages: [],
    });
    expect(loadDetail).not.toHaveBeenCalled();
  });
});

describe('findLatestGuidedCreationForSkill', () => {
  it('selects the newest matching creation record without confusing ids', () => {
    const older = summary({
      id: '10',
      updated_at: '2026-11-09T00:00:00Z',
      package_id: '7',
      skill_id: '11',
    });
    const newer = summary({
      id: '12',
      updated_at: '2026-11-10T00:00:00Z',
      package_id: '7',
      skill_id: '11',
    });

    expect(
      findLatestGuidedCreationForSkill([older, newer], '7', '11'),
    ).toBe(newer);
    expect(findLatestGuidedCreationForSkill([older], '8', '11')).toBeNull();
  });
});
