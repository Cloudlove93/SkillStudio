import { beforeEach, describe, expect, it, vi } from 'vitest';

const queryMock = vi.hoisted(() => vi.fn());

vi.mock('./db.js', () => ({ query: queryMock }));

import { recordDocumentGenerationHistory } from './generation-history-service.js';

describe('document generation history', () => {
  beforeEach(() =>
    queryMock.mockReset().mockResolvedValue({ rows: [], rowCount: 1 }),
  );

  it('persists the generated Skill name, instruction and readable documents', async () => {
    await recordDocumentGenerationHistory({
      userId: 'teacher-1',
      packageId: '31',
      displayName: '函数分层作业',
      instruction: '面向初二教师',
      documents: [
        {
          name: ' 教学设计.md ',
          content: ' 函数分层作业的完整教学设计 ',
          mime_type: 'text/markdown',
        },
      ],
    });

    expect(queryMock).toHaveBeenCalledOnce();
    expect(String(queryMock.mock.calls[0]?.[0])).toContain(
      "'completed', 'guided', 'document'",
    );
    expect(queryMock.mock.calls[0]?.[1]).toEqual([
      'teacher-1',
      '函数分层作业',
      JSON.stringify([
        {
          name: '教学设计.md',
          content: '函数分层作业的完整教学设计',
          mime_type: 'text/markdown',
        },
      ]),
      '面向初二教师',
      '31',
    ]);
  });
});
