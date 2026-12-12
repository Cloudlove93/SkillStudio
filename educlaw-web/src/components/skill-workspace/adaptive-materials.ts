import type { AdaptiveMaterial } from '@educlaw/shared';
import { apiFetchJson } from '../../api/client';

interface AdaptiveUpload {
  name: string;
  evidence: AdaptiveMaterial[];
}

function evidenceText(element: Element) {
  const content = element.cloneNode(true) as Element;
  content
    .querySelectorAll(
      'a[id^="comment-ref-"], a[href^="#comment-ref-"], script, style',
    )
    .forEach((node) => node.remove());
  content.querySelectorAll('br').forEach((node) => node.replaceWith('\n'));
  for (const block of content.querySelectorAll('p, li')) block.after('\n');
  return content.textContent?.trim() ?? '';
}

export function parseAdaptiveWordHtml(
  name: string,
  html: string,
): AdaptiveMaterial[] {
  const document = new DOMParser().parseFromString(html, 'text/html');
  const evidence: AdaptiveMaterial[] = [];
  const commentLocations = new Map<string, string>();
  let paragraphs = 0;
  let tables = 0;

  function add(content: string, location: string, element?: Element) {
    if (content) evidence.push({ name, content, location });
    for (const link of element?.querySelectorAll('a[id^="comment-ref-"]') ??
      []) {
      const target = link.getAttribute('href');
      if (target?.startsWith('#comment-'))
        commentLocations.set(target.slice(1), location);
    }
  }

  for (const element of document.body.children) {
    if (element instanceof HTMLTableElement) {
      tables += 1;
      const occupiedThrough = new Map<number, number>();
      Array.from(element.rows).forEach((row, rowIndex) => {
        let column = 1;
        const cells = Array.from(row.cells).map((cell) => {
          while ((occupiedThrough.get(column) ?? -1) >= rowIndex) column += 1;
          const first = column;
          column += cell.colSpan;
          if (cell.rowSpan > 1) {
            for (let merged = first; merged < column; merged += 1) {
              occupiedThrough.set(merged, rowIndex + cell.rowSpan - 1);
            }
          }
          const label = column - first > 1 ? `${first}–${column - 1}` : first;
          return `列 ${label}：${evidenceText(cell)}`;
        });
        add(cells.join('\n'), `表 ${tables} · 第 ${rowIndex + 1} 行`, row);
      });
    } else if (element.tagName === 'DL') {
      for (const term of element.children) {
        const comment = term.nextElementSibling;
        if (
          term.tagName !== 'DT' ||
          !term.id.startsWith('comment-') ||
          comment?.tagName !== 'DD'
        )
          continue;
        const label = term.textContent?.match(/\[\d+\]/)?.[0] ?? term.id;
        const location = commentLocations.get(term.id);
        add(
          evidenceText(comment),
          [`批注 ${label}`, location].filter(Boolean).join(' · '),
        );
      }
    } else if (/^(H[1-6]|P|OL|UL|BLOCKQUOTE)$/.test(element.tagName)) {
      const content = evidenceText(element);
      if (content) add(content, `第 ${++paragraphs} 段`, element);
    }
  }
  return evidence;
}

export async function readAdaptiveMaterial(
  file: File,
  token?: string,
  signal?: AbortSignal,
): Promise<AdaptiveUpload> {
  const name = file.name;
  let evidence: AdaptiveMaterial[];
  if (/\.pdf$/i.test(name)) {
    const pdf = await apiFetchJson<{
      evidence: Omit<AdaptiveMaterial, 'name'>[];
    }>('/api/adaptive-materials/pdf', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/pdf',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: file,
      signal,
    });
    evidence = pdf.evidence.map(({ content, location }) => ({
      name,
      content,
      location,
    }));
  } else if (/\.docx$/i.test(name)) {
    const mammoth = await import('mammoth');
    const { value } = await mammoth.convertToHtml(
      { arrayBuffer: await file.arrayBuffer() },
      {
        styleMap: ['comment-reference => sup'],
        convertImage: mammoth.images.imgElement(async () => ({ src: '' })),
      },
    );
    evidence = parseAdaptiveWordHtml(name, value);
  } else if (/\.(txt|md|csv|json|ya?ml|js|ts|py|html|css)$/i.test(name)) {
    const content = await file.text();
    evidence = content.trim() ? [{ name, content }] : [];
  } else {
    throw new Error('这个文件格式尚未接入。');
  }

  if (!evidence.length) throw new Error('没有可读取的文字。');
  return { name, evidence };
}
