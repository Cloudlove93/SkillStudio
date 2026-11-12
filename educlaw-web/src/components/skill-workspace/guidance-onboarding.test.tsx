// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SkillCreationHome } from './SkillCreationHome';

(
  globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
const titles = [
  '写下你的方法或经验',
  '从实录中归纳经验',
  '添加你的参考材料',
  '直接搭建 Skill 结构',
  '从已有 Skill 开始',
];
const preferenceKey = (phase: string) => `innoskill.guidance-hint.${phase}`;

describe('creation guidance onboarding', () => {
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
    vi.restoreAllMocks();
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
      onOpenDocument: vi.fn(),
      onOpenImport: vi.fn(),
      onOpenRepository: vi.fn(),
      ...overrides,
    };
    act(() => root.render(<SkillCreationHome {...props} />));
    return props;
  }
  function button(label: string) {
    return document.querySelector<HTMLButtonElement>(
      `button[aria-label="${label}"]`,
    )!;
  }
  function hint(index: number) {
    return document.querySelector<HTMLElement>(
      `[role="dialog"][aria-label="${titles[index]}"]`,
    );
  }
  function choose(index: number) {
    act(() => button('选择引导方式').click());
    act(() =>
      document
        .querySelector<HTMLButtonElement>(
          `.skill-home-guidance-card[data-phase="${index}"]`,
        )!
        .click(),
    );
  }
  function dismiss() {
    act(() =>
      Array.from(document.querySelectorAll('button'))
        .find((e) => e.textContent === '知道了')!
        .click(),
    );
  }
  function key(element: EventTarget, value: string) {
    act(() =>
      element.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: value,
          bubbles: true,
          cancelable: true,
        }),
      ),
    );
  }

  it('opens cognition guidance only after active selection and keeps the highlighted input focused', () => {
    renderHome();
    expect(document.querySelector('.skill-guidance-hint')).toBeNull();
    choose(0);
    expect(hint(0)?.textContent).toContain(
      '在输入框写下你想做成 Skill 的方法或经验，再点击发送',
    );
    expect(
      document.querySelector('.skill-guidance-highlight.is-dimmed'),
    ).not.toBeNull();
    expect(document.activeElement).toBe(container.querySelector('textarea'));
    choose(2);
    expect(hint(2)?.textContent).toContain(
      '点击「＋」上传教案、笔记或其他文档，再告诉我你希望生成什么 Skill。',
    );
    expect(document.querySelector('.skill-guidance-highlight')).not.toBeNull();
  });

  it('uses the same spotlight backdrop for all five guidance modes', () => {
    renderHome();
    for (let index = 0; index < 5; index += 1) {
      choose(index);
      expect(hint(index)).not.toBeNull();
      expect(
        document.querySelectorAll('.skill-guidance-highlight.is-dimmed'),
      ).toHaveLength(1);
      dismiss();
    }
  });

  it('lets the user write and send their method while cognition guidance is visible', () => {
    const props = renderHome();
    choose(0);
    expect(props.onSend).not.toHaveBeenCalled();
    const textarea = container.querySelector('textarea')!;
    act(() => {
      Object.getOwnPropertyDescriptor(
        HTMLTextAreaElement.prototype,
        'value',
      )!.set!.call(textarea, '我先确定教学目标，再设计活动和评价。');
      textarea.dispatchEvent(new Event('input', { bubbles: true }));
    });
    key(textarea, 'Enter');
    expect(props.onSend).toHaveBeenCalledExactlyOnceWith(
      '我先确定教学目标，再设计活动和评价。',
    );
  });

  it('previews keyboard choices without popping up per key and confirms on Enter or Tab', () => {
    renderHome();
    act(() => button('选择引导方式').click());
    const slider = document.querySelector('[role="slider"]')!;
    key(slider, 'ArrowRight');
    key(slider, 'ArrowRight');
    expect(hint(1)).toBeNull();
    expect(hint(2)).toBeNull();
    key(slider, 'Enter');
    expect(hint(2)).not.toBeNull();
    key(document, 'Escape');
    expect(hint(2)).toBeNull();
    expect(document.activeElement).toBe(button('选择引导方式'));
    act(() => button('选择引导方式').click());
    const reopened = document.querySelector('[role="slider"]')!;
    key(reopened, 'ArrowRight');
    key(reopened, 'Tab');
    expect(hint(3)).not.toBeNull();
  });

  it('commits a keyboard preview on picker close and lets Escape cancel the hint', () => {
    renderHome();
    act(() => button('选择引导方式').click());
    const slider = document.querySelector('[role="slider"]')!;
    key(slider, 'ArrowRight');
    key(slider, 'ArrowRight');
    act(() => button('选择引导方式').click());
    expect(hint(2)).not.toBeNull();
    dismiss();
    act(() => button('选择引导方式').click());
    const reopened = document.querySelector('[role="slider"]')!;
    key(reopened, 'ArrowRight');
    key(reopened, 'Escape');
    expect(hint(3)).toBeNull();
  });

  it('shows only the released drag choice, without opening hints for intermediate cards', () => {
    renderHome();
    act(() => button('选择引导方式').click());
    const rail = document.querySelector<HTMLElement>(
      '.skill-home-guidance-card-rail',
    )!;
    const track = document.querySelector<HTMLElement>(
      '.skill-home-guidance-card-track',
    )!;
    vi.spyOn(rail, 'getBoundingClientRect').mockReturnValue(
      new DOMRect(0, 0, 500, 72),
    );
    Object.defineProperties(track, {
      setPointerCapture: { value: vi.fn() },
      hasPointerCapture: { value: () => true },
      releasePointerCapture: { value: vi.fn() },
    });
    function pointer(type: string, x: number) {
      act(() =>
        track.dispatchEvent(
          new MouseEvent(type, { clientX: x, bubbles: true, cancelable: true }),
        ),
      );
    }
    pointer('pointerdown', 0);
    pointer('pointermove', 250);
    expect(
      document.querySelector('[role="slider"]')!.getAttribute('aria-valuenow'),
    ).toBe('2');
    expect(hint(2)).toBeNull();
    pointer('pointermove', 375);
    expect(hint(3)).toBeNull();
    pointer('pointerup', 375);
    expect(hint(3)).not.toBeNull();
    expect(hint(1)).toBeNull();
    expect(hint(2)).toBeNull();
  });

  it('remembers opt-out for one mode and allows manual reopening and re-enabling', () => {
    renderHome();
    choose(2);
    act(() => hint(2)!.querySelector<HTMLInputElement>('input')!.click());
    expect(localStorage.getItem(preferenceKey('文本态'))).toBe('1');
    dismiss();
    choose(3);
    expect(hint(3)).not.toBeNull();
    dismiss();
    act(() => root.render(null));
    renderHome();
    choose(2);
    expect(hint(2)).toBeNull();
    act(() => button('查看文本态方式说明').click());
    expect(hint(2)).not.toBeNull();
    expect(hint(2)!.querySelector<HTMLInputElement>('input')!.checked).toBe(
      true,
    );
    act(() => hint(2)!.querySelector<HTMLInputElement>('input')!.click());
    dismiss();
    expect(localStorage.getItem(preferenceKey('文本态'))).toBeNull();
    expect(localStorage.getItem(preferenceKey('结构态'))).toBeNull();
    act(() => root.render(null));
    renderHome();
    choose(2);
    expect(hint(2)).not.toBeNull();
  });

  it('stays closed after outside dismissal until an explicit reselection or help action', () => {
    renderHome();
    choose(2);
    act(() =>
      document.body.dispatchEvent(
        new MouseEvent('pointerdown', { bubbles: true }),
      ),
    );
    expect(hint(2)).toBeNull();
    renderHome();
    expect(hint(2)).toBeNull();
    choose(0);
    choose(2);
    expect(hint(2)).not.toBeNull();
    dismiss();
    act(() => button('查看文本态方式说明').click());
    expect(hint(2)).not.toBeNull();
    dismiss();
    expect(document.activeElement).toBe(button('查看文本态方式说明'));
  });

  it('opens guidance when clicking the already selected draggable card', () => {
    renderHome();
    act(() => button('选择引导方式').click());
    act(() => document.querySelector<HTMLElement>('[role="slider"]')!.click());
    expect(hint(0)).not.toBeNull();
    dismiss();
    choose(2);
    dismiss();
    act(() => button('选择引导方式').click());
    act(() => document.querySelector<HTMLElement>('[role="slider"]')!.click());
    expect(hint(2)).not.toBeNull();
  });

  it('keeps the highlighted attachment and original file callback usable', () => {
    const props = renderHome();
    choose(2);
    const fileInput =
      container.querySelector<HTMLInputElement>('input[type="file"]')!;
    const picker = vi.spyOn(fileInput, 'click').mockImplementation(() => {});
    act(() => button('添加教案或课例文档').click());
    expect(picker).toHaveBeenCalledOnce();
    expect(hint(2)).toBeNull();
    const files = {
      0: new File(['lesson'], 'lesson.md'),
      length: 1,
      item: () => null,
    } as unknown as FileList;
    Object.defineProperty(fileInput, 'files', { value: files });
    act(() => fileInput.dispatchEvent(new Event('change', { bubbles: true })));
    expect(props.onFiles).toHaveBeenCalledWith(files);
  });

  it('routes structure, specification, recording and ZIP through visible existing entries', () => {
    const props = renderHome();
    choose(3);
    expect(hint(3)).not.toBeNull();
    act(() => button('打开结构视图').click());
    expect(props.onOpenManual).toHaveBeenCalledOnce();
    expect(hint(3)).toBeNull();
    choose(4);
    expect(hint(4)?.textContent).toContain(
      '选择仓库中的 Skill，或导入 Skill ZIP',
    );
    expect(container.textContent).toContain('规格态');
    act(() => button('选择已有 Skill').click());
    expect(props.onOpenRepository).toHaveBeenCalledOnce();
    choose(1);
    expect(hint(1)?.textContent).toContain('音频或视频');
    expect(
      document.querySelector('.skill-guidance-highlight.is-dimmed'),
    ).not.toBeNull();
    act(() => button('打开实录蒸馏').click());
    expect(props.onOpenMultimodal).toHaveBeenCalledOnce();
    act(() =>
      container
        .querySelector<HTMLButtonElement>('.skill-home-import-link')!
        .click(),
    );
    expect(props.onOpenImport).toHaveBeenCalledOnce();
    expect(props.onSend).not.toHaveBeenCalled();
  });

  it('retains typed input and attached materials while switching all five modes', () => {
    const props = renderHome({
      documents: [{ name: 'notes.md', content: 'notes' }],
    });
    const textarea = container.querySelector('textarea')!;
    act(() => {
      Object.getOwnPropertyDescriptor(
        HTMLTextAreaElement.prototype,
        'value',
      )!.set!.call(textarea, '保留我的想法');
      textarea.dispatchEvent(new Event('input', { bubbles: true }));
    });
    for (let index = 1; index < 5; index += 1) {
      choose(index);
      dismiss();
    }
    expect(textarea.value).toBe('保留我的想法');
    expect(container.textContent).toContain('notes.md');
    expect(props.onSend).not.toHaveBeenCalled();
    expect(props.onRemoveDocument).not.toHaveBeenCalled();
  });

  it('follows a moving target after layout changes and cancels tracking on close', async () => {
    renderHome();
    choose(2);
    vi.spyOn(
      button('添加教案或课例文档'),
      'getBoundingClientRect',
    ).mockReturnValue(new DOMRect(200, 120, 40, 40));
    await act(async () => {
      await new Promise((resolve) => window.setTimeout(resolve, 40));
    });
    expect(
      document.querySelector<HTMLElement>('.skill-guidance-highlight')!.style
        .left,
    ).toBe('195px');
    expect(
      document.querySelector<HTMLElement>('.skill-guidance-highlight')!.style
        .top,
    ).toBe('115px');
    expect(document.activeElement).toBe(hint(2));
    const cancel = vi.spyOn(window, 'cancelAnimationFrame');
    dismiss();
    expect(cancel).toHaveBeenCalled();
    expect(document.querySelector('.skill-guidance-highlight')).toBeNull();
  });

  it('handles unavailable storage and cleans up after closing or unmounting', () => {
    renderHome();
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('full');
    });
    choose(2);
    expect(hint(2)).not.toBeNull();
    act(() => hint(2)!.querySelector<HTMLInputElement>('input')!.click());
    key(document, 'Escape');
    expect(hint(2)).toBeNull();
    choose(3);
    expect(hint(3)).not.toBeNull();
    act(() => root.render(null));
    expect(document.querySelector('.skill-guidance-hint')).toBeNull();
    expect(() => key(document, 'Escape')).not.toThrow();
  });
});
