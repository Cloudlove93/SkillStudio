// @vitest-environment jsdom

import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { DOCUMENT_CONTENT_QUALITY_ERROR } from '@educlaw/shared';
import { WorkspaceInspectorProvider } from './WorkspaceInspectorProvider';

const api = vi.hoisted(() => ({
  generatePackageStream: vi.fn(),
}));

vi.mock('../../api/lite-api', () => ({ liteApi: api }));
vi.mock('./InspectorPortal', () => ({
  InspectorPortal: ({ children }: { children: ReactNode }) => children,
}));

import { DocumentSkillCreationPanel } from './DocumentSkillCreationPanel';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

function textFile(name: string, content: string) {
  return Object.assign(new File([content], name, { type: 'text/markdown' }), {
    text: async () => content,
  });
}

function setInputFile(input: HTMLInputElement, file: File) {
  Object.defineProperty(input, 'files', {
    configurable: true,
    value: [file],
  });
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.clearAllMocks();
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

async function renderPanel(
  onGenerated = vi.fn(),
  initialDocuments: Array<{ name: string; content: string }> = [],
  initialInstruction = '',
  initialFiles: File[] = [],
) {
  await act(async () =>
    root.render(
      <MemoryRouter>
        <WorkspaceInspectorProvider>
          <DocumentSkillCreationPanel
            token="test-token"
            onGenerated={onGenerated}
            initialDocuments={initialDocuments}
            initialFiles={initialFiles}
            initialInstruction={initialInstruction}
          />
        </WorkspaceInspectorProvider>
      </MemoryRouter>,
    ),
  );
  return onGenerated;
}

it('maps home materials and text into the original document generation form', async () => {
  await renderPanel(vi.fn(), [], '重点提炼分层提问步骤', [
    textFile('课堂观察.md', '完整的课堂观察和教学改进建议'),
  ]);

  expect(container.textContent).toContain('已添加 1 份文档');
  expect(
    container.querySelector<HTMLButtonElement>('.skill-primary-button')
      ?.disabled,
  ).toBe(false);
  expect(container.textContent).toContain('课堂观察.md');
  expect(
    container.querySelector<HTMLTextAreaElement>(
      'textarea[name="document-generation-instruction"]',
    )?.value,
  ).toBe('重点提炼分层提问步骤');

  await act(async () =>
    container
      .querySelector<HTMLButtonElement>('.skill-primary-button')!
      .click(),
  );
  expect(api.generatePackageStream).toHaveBeenCalledOnce();
  expect(api.generatePackageStream.mock.calls[0]?.[1]).toBe(
    '重点提炼分层提问步骤',
  );
  expect(api.generatePackageStream.mock.calls[0]?.[3]).toEqual([
    { name: '课堂观察.md', content: '完整的课堂观察和教学改进建议' },
  ]);
});

it('rejects a meaningless document immediately without starting generation', async () => {
  const onGenerated = await renderPanel();
  const input = container.querySelector<HTMLInputElement>(
    'input[name="skill-source-documents"]',
  )!;

  await act(async () =>
    setInputFile(input, textFile('a.md', '68fjjfy4mi夫57')),
  );

  expect(container.textContent).toContain(
    'a.md：' + DOCUMENT_CONTENT_QUALITY_ERROR,
  );
  expect(
    container.querySelector<HTMLButtonElement>('.skill-primary-button')
      ?.disabled,
  ).toBe(true);
  expect(api.generatePackageStream).not.toHaveBeenCalled();
  expect(onGenerated).not.toHaveBeenCalled();
});

it('keeps meaningful documents eligible for normal generation', async () => {
  api.generatePackageStream.mockImplementation(
    async (
      _token: string,
      _instruction: string,
      _model: undefined,
      _documents: unknown[],
      onEvent: (event: {
        event: string;
        data: Record<string, unknown>;
      }) => void,
    ) => {
      onEvent({
        event: 'done',
        data: { id: 'package-1', name: '函数作业设计' },
      });
      onEvent({ event: 'stream_end', data: { ok: true } });
    },
  );
  const onGenerated = await renderPanel();
  const input = container.querySelector<HTMLInputElement>(
    'input[name="skill-source-documents"]',
  )!;

  await act(async () =>
    setInputFile(
      input,
      textFile('lesson.md', '设计一份函数作业并说明评价标准'),
    ),
  );

  const generateButton = container.querySelector<HTMLButtonElement>(
    '.skill-primary-button',
  )!;
  expect(container.textContent).toContain('已添加 1 份文档');
  expect(generateButton.disabled).toBe(false);

  await act(async () => generateButton.click());

  expect(api.generatePackageStream).toHaveBeenCalledOnce();
  expect(onGenerated).toHaveBeenCalledOnce();
});
