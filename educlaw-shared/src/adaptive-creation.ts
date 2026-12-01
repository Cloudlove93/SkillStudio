export const ADAPTIVE_CREATION_ACTION = 'creation.adaptive';

export interface AdaptiveMaterial {
  name: string;
  content: string;
  location?: string;
}

export interface AdaptiveEvidence extends AdaptiveMaterial {
  id: string;
  kind: 'teacher' | 'material';
}

export interface AdaptiveCandidate {
  id: string;
  rule: string;
  sourceId: string;
  quote: string;
  status: 'pending' | 'accepted' | 'deferred';
}

export interface AdaptiveCreationSession {
  id: string;
  revision: number;
  goal: string;
  evidence: AdaptiveEvidence[];
  candidates: AdaptiveCandidate[];
  analysisPending?: boolean;
  analysisError?: string | null;
  generating: boolean;
  preview: {
    name: string;
    skillMd: string;
    hash: string;
    stale: boolean;
  } | null;
  saved: { packageId: string; skillVersionId: string } | null;
}

export type AdaptiveCreationChange =
  | {
      type: 'turn';
      revision: number;
      instruction: string;
      materials: AdaptiveMaterial[];
    }
  | { type: 'adopt' | 'defer'; revision: number; candidateId: string }
  | { type: 'retryAnalysis'; revision: number }
  | { type: 'preview'; revision: number; allowPending: boolean }
  | { type: 'cancelPreview'; revision: number }
  | { type: 'edit'; revision: number; skillMd: string }
  | { type: 'save'; revision: number; previewHash: string };

export type AdaptiveCreationRequest =
  | { type: 'capability' }
  | { type: 'start' }
  | { type: 'get'; sessionId: string }
  | { type: 'change'; sessionId: string; change: AdaptiveCreationChange };
