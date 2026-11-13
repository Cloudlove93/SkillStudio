// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SkillCreationHome } from './SkillCreationHome';

(
  globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}

globalThis.ResizeObserver = ResizeObserverMock;

describe('SkillCreationHome', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
  });

  function renderHome(
    overrides: Partial<Parameters<typeof SkillCreationHome>[0]> = {},
  ) {
    const props = {
      documents: [],
      busy: false,
      onSend: vi.fn(),
      onFiles: vi.fn(),
      onRemoveDocument: vi.fn(),
      onOpenMultimodal: vi.fn(),
      onOpenManual: vi.fn(),
      onOpenRepository: vi.fn(),
      ...overrides,
    };
    act(() => root.render(<SkillCreationHome {...props} />));
    return props;
  }

  it('starts the existing guided conversation from the hero composer', () => {
    const props = renderHome();
    const textarea = container.querySelector('textarea')!;
    const send = container.querySelector<HTMLButtonElement>(
      'button[aria-label="开始对话共创"]',
    )!;

    act(() => {
      const setter = Object.getOwnPropertyDescriptor(
        HTMLTextAreaElement.prototype,
        'value',
      )?.set;
      setter?.call(textarea, '  帮我设计一个分层教学 Skill  ');
      textarea.dispatchEvent(new Event('input', { bubbles: true }));
    });
    act(() => send.click());

    expect(props.onSend).toHaveBeenCalledWith('帮我设计一个分层教学 Skill');
  });

  it('keeps the submitted text available until the parent completes the run', () => {
    renderHome({ busy: false });
    const textarea = container.querySelector('textarea')!;
    const send = container.querySelector<HTMLButtonElement>('.skill-home-send')!;

    act(() => {
      const setter = Object.getOwnPropertyDescriptor(
        HTMLTextAreaElement.prototype,
        'value',
      )?.set;
      setter?.call(textarea, 'preserve this request');
      textarea.dispatchEvent(new Event('input', { bubbles: true }));
      send.click();
    });

    expect(textarea.value).toBe('preserve this request');
  });

  it('routes each guidance level through its existing entry point', () => {
    const props = renderHome({
      onOpenDocument: vi.fn(),
      onOpenImport: vi.fn(),
    });
    const trigger = container.querySelector<HTMLButtonElement>(
      'button[aria-label="选择引导方式"]',
    )!;

    const openAndRun = (steps: number, actionLabel: string) => {
      act(() => trigger.click());
      const slider = document.querySelector<HTMLElement>('[role="slider"]')!;
      for (let i = 0; i < steps; i += 1) {
        act(() =>
          slider.dispatchEvent(
            new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }),
          ),
        );
      }
      const action = document.querySelector<HTMLButtonElement>(
        `button[aria-label="${actionLabel}"]`,
      )!;
      act(() => action.click());
    };

    openAndRun(0, '进入对话');
    expect(document.activeElement).toBe(container.querySelector('textarea'));
    openAndRun(1, '打开实录蒸馏');
    openAndRun(1, '打开文档生成');
    openAndRun(1, '打开结构视图');
    openAndRun(1, '选择已有 Skill');

    expect(props.onOpenMultimodal).toHaveBeenCalledTimes(1);
    expect(props.onOpenDocument).toHaveBeenCalledTimes(1);
    expect(props.onOpenManual).toHaveBeenCalledTimes(1);
    expect(props.onOpenRepository).toHaveBeenCalledOnce();
    expect(props.onSend).not.toHaveBeenCalled();
    act(() =>
      container
        .querySelector<HTMLButtonElement>('.skill-home-import-link')!
        .click(),
    );
    expect(props.onOpenImport).toHaveBeenCalledOnce();
  });

  it('selects the five state cards by click and keeps the draggable selection keyboard accessible', () => {
    renderHome();
    const meta = container.querySelector('.skill-home-composer-meta')!;
    const trigger = container.querySelector<HTMLButtonElement>(
      'button[aria-label="选择引导方式"]',
    )!;
    expect(meta.contains(trigger)).toBe(true);
    expect(
      meta.contains(container.querySelector('button[aria-label="进入对话"]')),
    ).toBe(true);
    expect(container.textContent).not.toContain('默认方式');
    act(() => trigger.click());
    const popup = document.querySelector('[data-slot="popover-content"]')!;
    expect(popup.textContent).toContain('从对话中梳理经验与判断');
    const cards = popup.querySelectorAll<HTMLButtonElement>(
      'button[aria-pressed]',
    );
    expect(cards).toHaveLength(5);
    expect(Array.from(cards, (card) => card.textContent)).toEqual([
      '认知态',
      '行为态',
      '文本态',
      '结构态',
      '规格态',
    ]);
    expect(cards[0].getAttribute('aria-pressed')).toBe('true');
    const slider = popup.querySelector<HTMLElement>('[role="slider"]')!;
    expect(slider.getAttribute('aria-valuenow')).toBe('0');
    act(() => cards[2].click());
    expect(slider.getAttribute('aria-valuenow')).toBe('2');
    expect(slider.getAttribute('aria-valuetext')).toBe('文本态 · 材料提炼');
    expect(cards[2].getAttribute('aria-pressed')).toBe('true');
    expect(popup.textContent).toContain('从已有材料中提炼流程');
    expect(document.activeElement?.getAttribute('aria-label')).toBe(
      '添加你的参考材料',
    );
    act(() =>
      document.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
      ),
    );
    act(() => trigger.click());
    const keyboardSlider =
      document.querySelector<HTMLElement>('[role="slider"]')!;
    act(() =>
      keyboardSlider.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'End', bubbles: true }),
      ),
    );
    expect(keyboardSlider.getAttribute('aria-valuenow')).toBe('4');
    act(() =>
      keyboardSlider.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }),
      ),
    );
    expect(keyboardSlider.getAttribute('aria-valuenow')).toBe('3');
    act(() =>
      keyboardSlider.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Home', bubbles: true }),
      ),
    );
    expect(keyboardSlider.getAttribute('aria-valuenow')).toBe('0');
  });

  it('keeps attached document removal available on the landing page', () => {
    const onRemoveDocument = vi.fn();
    renderHome({
      documents: [{ name: '课堂反思.md', content: '有效内容' }],
      onRemoveDocument,
    });

    act(() =>
      container
        .querySelector<HTMLButtonElement>(
          'button[aria-label="移除 课堂反思.md"]',
        )!
        .click(),
    );

    expect(onRemoveDocument).toHaveBeenCalledWith(0);
  });
});
