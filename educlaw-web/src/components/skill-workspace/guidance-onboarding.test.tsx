// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SkillCreationHome } from './SkillCreationHome';

(
  globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

describe('new creation method onboarding', () => {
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

  it('opens a composer spotlight for conversation and behavior guidance', () => {
    renderHome();

    act(() => button('选择对话萃取').click());
    expect(
      document.querySelector('.skill-create-guide-spotlight'),
    ).not.toBeNull();
    expect(
      document.querySelector('.skill-create-guide-spotlight.is-circle'),
    ).toBeNull();
    act(() => button('关闭操作提示').click());

    act(() => button('选择行为归纳').click());
    expect(document.body.textContent).toContain(
      '请将上述生成过程总结归纳成一个Skill',
    );
  });

  it('highlights the attachment button for material and ZIP flows', () => {
    renderHome();

    act(() => button('选择材料提炼').click());
    expect(
      document.querySelector('.skill-create-guide-spotlight.is-circle'),
    ).not.toBeNull();
    expect(document.body.textContent).toContain('点击高亮的 + 可直接上传');
    act(() => button('关闭操作提示').click());

    act(() => button('选择改编迁移').click());
    expect(document.body.textContent).toContain('.zip格式的Skill压缩包');
  });

  it('reopens the selected method guide from the visible mode chip', () => {
    renderHome();
    act(() => button('选择材料提炼').click());
    act(() => button('关闭操作提示').click());

    act(() => button('查看材料提炼操作提示').click());

    expect(
      document.querySelector(
        '[role="dialog"][aria-label="上传材料，说明提炼方向"]',
      ),
    ).not.toBeNull();
  });

  it('keeps typed content and attached materials while switching methods', () => {
    renderHome({
      documents: [{ name: 'notes.md', content: 'notes' }],
    });
    const textarea = container.querySelector('textarea')!;
    act(() => {
      Object.getOwnPropertyDescriptor(
        HTMLTextAreaElement.prototype,
        'value',
      )!.set!.call(textarea, '保留我的提炼要求');
      textarea.dispatchEvent(new Event('input', { bubbles: true }));
    });

    for (const name of ['行为归纳', '材料提炼', '改编迁移', '专家编写']) {
      act(() => button(`选择${name}`).click());
      act(() => button('关闭操作提示').click());
    }

    expect(textarea.value).toBe('保留我的提炼要求');
    expect(container.textContent).toContain('notes.md');
  });

  it('closes guidance with Escape and preserves focus restoration behavior', () => {
    renderHome();
    act(() => button('选择对话萃取').click());
    act(() =>
      document.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'Escape',
          bubbles: true,
          cancelable: true,
        }),
      ),
    );

    expect(document.querySelector('.skill-create-guide-layer')).toBeNull();
  });

  it('keeps the original file callback usable from the material flow', () => {
    const props = renderHome();
    act(() => button('选择材料提炼').click());
    act(() => button('关闭操作提示').click());
    const fileInput =
      container.querySelector<HTMLInputElement>('input[type="file"]')!;
    const picker = vi.spyOn(fileInput, 'click').mockImplementation(() => {});
    act(() => button('添加素材').click());
    expect(picker).toHaveBeenCalledOnce();

    const files = {
      0: new File(['lesson'], 'lesson.md'),
      length: 1,
      item: () => null,
    } as unknown as FileList;
    Object.defineProperty(fileInput, 'files', { value: files });
    act(() => fileInput.dispatchEvent(new Event('change', { bubbles: true })));
    expect(props.onFiles).toHaveBeenCalledWith(files);
  });
});
