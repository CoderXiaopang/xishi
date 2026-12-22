import { Icon } from '@/components/Common/Iconify/icons';
import { observer } from "mobx-react-lite";
import { RootStore } from "@/store";
import { BlinkoStore } from "@/store/blinkoStore";
import { motion } from "framer-motion";
import { Link, useLocation } from 'react-router-dom';
import { useSwiper } from "@/lib/hooks";
import { ShowEditBlinkoModel } from '@/components/BlinkoRightClickMenu';
import { FocusEditorFixMobile } from '@/components/Common/Editor/editorUtils';

interface MobileNavBarProps {
  onItemClick?: () => void;
}

const MOBILE_TABS = [
  { key: 'sparks', label: '闪念', href: '/sparks', icon: 'basil:lightning-outline' },
  { key: 'tasks', label: '待办', href: '/tasks', icon: 'solar:bill-check-linear' },
  { key: 'notes', label: '笔记', href: '/notes', icon: 'hugeicons:note' },
  { key: 'me', label: '我的', href: '/me', icon: 'tabler:user-cog' },
] as const;

export const MobileNavBar = observer(({ onItemClick }: MobileNavBarProps) => {
  const blinkoStore = RootStore.Get(BlinkoStore);
  const isVisible = useSwiper();
  const location = useLocation();

  if (blinkoStore.config.value?.isHiddenMobileBar) {
    return null;
  }

  const leftItems = MOBILE_TABS.slice(0, 2);
  const rightItems = MOBILE_TABS.slice(2, 4);

  const isActive = (href: string) => {
    if (href === '/me') {
      return ['/me', '/projects', '/reports', '/review', '/resources', '/settings'].includes(location.pathname);
    }
    return location.pathname === href;
  };

  const renderTab = (tab: (typeof MOBILE_TABS)[number]) => {
    const active = isActive(tab.href);
    return (
      <Link
        key={tab.key}
        to={tab.href}
        onClick={() => onItemClick?.()}
        className={`flex-1 flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl transition-colors active:scale-95 ${
          active ? 'text-primary' : 'text-desc hover:text-foreground'
        }`}
      >
        <div
          className={`flex items-center justify-center w-9 h-6 rounded-full transition-colors ${
            active ? 'bg-primary/10' : 'bg-transparent'
          }`}
        >
          <Icon icon={tab.icon} width="20" height="20" />
        </div>
        <span className={`text-[10px] leading-tight tracking-tight ${active ? 'font-semibold' : 'font-normal'}`}>
          {tab.label}
        </span>
      </Link>
    );
  };

  return (
    <motion.nav
      aria-label="Mobile navigation"
      className="blinko-bottom-bar md:hidden fixed bottom-0 left-0 right-0 z-50 border-t border-border/80 bg-background/92 backdrop-blur-xl"
      style={{
        paddingBottom: 'env(safe-area-inset-bottom, 0px)',
      }}
      animate={{ y: isVisible ? 0 : 96 }}
      transition={{
        type: "spring",
        damping: 28,
        stiffness: 340,
      }}
    >
      <div className="flex items-center justify-around h-[58px] px-2 max-w-lg mx-auto">
        {leftItems.map(renderTab)}

        {/* Center Quick Capture CTA */}
        <div className="flex items-center justify-center px-1.5">
          <button
            type="button"
            aria-label="快速速记"
            onClick={() => {
              onItemClick?.();
              ShowEditBlinkoModel('2xl', 'create');
              FocusEditorFixMobile();
            }}
            className="flex items-center justify-center w-12 h-9 rounded-full bg-primary text-primary-foreground shadow-[0_2px_8px_rgba(37,99,235,0.28)] active:scale-92 transition-transform"
          >
            <Icon icon="tabler:plus" width="20" height="20" />
          </button>
        </div>

        {rightItems.map(renderTab)}
      </div>
    </motion.nav>
  );
});
