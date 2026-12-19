import { useState } from 'react';
import { Link } from 'react-router';
import { ArrowLeft } from 'lucide-react';
import { ThemeToggle } from '../components/theme-toggle';
import { useAuthStore } from '../stores/auth';
import '../components/agent-workspace/agent-workspace.css';
import WorkflowDemo from './WorkflowDemo';
import WorkflowLibrary from './WorkflowLibrary';

/**
 * 工作流是独立页面：先在库里选一个工作流，再进入画布编排，
 * 不再嵌在 Skill 工作台的多层面板里。
 */
export default function WorkflowPage() {
  const token = useAuthStore((state) => state.token) || '';
  const [packageId, setPackageId] = useState<string | undefined>(undefined);
  const [libraryOpen, setLibraryOpen] = useState(true);

  return (
    <main id="main-content" className="agent-workspace-shell min-h-screen">
      <header className="agent-page-topbar">
        <Link to="/" className="agent-back-link">
          <ArrowLeft size={16} />
          返回 SkillStudio
        </Link>
        <ThemeToggle />
      </header>
      {libraryOpen ? (
        <WorkflowLibrary
          token={token}
          onCreate={() => {
            setPackageId(undefined);
            setLibraryOpen(false);
          }}
          onOpen={(id) => {
            setPackageId(id);
            setLibraryOpen(false);
          }}
        />
      ) : (
        <WorkflowDemo
          embedded
          token={token}
          packageId={packageId}
          onOpenLibrary={() => setLibraryOpen(true)}
        />
      )}
    </main>
  );
}
