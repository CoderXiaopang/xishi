import { observer } from 'mobx-react-lite';
import { useNavigate } from 'react-router-dom';
import { useTheme } from 'next-themes';
import { RootStore } from '@/store';
import { UserStore } from '@/store/user';
import { Icon } from '@/components/Common/Iconify/icons';
import { getSavedEndpoint } from '@/lib/blinkoEndpoint';
import { signOut } from '@/components/Auth/auth-client';

const Row = ({
  icon,
  label,
  sub,
  onClick,
  right,
  danger,
}: {
  icon: string;
  label: string;
  sub?: string;
  onClick?: () => void;
  right?: React.ReactNode;
  danger?: boolean;
}) => (
  <button
    type="button"
    onClick={onClick}
    className="flex w-full items-center gap-3 px-4 py-3.5 text-left transition-colors active:bg-hover"
  >
    <div
      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
        danger ? 'bg-red-500/10 text-red-500' : 'bg-muted text-foreground/80'
      }`}
    >
      <Icon icon={icon} width={18} height={18} />
    </div>
    <div className="min-w-0 flex-1">
      <div className={`text-[15px] font-medium ${danger ? 'text-red-500' : 'text-foreground'}`}>
        {label}
      </div>
      {sub && <div className="truncate text-[12px] text-desc">{sub}</div>}
    </div>
    {right ?? <Icon icon="tabler:chevron-right" width={16} className="shrink-0 text-ignore" />}
  </button>
);

const MePage = observer(() => {
  const navigate = useNavigate();
  const user = RootStore.Get(UserStore);
  const { theme, setTheme } = useTheme();
  const isDark = theme === 'dark';
  const endpoint = getSavedEndpoint().replace(/^https?:\/\//, '');
  const displayName = user.userInfo.value?.nickName || user.userInfo.value?.name || '夕拾用户';

  return (
    <div className="flex h-full flex-col bg-secondbackground">
      {/* Clean single header */}
      <header className="flex h-[52px] shrink-0 items-center justify-between border-b border-border/70 bg-background/90 px-4 backdrop-blur-xl">
        <h1 className="text-[17px] font-semibold tracking-tight text-foreground">我的</h1>
      </header>

      <div className="flex-1 overflow-y-auto hide-scrollbar px-4 py-4 pb-24 space-y-4">
        {/* Profile Card */}
        <div className="flex items-center gap-3.5 rounded-2xl border border-border/80 bg-card p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[18px] font-semibold text-primary">
            {displayName.slice(0, 1).toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-[16px] font-semibold text-foreground">{displayName}</div>
            <div className="mt-0.5 truncate text-[12px] text-desc">
              {endpoint || '已连接自托管服务端'}
            </div>
          </div>
          <span className="rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
            已同步
          </span>
        </div>

        {/* Workspace Modules */}
        <div className="overflow-hidden rounded-2xl border border-border/80 bg-card shadow-[0_1px_2px_rgba(15,23,42,0.03)] divide-y divide-border/60">
          <Row icon="mingcute:folder-line" label="项目" sub="按项目跟踪笔记与任务" onClick={() => navigate('/projects')} />
          <Row icon="hugeicons:file-02" label="周报与月报" sub="查看生成的阶段总结" onClick={() => navigate('/reports')} />
          <Row icon="tabler:bulb" label="每日回顾" sub="温习过往灵感与记录" onClick={() => navigate('/review')} />
          <Row icon="solar:database-linear" label="附件与文件" sub="浏览上传的图片与文档" onClick={() => navigate('/resources')} />
        </div>

        {/* Preferences */}
        <div className="overflow-hidden rounded-2xl border border-border/80 bg-card shadow-[0_1px_2px_rgba(15,23,42,0.03)] divide-y divide-border/60">
          <Row
            icon={isDark ? 'line_md:moon-alt-loop' : 'line_md:sun-rising-loop'}
            label="外观主题"
            sub={isDark ? '当前：深色模式' : '当前：浅色模式'}
            onClick={() => setTheme(isDark ? 'light' : 'dark')}
            right={
              <span className="rounded-full bg-muted px-2.5 py-1 text-[12px] font-medium text-foreground">
                {isDark ? '切浅色' : '切深色'}
              </span>
            }
          />
          <Row icon="hugeicons:settings-01" label="账号与偏好设置" sub="语言、密码与基础信息" onClick={() => navigate('/settings')} />
        </div>

        {/* Sign Out */}
        <div className="overflow-hidden rounded-2xl border border-border/80 bg-card shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <Row
            icon="hugeicons:logout-05"
            label="退出登录"
            danger
            onClick={() => signOut({ callbackUrl: '/signin' })}
            right={<span />}
          />
        </div>

        <p className="px-2 pt-1 text-center text-[11px] leading-relaxed text-ignore">
          AI 模型配置、插件、定时任务与数据备份等高级功能请在桌面端或网页端管理
        </p>
      </div>
    </div>
  );
});

export default MePage;
