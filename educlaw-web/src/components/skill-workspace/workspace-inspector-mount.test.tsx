// @vitest-environment jsdom

import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MultimodalSkillCreationPanel } from './MultimodalSkillCreationPanel';
import { WorkspaceInspector } from './WorkspaceInspector';
import {
  useWorkspaceInspector,
  WorkspaceInspectorProvider,
} from './WorkspaceInspectorProvider';
import type { InspectorDescriptor } from './workspace-inspector-state';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let openInspector: ((descriptor: InspectorDescriptor) => void) | null = null;

function InspectorTestController() {
  const inspector = useWorkspaceInspector();

  useEffect(() => {
    openInspector = inspector.openInspector;
    return () => {
      openInspector = null;
    };
  }, [inspector.openInspector]);

  return null;
}

function setInputValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    'value',
  )?.set;
  setter?.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

describe('workspace inspector mount stability', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    localStorage.clear();
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
  });

  it('uses the intended default inspector width when no preference is stored', async () => {
    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={['/skills']}>
          <WorkspaceInspectorProvider>
            <WorkspaceInspector
              defaultDescriptor={{
                owner: 'skill',
                view: 'summary',
                title: 'Current Skill',
              }}
            />
          </WorkspaceInspectorProvider>
        </MemoryRouter>,
      );
    });

    const inspector = container.querySelector<HTMLElement>('.workspace-inspector');
    expect(inspector?.style.getPropertyValue('--workspace-inspector-width')).toBe(
      '384px',
    );
  });

  it('keeps multimodal form state mounted while inspector views change', async () => {
    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={['/skills']}>
          <WorkspaceInspectorProvider>
            <MultimodalSkillCreationPanel token="test-token" />
            <WorkspaceInspector
              defaultDescriptor={{
                owner: 'multimodal',
                view: 'multimodal-progress',
                title: 'Processing status',
              }}
            />
            <InspectorTestController />
          </WorkspaceInspectorProvider>
        </MemoryRouter>,
      );
    });

    const taskName = container.querySelector<HTMLInputElement>(
      'input[name="multimodal-task-name"]',
    );
    expect(taskName).not.toBeNull();

    await act(async () => {
      setInputValue(taskName!, 'lesson distillation');
    });
    expect(taskName!.value).toBe('lesson distillation');

    await act(async () => {
      openInspector?.({
        owner: 'multimodal',
        view: 'multimodal-progress',
        title: 'Processing status',
      });
    });
    await act(async () => {
      openInspector?.({
        owner: 'multimodal',
        view: 'multimodal-diagnostics',
        title: 'Diagnostics',
      });
    });

    const taskNameAfterSwitch = container.querySelector<HTMLInputElement>(
      'input[name="multimodal-task-name"]',
    );
    expect(taskNameAfterSwitch).toBe(taskName);
    expect(taskNameAfterSwitch?.value).toBe('lesson distillation');
    expect(taskNameAfterSwitch?.isConnected).toBe(true);
  });

  it('does not render the removed Skill mode switch launcher', async () => {
    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={['/skills']}>
          <WorkspaceInspectorProvider>
            <WorkspaceInspector
              defaultDescriptor={{
                owner: 'skill',
                view: 'summary',
                title: 'Current Skill',
              }}
            />
          </WorkspaceInspectorProvider>
        </MemoryRouter>,
      );
    });

    expect(container.querySelector('[aria-label*="功能切换"]')).toBeNull();
  });
});
