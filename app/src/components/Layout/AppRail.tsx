import { useEffect } from 'react';
import { observer } from 'mobx-react-lite';
import { Tooltip } from '@heroui/react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { Icon } from '@/components/Common/Iconify/icons';
import { RootStore } from '@/store';
import { QuickCaptureStore } from '@/components/QuickCapture';
import { BlinkoNotification } from '@/components/BlinkoNotification';
import { UserAvatarDropdown } from '@/components/Common/UserAvatarDropdown';

export type AppModule = 'notes' | 'sparks' | 'tasks' | 'projects' | 'reports' | 'resources' | 'analytics' | 'ai' | 'other';

/** Which top-level module a location belongs to. Drives the rail highlight and the module sidebar. */
export function moduleOf(pathname: string, path: string | null): AppModule {
  if (pathname.startsWith('/notes') || pathname.startsWith('/detail')) return 'notes';
  if (pathname === '/' || pathname === '/review') return path === 'archived' || path === 'trash' || path === 'all' ? 'notes' : 'sparks';
  if (pathname.startsWith('/tasks')) return 'tasks';
  if (pathname.startsWith('/projects')) return 'projects';
  if (pathname.startsWith('/reports')) return 'reports';
  if (pathname.startsWith('/sparks')) return 'sparks';
  if (pathname.startsWith('/resources')) return 'resources';
  if (pathname.startsWith('/analytics')) return 'analytics';
  if (pathname.startsWith('/ai')) return 'ai';
  return 'other';
}

const isMac = typeof navigator !== 'undefined' && /Mac/.test(navigator.platform);
const mod = isMac ? '⌘⇧' : 'Ctrl+Shift+';

export const RAIL_MODULES: { key: AppModule; href: string; icon: string; title: string }[] = [
  { key: 'notes', href: '/notes', icon: 'hugeicons:note-edit', title: 'notes' },
  { key: 'tasks', href: '/tasks', icon: 'hugeicons:task-done-02', title: 'todo' },
  { key: 'projects', href: '/projects', icon: 'hugeicons:folder-library', title: 'projects' },
  { key: 'reports', href: '/reports', icon: 'hugeicons:file-02', title: 'report-library' },
  { key: 'resources', href: '/resources', icon: 'hugeicons:attachment-01', title: 'attachment-center' },
  { key: 'sparks', href: '/sparks', icon: 'hugeicons:bulb', title: 'blinko' },
  { key: 'ai', href: '/ai', icon: 'hugeicons:ai-magic', title: 'AI' },
  { key: 'analytics', href: '/analytics', icon: 'hugeicons:analytics-01', title: 'analytics' },
];

const RailButton = ({ active, label, children, onClick }: { active?: boolean; label: string; children: React.ReactNode; onClick?: () => void }) => (
  <Tooltip content={label} placement="right" delay={300} closeDelay={0}>
    <div
      role="button"
      aria-label={label}
      onClick={onClick}
      className={`relative flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg transition-colors ${
        active ? 'bg-gold text-[var(--x-rail)]' : 'text-subtle hover:bg-hover2 hover:text-foreground'
      }`}
    >
      {children}
    </div>
  </Tooltip>
);

/** Narrow module rail on the far left (desktop only). */
export const AppRail = observer(() => {
  const { t } = useTranslation();
  const location = useLocation();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const current = moduleOf(location.pathname, params.get('path'));

  // ⌘⇧1… / Ctrl+Shift+1… jump between modules (the tooltips advertise these)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(isMac ? e.metaKey : e.ctrlKey) || !e.shiftKey || e.altKey) return;
      const m = /^Digit([1-9])$/.exec(e.code);
      const target = m && RAIL_MODULES[Number(m[1]) - 1];
      if (!target) return;
      e.preventDefault();
      navigate(target.href);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [navigate]);

  return (
    <nav className="flex h-full w-[52px] shrink-0 flex-col items-center gap-1.5 bg-rail py-3 border-r border-line/60">
      <Link to="/notes" className="mb-2 flex h-8 w-8 items-center justify-center rounded-lg" title="Xishi">
        <img src="/logo.png" alt="Xishi" className="h-7 w-7 rounded-md" />
      </Link>
      {RAIL_MODULES.map((m, i) => (
        <Link key={m.key} to={m.href}>
          <RailButton active={current === m.key} label={`${t(m.title)}  ${mod}${i + 1}`}>
            <Icon icon={m.icon} width={20} height={20} />
          </RailButton>
        </Link>
      ))}

      <div className="mt-auto flex flex-col items-center gap-1.5">
        <RailButton label={`${t('quick-capture')}  ${isMac ? '⌥' : 'Alt+'}N`} onClick={() => RootStore.Get(QuickCaptureStore).open()}>
          <Icon icon="mingcute:quill-pen-line" width={19} height={19} />
        </RailButton>
        <div className="rail-notify text-subtle">
          <BlinkoNotification />
        </div>
        <RailButton label={t('settings')} active={location.pathname.startsWith('/settings')} onClick={() => navigate('/settings')}>
          <Icon icon="hugeicons:settings-01" width={19} height={19} />
        </RailButton>
        <div className="mt-1">
          <UserAvatarDropdown collapsed />
        </div>
      </div>
    </nav>
  );
});
