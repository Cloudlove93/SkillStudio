import type { SkillWorkspaceView } from './skill-workspace-state';

const VIEWS = new Set<SkillWorkspaceView>([
  'home',
  'my-skills',
  'create',
  'repository',
  'overview',
  'debug',
  'run',
  'test',
  'arena',
  'optimize',
  'versions',
  'settings',
  'report',
  'agents',
  'workflow',
]);
const SKILL_KEY_PATTERN = /^[1-9]\d*:[1-9]\d*$/;

export function readSkillConversationId(search: string): string | null {
  const value = new URLSearchParams(search).get('conversation') ?? '';
  return /^[1-9]\d*$/.test(value) ? value : null;
}

export function readGuidedDraftId(search: string): string | null {
  const params = new URLSearchParams(search);
  const id = params.get('draft') ?? '';
  return params.get('view') === 'create' && /^[1-9]\d*$/.test(id) ? id : null;
}

export function writeSkillConversationSearch(
  search: string,
  conversationId: string | null,
): string {
  const params = new URLSearchParams(search);
  if (conversationId) params.set('conversation', conversationId);
  else params.delete('conversation');
  return params.size ? `?${params.toString()}` : '';
}

export interface SkillWorkspaceUrlState {
  view: SkillWorkspaceView;
  skillKey: string | null;
  repositoryQuery: string;
  guidedDraftId?: string;
}

export function parseSkillWorkspaceSearch(
  search: string,
): SkillWorkspaceUrlState {
  const params = new URLSearchParams(
    search.startsWith('?') ? search.slice(1) : search,
  );
  const rawView = params.get('view');
  const view =
    rawView && VIEWS.has(rawView as SkillWorkspaceView)
      ? (rawView as SkillWorkspaceView)
      : 'home';
  const rawSkillKey = params.get('skill')?.trim() ?? '';
  const repositoryQuery = (params.get('q') ?? '').trim().slice(0, 120);
  return {
    view,
    skillKey: SKILL_KEY_PATTERN.test(rawSkillKey) ? rawSkillKey : null,
    repositoryQuery,
  };
}

export function writeSkillWorkspaceSearch(
  search: string,
  state: SkillWorkspaceUrlState,
) {
  const params = new URLSearchParams(
    search.startsWith('?') ? search.slice(1) : search,
  );
  params.set('view', state.view);
  if (state.skillKey) params.set('skill', state.skillKey);
  else params.delete('skill');
  if (state.repositoryQuery)
    params.set('q', state.repositoryQuery.slice(0, 120));
  else params.delete('q');
  if (state.view === 'create' && state.guidedDraftId)
    params.set('draft', state.guidedDraftId);
  else params.delete('draft');
  const next = params.toString();
  return next ? `?${next}` : '';
}
