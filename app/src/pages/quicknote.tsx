import { useCallback, useEffect, useRef, useState } from 'react';
import { observer } from 'mobx-react-lite';
import dayjs from 'dayjs';
import { Button, Spinner } from '@heroui/react';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { isInTauri } from '@/lib/tauriHelper';
import { api } from '@/lib/trpc';
import { RootStore } from '@/store';
import { BlinkoStore } from '@/store/blinkoStore';
import { ToastPlugin } from '@/store/module/Toast/Toast';
import { Icon } from '@/components/Common/Iconify/icons';
import { VoiceRecordButton } from '@/components/Common/VoiceRecordButton';
import { noteListOutline } from '@shared/lib/noteOutline';

type WindowMode = 'popover' | 'spotlight';
type PopoverTab = 'capture' | 'todos' | 'recent';

type TodoItem = {
  id: number;
  title: string;
  description?: string;
  status: string;
  dueAt: Date | null;
  priority: number;
};

type RecentItem = {
  id: number;
  type: number;
  title: string;
  snippet: string;
  updatedAt: Date;
};

function formatShortcut(raw?: string) {
  return (raw || 'Alt+Shift+N')
    .replace('CommandOrControl', '⌘')
    .replace('Alt', '⌥')
    .replace('Shift', '⇧')
    .replace(/\+/g, '');
}

/**
 * Native macOS Menu Bar Popover (left-click tray icon) & Spotlight Quick Capture (⌥⇧N).
 * - Popover mode (380x480): header + 速记 / 待办 / 最近 tabs + footer (打开主窗口 / 退出)
 * - Spotlight mode (520x220): focused quick-capture bar, hides on send / Esc / blur
 */
const QuickNotePage = observer(() => {
  const blinko = RootStore.Get(BlinkoStore);
  const toast = RootStore.Get(ToastPlugin);
  const [mode, setMode] = useState<WindowMode>('popover');
  const [tab, setTab] = useState<PopoverTab>('capture');
  const [noteType, setNoteType] = useState<'spark' | 'note'>('spark');
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);

  const [todos, setTodos] = useState<TodoItem[]>([]);
  const [newTodo, setNewTodo] = useState('');
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editPriority, setEditPriority] = useState(0);
  const [editSaving, setEditSaving] = useState(false);
  const [recent, setRecent] = useState<RecentItem[]>([]);
  const [loading, setLoading] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const focusInput = useCallback(() => {
    setTimeout(() => textareaRef.current?.focus(), 60);
  }, []);

  // Ensure transparent outer corners for native macOS rounded popover & spotlight windows
  useEffect(() => {
    const html = document.documentElement;
    const body = document.body;
    const prevHtmlBg = html.style.backgroundColor;
    const prevBodyBg = body.style.backgroundColor;
    html.style.backgroundColor = 'transparent';
    body.style.backgroundColor = 'transparent';
    return () => {
      html.style.backgroundColor = prevHtmlBg;
      body.style.backgroundColor = prevBodyBg;
    };
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [todoRows, noteRows] = await Promise.all([
        api.todos.list.mutate({}).catch(() => []),
        api.notes.list.mutate({ page: 1, size: 10, type: -1, isArchived: false, isRecycle: false }).catch(() => []),
      ]);
      const activeTodos = (todoRows as any[])
        .filter((t) => t.status !== 'done')
        .slice(0, 12)
        .map((t) => ({
          id: t.id,
          title: t.title,
          description: t.description ?? '',
          status: t.status,
          dueAt: t.dueAt ? new Date(t.dueAt) : null,
          priority: t.priority ?? 0,
        }));
      setTodos(activeTodos);
      const recentList: RecentItem[] = (noteRows as any[]).slice(0, 10).map((n) => {
        const o = noteListOutline(n.title ?? '', n.content ?? '');
        return {
          id: n.id,
          type: n.type ?? 0,
          title: o.title || o.snippet.slice(0, 40) || '无标题',
          snippet: o.snippet,
          updatedAt: new Date(n.updatedAt),
        };
      });
      setRecent(recentList);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    document.body.style.overflow = 'hidden';
    document.documentElement.style.background = 'transparent';
    document.body.style.background = 'transparent';
    blinko.config.call().catch(() => {});
    loadData();
    focusInput();

    let unlisten: (() => void) | null = null;
    if (isInTauri()) {
      listen<{ mode?: WindowMode }>('quicknote-shown', (ev) => {
        const nextMode = ev.payload?.mode === 'spotlight' ? 'spotlight' : 'popover';
        setMode(nextMode);
        if (nextMode === 'spotlight') setTab('capture');
        blinko.config.call().catch(() => {});
        loadData();
        focusInput();
      })
        .then((fn) => {
          unlisten = fn;
        })
        .catch(() => {});
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.isComposing && isInTauri()) {
        e.preventDefault();
        invoke('hide_quicknote_window').catch(() => {});
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      unlisten?.();
    };
  }, [blinko, loadData, focusInput]);

  const handleSave = async () => {
    const content = text.trim();
    if (!content || saving) return;
    setSaving(true);
    try {
      if (noteType === 'spark') {
        await api.sparks.capture.mutate({ content });
      } else {
        await api.notes.upsert.mutate({ content, type: 1 });
      }
      setText('');
      toast.success(noteType === 'spark' ? '已记入闪念' : '已保存为笔记');
      if (mode === 'spotlight' && isInTauri()) {
        await invoke('hide_quicknote_window');
      } else {
        await loadData();
        focusInput();
      }
    } catch (e: any) {
      toast.error(e?.message ?? '保存失败');
    } finally {
      setSaving(false);
    }
  };

  const handleAddTodo = async () => {
    const title = newTodo.trim();
    if (!title) return;
    setNewTodo('');
    try {
      await api.todos.create.mutate({ title });
      await loadData();
    } catch (e: any) {
      toast.error(e?.message ?? '添加失败');
    }
  };

  const handleToggleTodo = async (item: TodoItem) => {
    if (editingId === item.id) setEditingId(null);
    setTodos((prev) => prev.filter((t) => t.id !== item.id));
    try {
      await api.todos.update.mutate({ id: item.id, status: 'done' });
    } catch {
      await loadData();
    }
  };

  const startEditTodo = (item: TodoItem) => {
    if (editingId === item.id) {
      setEditingId(null);
      return;
    }
    setEditingId(item.id);
    setEditTitle(item.title);
    setEditDesc(item.description ?? '');
    setEditPriority(item.priority ?? 0);
  };

  const handleSaveEditTodo = async (item: TodoItem) => {
    const title = editTitle.trim();
    if (!title || editSaving) return;
    setEditSaving(true);
    try {
      await api.todos.update.mutate({
        id: item.id,
        title,
        description: editDesc,
        priority: editPriority,
      });
      setTodos((prev) =>
        prev.map((t) =>
          t.id === item.id ? { ...t, title, description: editDesc, priority: editPriority } : t
        )
      );
      setEditingId(null);
    } catch (e: any) {
      toast.error(e?.message ?? '保存失败');
    } finally {
      setEditSaving(false);
    }
  };

  const handleDeleteTodo = async (id: number) => {
    setEditingId(null);
    setTodos((prev) => prev.filter((t) => t.id !== id));
    try {
      await api.todos.delete.mutate({ id });
    } catch {
      await loadData();
    }
  };

  const openRoute = (route: string) => {
    if (isInTauri()) invoke('open_main_route', { route }).catch(() => {});
  };

  const shortcut = formatShortcut(blinko.config.value?.desktopHotkeys?.quickNote);

  // Compact centered Spotlight quick-capture mode (triggered by global shortcut ⌥⇧N)
  if (mode === 'spotlight') {
    return (
      <div className="h-screen w-screen bg-transparent">
        <div className="h-full w-full flex flex-col rounded-2xl border border-line/80 bg-surface/95 backdrop-blur-xl overflow-hidden">
          <div data-tauri-drag-region className="flex items-center justify-between px-3.5 pt-2.5 pb-1 text-[12px] text-subtle select-none">
            <div className="flex items-center gap-1.5 font-medium text-foreground">
              <img src="/logo.png" alt="夕拾" className="h-4 w-4 rounded-sm" />
              <span>快速记录</span>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setNoteType('spark')}
                className={`rounded-md px-2 py-0.5 text-[11px] transition-colors ${noteType === 'spark' ? 'bg-selected text-foreground font-medium' : 'hover:bg-hover2'}`}
              >
                闪念
              </button>
              <button
                type="button"
                onClick={() => setNoteType('note')}
                className={`rounded-md px-2 py-0.5 text-[11px] transition-colors ${noteType === 'note' ? 'bg-selected text-foreground font-medium' : 'hover:bg-hover2'}`}
              >
                笔记
              </button>
            </div>
          </div>
          <textarea
            ref={textareaRef}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="记下此刻的想法，支持 #标签…（⌘↩ 保存，Esc 收起）"
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && !e.nativeEvent.isComposing) {
                e.preventDefault();
                handleSave();
              }
            }}
            className="flex-1 w-full resize-none bg-transparent px-3.5 py-2 text-[14px] leading-6 outline-none placeholder:text-subtle"
          />
          <div className="flex items-center justify-between border-t border-divider2 px-3 py-2 text-[11px] text-subtle">
            <div className="flex items-center gap-2">
              <span className="rounded bg-hover2 px-1.5 py-0.5 font-mono text-[10px]">{shortcut}</span>
              <button
                type="button"
                onClick={() => invoke('open_hotkey_settings').catch(() => {})}
                className="hover:text-foreground transition-colors"
              >
                快捷键设置
              </button>
            </div>
            <div className="flex items-center gap-1.5">
              <VoiceRecordButton onResult={(spoken) => setText((prev) => (prev.trim() ? `${prev.trim()} ${spoken}` : spoken))} />
              <Button size="sm" color="primary" className="h-7 min-w-0 px-3 text-[12px]" isDisabled={!text.trim()} isLoading={saving} onPress={handleSave}>
                保存 ⌘↩
              </Button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Menu Bar Popover mode (380x480, left-click tray icon — CC Switch / magpie / BuhoCleaner style)
  return (
    <div className="h-screen w-screen bg-transparent">
      <div className="h-full w-full flex flex-col rounded-2xl border border-line/80 bg-surface/95 backdrop-blur-xl overflow-hidden">
        {/* Header */}
        <div data-tauri-drag-region className="flex items-center justify-between px-4 pt-3 pb-2 select-none">
          <div className="flex items-center gap-2">
            <img src="/logo.png" alt="夕拾" className="h-5 w-5 rounded" />
            <span className="text-[15px] font-semibold tracking-tight">夕拾 Xishi</span>
          </div>
          <div className="flex items-center gap-1 text-subtle">
            <button
              type="button"
              title="刷新"
              onClick={loadData}
              className="rounded-lg p-1.5 hover:bg-hover2 hover:text-foreground transition-colors"
            >
              <Icon icon="mingcute:refresh-2-line" width={15} className={loading ? 'animate-spin' : ''} />
            </button>
            <button
              type="button"
              title="快捷键设置"
              onClick={() => invoke('open_hotkey_settings').catch(() => {})}
              className="rounded-lg p-1.5 hover:bg-hover2 hover:text-foreground transition-colors"
            >
              <Icon icon="mingcute:settings-3-line" width={15} />
            </button>
          </div>
        </div>

        {/* Segmented Control Tabs */}
        <div className="px-3 pb-2.5">
          <div className="grid grid-cols-3 rounded-xl bg-hover2/80 p-1 text-[12px]">
            {(
              [
                { key: 'capture', label: '速记', icon: 'hugeicons:bulb' },
                { key: 'todos', label: `待办${todos.length ? ` ${todos.length}` : ''}`, icon: 'hugeicons:task-done-02' },
                { key: 'recent', label: '最近', icon: 'mingcute:time-line' },
              ] as const
            ).map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => {
                  setTab(item.key);
                  if (item.key === 'capture') focusInput();
                }}
                className={`flex items-center justify-center gap-1 rounded-lg py-1.5 font-medium transition-all ${
                  tab === item.key ? 'bg-surface text-foreground shadow-sm' : 'text-muted2 hover:text-foreground'
                }`}
              >
                <Icon icon={item.icon} width={13} />
                <span>{item.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto px-3 pb-2">
          {tab === 'capture' && (
            <div className="flex h-full flex-col gap-2.5">
              <div className="flex flex-col rounded-xl border border-line bg-list/60 p-2.5 focus-within:border-gold/60 transition-colors">
                <textarea
                  ref={textareaRef}
                  rows={5}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="记下想法、灵感或随手备忘，支持 #标签…"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      handleSave();
                    }
                  }}
                  className="w-full resize-none bg-transparent text-[13px] leading-5 outline-none placeholder:text-subtle"
                />
                <div className="mt-2 flex items-center justify-between pt-1.5 border-t border-divider2">
                  <div className="flex items-center gap-1 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setNoteType('spark')}
                      className={`rounded-md px-2 py-0.5 transition-colors ${noteType === 'spark' ? 'bg-selected text-foreground font-medium' : 'text-subtle hover:bg-hover2'}`}
                    >
                      闪念
                    </button>
                    <button
                      type="button"
                      onClick={() => setNoteType('note')}
                      className={`rounded-md px-2 py-0.5 transition-colors ${noteType === 'note' ? 'bg-selected text-foreground font-medium' : 'text-subtle hover:bg-hover2'}`}
                    >
                      笔记
                    </button>
                  </div>
                  <div className="flex items-center gap-1">
                    <VoiceRecordButton onResult={(spoken) => setText((prev) => (prev.trim() ? `${prev.trim()} ${spoken}` : spoken))} />
                    <Button size="sm" color="primary" className="h-7 min-w-0 px-3 text-[12px]" isDisabled={!text.trim()} isLoading={saving} onPress={handleSave}>
                      保存 ⌘↩
                    </Button>
                  </div>
                </div>
              </div>

              {recent.length > 0 && (
                <div className="flex flex-col gap-1">
                  <div className="px-1 text-[11px] text-subtle">刚刚记录</div>
                  {recent.slice(0, 3).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => openRoute(item.type === 0 ? `/sparks?id=${item.id}` : `/notes?id=${item.id}`)}
                      className="group flex items-start gap-2 rounded-xl border border-transparent bg-list/50 px-2.5 py-2 text-left hover:border-line hover:bg-hover2/70 transition-colors"
                    >
                      <Icon icon={item.type === 0 ? 'hugeicons:bulb' : 'hugeicons:note-edit'} width={14} className="mt-0.5 shrink-0 text-subtle" />
                      <span className="min-w-0 flex-1 line-clamp-1 group-hover:line-clamp-none break-words text-[12px] leading-relaxed">{item.title}</span>
                      <span className="mt-0.5 shrink-0 text-[10px] text-subtle">{dayjs(item.updatedAt).format('HH:mm')}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'todos' && (
            <div className="flex flex-col gap-2">
              <div className="flex items-center gap-1.5 rounded-xl border border-line bg-list/60 px-2.5 py-1.5">
                <Icon icon="mingcute:add-line" width={15} className="text-subtle shrink-0" />
                <input
                  value={newTodo}
                  onChange={(e) => setNewTodo(e.target.value)}
                  placeholder="快速添加待办，回车保存…"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.nativeEvent.isComposing) handleAddTodo();
                  }}
                  className="min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:text-subtle"
                />
              </div>
              {loading && !todos.length ? (
                <div className="flex justify-center py-8">
                  <Spinner size="sm" />
                </div>
              ) : !todos.length ? (
                <div className="py-10 text-center text-[12px] text-subtle">暂无未完成待办</div>
              ) : (
                <div className="flex flex-col gap-1.5">
                  {todos.map((item) => {
                    const isEditing = editingId === item.id;
                    if (isEditing) {
                      return (
                        <div
                          key={item.id}
                          className="rounded-xl border border-primary/40 bg-card p-3 shadow-sm space-y-2"
                        >
                          <textarea
                            rows={2}
                            autoFocus
                            value={editTitle}
                            onChange={(e) => setEditTitle(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && !e.nativeEvent.isComposing) {
                                e.preventDefault();
                                handleSaveEditTodo(item);
                              } else if (e.key === 'Escape') {
                                e.stopPropagation();
                                setEditingId(null);
                              }
                            }}
                            placeholder="待办标题…"
                            className="w-full resize-none bg-transparent text-[13px] font-medium leading-relaxed text-foreground outline-none placeholder:text-subtle"
                          />
                          <textarea
                            rows={2}
                            value={editDesc}
                            onChange={(e) => setEditDesc(e.target.value)}
                            placeholder="添加备注（可选）…"
                            className="w-full resize-none rounded-lg bg-list/70 px-2.5 py-1.5 text-[12px] leading-relaxed text-foreground/90 outline-none placeholder:text-subtle"
                          />
                          <div className="flex items-center justify-between pt-1">
                            <div className="flex items-center gap-1">
                              {[
                                { p: 0, label: '无', cls: 'text-subtle' },
                                { p: 1, label: '低', cls: 'text-sky-500' },
                                { p: 2, label: '中', cls: 'text-amber-500' },
                                { p: 3, label: '高', cls: 'text-red-500' },
                              ].map((opt) => (
                                <button
                                  key={opt.p}
                                  type="button"
                                  onClick={() => setEditPriority(opt.p)}
                                  className={`rounded-md px-1.5 py-0.5 text-[11px] transition-colors ${
                                    editPriority === opt.p
                                      ? 'bg-primary/12 text-primary font-semibold'
                                      : `${opt.cls} hover:bg-hover2`
                                  }`}
                                >
                                  {opt.label}
                                </button>
                              ))}
                            </div>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                title="删除"
                                onClick={() => handleDeleteTodo(item.id)}
                                className="rounded-md p-1 text-subtle hover:bg-red-500/10 hover:text-red-500 transition-colors"
                              >
                                <Icon icon="hugeicons:delete-02" width={14} />
                              </button>
                              <button
                                type="button"
                                title="在主窗口中打开"
                                onClick={() => openRoute(`/tasks?id=${item.id}`)}
                                className="rounded-md p-1 text-subtle hover:bg-hover2 hover:text-foreground transition-colors"
                              >
                                <Icon icon="mingcute:external-link-line" width={14} />
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingId(null)}
                                className="rounded-md px-2 py-1 text-[11px] text-subtle hover:bg-hover2 hover:text-foreground transition-colors"
                              >
                                取消
                              </button>
                              <button
                                type="button"
                                disabled={!editTitle.trim() || editSaving}
                                onClick={() => handleSaveEditTodo(item)}
                                className="rounded-md bg-primary px-2.5 py-1 text-[11px] font-medium text-primary-foreground disabled:opacity-50"
                              >
                                保存
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    }

                    return (
                      <div
                        key={item.id}
                        className="group flex items-start gap-2.5 rounded-xl border border-transparent bg-list/50 px-2.5 py-2 hover:border-line hover:bg-card hover:shadow-[0_1px_3px_rgba(15,23,42,0.04)] transition-all"
                      >
                        <button
                          type="button"
                          onClick={() => handleToggleTodo(item)}
                          className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-subtle/60 hover:border-primary hover:bg-primary/10 transition-colors"
                          title="标记完成"
                        />
                        <button
                          type="button"
                          onClick={() => startEditTodo(item)}
                          className="min-w-0 flex-1 text-left"
                        >
                          <div className="line-clamp-1 group-hover:line-clamp-none break-words text-[13px] leading-relaxed text-foreground">
                            {item.priority === 3 && <span className="mr-1 font-bold text-red-500">!!</span>}
                            {item.priority === 2 && <span className="mr-1 font-bold text-amber-500">!</span>}
                            {item.title}
                          </div>
                          {item.description && (
                            <div className="hidden group-hover:block mt-0.5 text-[11px] leading-relaxed text-subtle break-words">
                              {item.description}
                            </div>
                          )}
                        </button>
                        {item.dueAt && (
                          <span className="mt-0.5 shrink-0 text-[10px] text-subtle">{dayjs(item.dueAt).format('MM-DD')}</span>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {tab === 'recent' && (
            <div className="flex flex-col gap-1">
              {loading && !recent.length ? (
                <div className="flex justify-center py-8">
                  <Spinner size="sm" />
                </div>
              ) : !recent.length ? (
                <div className="py-10 text-center text-[12px] text-subtle">暂无最近记录</div>
              ) : (
                recent.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => openRoute(item.type === 0 ? `/sparks?id=${item.id}` : `/notes?id=${item.id}`)}
                    className="group flex items-start gap-2.5 rounded-xl border border-transparent bg-list/50 px-3 py-2 text-left hover:border-line hover:bg-card transition-all"
                  >
                    <Icon
                      icon={item.type === 0 ? 'hugeicons:bulb' : 'hugeicons:note-edit'}
                      width={15}
                      className="mt-0.5 shrink-0 text-subtle"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="line-clamp-1 group-hover:line-clamp-none break-words text-[13px] font-medium leading-relaxed">{item.title}</div>
                      {item.snippet && <div className="line-clamp-1 group-hover:line-clamp-3 break-words text-[11px] leading-relaxed text-subtle">{item.snippet}</div>}
                    </div>
                    <span className="mt-0.5 shrink-0 text-[10px] text-subtle">{dayjs(item.updatedAt).format('MM-DD')}</span>
                  </button>
                ))
              )}
            </div>
          )}
        </div>

        {/* Footer (CC Switch / magpie style) */}
        <div className="flex items-center justify-between border-t border-divider2 px-3.5 py-2.5 text-[12px] text-muted2 select-none">
          <button
            type="button"
            onClick={() => invoke('open_main_window').catch(() => {})}
            className="flex items-center gap-1.5 rounded-lg px-2 py-1 hover:bg-hover2 hover:text-foreground transition-colors"
          >
            <Icon icon="mingcute:external-link-line" width={14} />
            <span>打开主窗口</span>
          </button>
          <span className="rounded bg-hover2 px-1.5 py-0.5 font-mono text-[10px] text-subtle" title="全局快速记录快捷键">
            {shortcut}
          </span>
          <button
            type="button"
            onClick={() => invoke('quit_app').catch(() => {})}
            className="flex items-center gap-1 rounded-lg px-2 py-1 hover:bg-danger/15 hover:text-danger transition-colors"
          >
            <Icon icon="mingcute:power-line" width={14} />
            <span>退出</span>
          </button>
        </div>
      </div>
    </div>
  );
});

export default QuickNotePage;
