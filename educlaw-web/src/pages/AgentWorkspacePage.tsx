import { Link, useNavigate } from 'react-router';
import { ArrowLeft } from 'lucide-react';
import { AgentWorkspacePanel } from '../components/agent-workspace/AgentWorkspacePanel';
import { useAuthStore } from '../stores/auth';
import { ThemeToggle } from '../components/theme-toggle';
export default function AgentWorkspacePage() {
  const token = useAuthStore(state => state.token) || '';
  const navigate = useNavigate();
  return <main id="main-content" className="agent-workspace-shell min-h-screen">
    <header className="agent-page-topbar">
      <Link to="/" className="agent-back-link"><ArrowLeft size={16} />返回 SkillStudio</Link>
      <ThemeToggle />
    </header>
    <AgentWorkspacePanel token={token} onOpenSkill={skill => navigate(`/?view=run&skill=${encodeURIComponent(`${skill.packageId}:${skill.skillId}`)}`)} />
  </main>;
}
