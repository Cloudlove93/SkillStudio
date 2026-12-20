import { MarkdownContent, SkillMarkdownContent } from '../lite/lite-rendering';

export function SkillPackageFilePreview({
  path,
  content,
}: {
  path: string;
  content: string;
}) {
  if (!content.length)
    return <p className="skill-package-empty-file">此文件为空。</p>;
  if (path === 'SKILL.md') return <SkillMarkdownContent content={content} />;
  if (/\.md$/i.test(path)) return <MarkdownContent content={content} />;
  // Code, HTML and SVG are displayed as text, never executed as page content.
  return (
    <pre className="skill-package-file-text">
      <code>{content}</code>
    </pre>
  );
}
