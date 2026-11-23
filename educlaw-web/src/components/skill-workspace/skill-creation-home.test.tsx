// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SkillCreationHome } from './SkillCreationHome';

(
  globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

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

  function setTextarea(value: string) {
    const textarea = container.querySelector('textarea')!;
    act(() => {
      Object.getOwnPropertyDescriptor(
        HTMLTextAreaElement.prototype,
        'value',
      )!.set!.call(textarea, value);
      textarea.dispatchEvent(new Event('input', { bubbles: true }));
    });
    return textarea;
  }

  function choose(name: string) {
    act(() => button(`选择${name}`).click());
  }

  function dismissGuide() {
    act(() => button('关闭操作提示').click());
  }

  it('starts the existing guided conversation from the default composer', () => {
    const props = renderHome();
    setTextarea('  帮我设计一个分层教学 Skill  ');

    act(() => button('开始对话萃取').click());

    expect(props.onSend).toHaveBeenCalledWith('帮我设计一个分层教学 Skill');
  });

  it('shows all five creation methods and their matching operation guides', () => {
    renderHome();
    const expected = [
      ['对话萃取', '先描述一个教学场景'],
      ['行为归纳', '先完成任务，再归纳方法'],
      ['材料提炼', '上传材料，说明提炼方向'],
      ['改编迁移', '上传 Skill 包，说明改编需求'],
      ['专家编写', '直接进入需求编写'],
    ];

    for (const [name, title] of expected) {
      choose(name);
      expect(
        document.querySelector(`[role="dialog"][aria-label="${title}"]`),
      ).not.toBeNull();
      expect(document.body.textContent).toContain(`${name} · 操作提示`);
      dismissGuide();
    }
  });

  it('routes behavior, adaptation and expert authoring through existing entry points', () => {
    const props = renderHome();

    choose('行为归纳');
    dismissGuide();
    act(() => button('开始行为归纳').click());
    expect(props.onOpenMultimodal).toHaveBeenCalledOnce();

    choose('改编迁移');
    dismissGuide();
    act(() => button('开始改编迁移').click());
    expect(props.onOpenImport).toHaveBeenCalledOnce();

    choose('专家编写');
    act(() =>
      Array.from(document.querySelectorAll<HTMLButtonElement>('button'))
        .find((item) => item.textContent?.includes('立即前往'))!
        .click(),
    );
    expect(props.onOpenManual).toHaveBeenCalledOnce();
  });

  it('opens document generation with preloaded material when no instruction is entered', () => {
    const props = renderHome({
      documents: [{ name: '课堂反思.md', content: '有效教学材料' }],
    });
    choose('材料提炼');
    dismissGuide();

    act(() => button('开始材料提炼').click());

    expect(props.onOpenDocument).toHaveBeenCalledExactlyOnceWith('');
    expect(props.onSend).not.toHaveBeenCalled();
  });

  it('passes the written extraction direction to document generation', () => {
    const props = renderHome({
      documents: [{ name: '课堂反思.md', content: '有效教学材料' }],
    });
    choose('材料提炼');
    dismissGuide();
    setTextarea('重点提炼分层提问步骤');

    act(() => button('开始材料提炼').click());

    expect(props.onOpenDocument).toHaveBeenCalledExactlyOnceWith(
      '重点提炼分层提问步骤',
    );
    expect(props.onSend).not.toHaveBeenCalled();
  });

  it('keeps the attachment menu and document removal controls available', () => {
    const onRemoveDocument = vi.fn();
    renderHome({
      documents: [{ name: '课堂反思.md', content: '有效内容' }],
      onRemoveDocument,
    });
    act(() => button('添加素材').click());
    expect(document.body.textContent).toContain('教案 / 课例 / 反思文档');
    expect(document.body.textContent).toContain('课堂音视频');

    act(() => button('移除 课堂反思.md').click());
    expect(onRemoveDocument).toHaveBeenCalledWith(0);
  });
});
