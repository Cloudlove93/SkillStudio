import type {
  GuidedEducationDimension,
  GuidedEducationDraft,
  PackageSkill,
  SkillFileChange,
  SkillFileDiff,
} from '../index.js';

export const ADAPTIVE_CREATION_ACTION = 'creation.adaptive';

export const GUIDED_EDUCATION_LABELS = {
  educational_goal: '教育目标',
  audience_context: '对象与情境',
  input_evidence: '输入与依据',
  teaching_strategy: '教育策略',
  action_adaptation: '行动与调整',
  boundaries_responsibility: '边界与责任',
  completion_evidence: '完成与证据',
} satisfies Record<GuidedEducationDimension, string>;

export interface AdaptiveMaterial {
  name: string;
  content: string;
  location?: string;
  uploadId?: string;
}

export interface AdaptiveEvidence extends AdaptiveMaterial {
  id: string;
  kind: 'teacher' | 'material';
}

export type AdaptiveCandidateStatus =
  | 'pending'
  | 'accepted'
  | 'deferred'
  | 'rejected'
  | 'local_only';

export interface AdaptiveCandidate {
  id: string;
  rule: string;
  sourceId: string;
  quote: string;
  status: AdaptiveCandidateStatus;
  conflictsWith?: string[];
  decisions?: {
    status: Exclude<AdaptiveCandidateStatus, 'pending'>;
    actorId: string;
    revision: number;
    at: string;
  }[];
}

export interface AdaptiveCreationQuestion {
  dimension: GuidedEducationDimension;
  impact: 'deliverable' | 'base_version' | 'execution_rule';
  text: string;
  options?: {
    sourceId: string;
    quote: string;
    rule?: string;
    candidateId?: string;
  }[];
}

export interface AdaptiveFileEdit {
  path: string;
  content: string;
}
export interface AdaptiveFileConflict {
  path: string;
  base: string;
  teacher: string;
  proposed: string;
  purpose?: string;
}

export interface AdaptiveCreationSession {
  id: string;
  workspaceId?: string;
  artifactName?: string;
  revision: number;
  goal: string;
  evidence: AdaptiveEvidence[];
  candidates: AdaptiveCandidate[];
  educationDraft?: GuidedEducationDraft;
  educationThrough?: string;
  educationWithdrawn?: GuidedEducationDimension[];
  creationQuestion?: AdaptiveCreationQuestion | null;
  executionRuleDecisions?: {
    question: AdaptiveCreationQuestion;
    candidateId: string;
    rule: string;
  }[];
  analysisPending?: boolean;
  analysisError?: string | null;
  generating: boolean;
  previewRequests?: {
    id: string;
    revision: number;
    allowPending: boolean;
    previewHash?: string;
  }[];
  authority?: 'checklist' | 'raw_draft';
  archivedManuscripts?: {
    name: string;
    skillMd: string;
    hash: string;
    fileDiffs?: SkillFileDiff[];
  }[];
  mergeBase?: {
    rules: string[];
    retainManuscript: boolean;
    managedRules?: { id: string; rule: string }[];
    generatedFiles?: SkillFileChange[];
  };
  bundleMerge?: {
    previewHash: string;
    conflicts: AdaptiveFileConflict[];
    changes: SkillFileChange[];
    generatedFiles: SkillFileChange[];
  };
  adaptation?: {
    base: AdaptiveRepositoryBase | AdaptiveZipBase;
    paths: string[];
    target: 'new-package' | 'original-package';
  };
  zipBaseUpload?: AdaptiveZipBaseUpload;
  preview: {
    name: string;
    skillMd: string;
    hash: string;
    stale: boolean;
    fileChanges?: SkillFileChange[];
    fileDiffs?: SkillFileDiff[];
  } | null;
  saved: { packageId: string; skillVersionId: string } | null;
}

export interface AdaptiveBaseSelection {
  packageId: string;
  skillVersionId: string;
}

export interface AdaptiveRepositoryBase extends AdaptiveBaseSelection {
  source?: 'repository';
  skillId: string;
  skillVersionNumber: number;
  expectedPackageVersionId: string;
  skill: PackageSkill;
}

export interface AdaptiveZipBase {
  source: 'zip';
  uploadId: string;
  fileName: string;
  skill: PackageSkill;
}

export interface AdaptiveZipBaseUpload {
  id: string;
  fileName: string;
  skills: PackageSkill[];
}

export interface AdaptiveArtifactList {
  id: string;
  revision: number;
  artifacts: { id: string; revision: number; name: string; saved: boolean }[];
}

export interface AdaptiveShareMaterials {
  revision: number;
  evidenceIds: string[];
  targets: { artifactId: string; revision: number }[];
}

export type AdaptiveCreationChange =
  | {
      type: 'turn';
      revision: number;
      instruction: string;
      materials: AdaptiveMaterial[];
    }
  | {
      type: 'adopt' | 'defer' | 'reject' | 'localOnly';
      revision: number;
      candidateId: string;
      replaceConflicts?: boolean;
    }
  | { type: 'editRule'; revision: number; candidateId: string; rule: string }
  | { type: 'addRule'; revision: number; rule: string }
  | { type: 'retryAnalysis'; revision: number }
  | {
      type: 'preview';
      revision: number;
      allowPending: boolean;
      requestId?: string;
    }
  | { type: 'cancelPreview'; revision: number }
  | {
      type: 'edit';
      revision: number;
      skillMd: string;
      files?: AdaptiveFileEdit[];
      checkedHash?: string;
    }
  | {
      type: 'resolveBundleMerge';
      revision: number;
      previewHash: string;
      files: AdaptiveFileEdit[];
    }
  | { type: 'author'; revision: number; name: string; skillMd: string }
  | { type: 'chooseChecklist'; revision: number; previewHash: string }
  | { type: 'selectBase'; revision: number; selection: AdaptiveBaseSelection }
  | {
      type: 'selectZipBase';
      revision: number;
      uploadId: string;
      skillId: string;
    }
  | {
      type: 'adaptationScope';
      revision: number;
      paths: string[];
      target: 'new-package' | 'original-package';
    }
  | { type: 'save'; revision: number; previewHash: string };

export type AdaptiveCreationRequest =
  | { type: 'capability' }
  | { type: 'start' }
  | { type: 'get'; sessionId: string }
  | { type: 'listArtifacts'; sessionId: string }
  | { type: 'addArtifact'; sessionId: string; name: string }
  | { type: 'shareEvidence'; sessionId: string; share: AdaptiveShareMaterials }
  | { type: 'change'; sessionId: string; change: AdaptiveCreationChange };

/** A checked execution choice remains valid only while its adopted rule is current. */
export function getAdaptiveExecutionQuestion(session: AdaptiveCreationSession) {
  if (session.creationQuestion?.impact === 'execution_rule')
    return session.creationQuestion;
  return session.executionRuleDecisions?.find(
    ({ candidateId, rule }) =>
      !session.candidates.some(
        (candidate) =>
          candidate.id === candidateId &&
          candidate.status === 'accepted' &&
          candidate.rule === rule,
      ),
  )?.question;
}
