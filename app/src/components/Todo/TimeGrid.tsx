import { useEffect, useMemo, useRef, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { useTranslation } from 'react-i18next';
import dayjs from 'dayjs';
import { Tab, Tabs } from '@heroui/react';
import { RootStore } from '@/store';
import { CalendarMode, TodoItem, TodoStore } from '@/store/todoStore';
import { Icon } from '@/components/Common/Iconify/icons';
import { dragRange, layoutDay, snapMinutes, taskSpan } from '@shared/lib/timeGrid';
import { showTaskEditor } from './TaskEditor';

const store = () => RootStore.Get(TodoStore);
const HOUR_PX = 48;
const MIN_PX = HOUR_PX / 60;

export const calendarDays = (mode: CalendarMode, anchor: Date) => {
  if (mode === 'day') return [dayjs(anchor).startOf('day')];
  const a = dayjs(anchor).startOf('day');
  const monday = a.subtract((a.day() + 6) % 7, 'day');
  return Array.from({ length: 7 }, (_, i) => monday.add(i, 'day'));
};

/** Title, mode switch and navigation shared by month, week and day views. */
export const CalendarHeader = observer(() => {
  const { t, i18n } = useTranslation();
  const mode = (store().calendarMode.value ?? 'month') as CalendarMode;
  let title: string;
  if (mode === 'month') title = dayjs(store().calendarMonth).format('YYYY-MM');
  else if (mode === 'day') {
    const d = dayjs(store().calendarAnchor);
    title = `${d.format('YYYY-MM-DD')} ${new Intl.DateTimeFormat(i18n.language, { weekday: 'short' }).format(d.toDate())}`;
  } else {
    const days = calendarDays('week', store().calendarAnchor);
    title = `${days[0]!.format('YYYY-MM-DD')} ~ ${days[6]!.format('MM-DD')}`;
  }
  return (
    <div className="flex flex-wrap items-center gap-2 mb-2">
      <span className="text-lg font-bold tabular-nums">{title}</span>
      <Icon icon="mingcute:left-line" width={20} className="cursor-pointer hover:text-primary" onClick={() => store().shiftCalendar(-1)} />
      <Icon icon="mingcute:right-line" width={20} className="cursor-pointer hover:text-primary" onClick={() => store().shiftCalendar(1)} />
      <span className="text-xs text-desc cursor-pointer hover:text-primary" onClick={() => store().goToday()}>
        {t('today')}
      </span>
      <Tabs size="sm" className="ml-auto" selectedKey={mode} onSelectionChange={(k) => store().calendarMode.setValue(k as CalendarMode)}>
        <Tab key="month" title={t('calendar-month')} />
        <Tab key="week" title={t('calendar-week')} />
        <Tab key="day" title={t('calendar-day')} />
      </Tabs>
    </div>
  );
});

type Drag =
  | { kind: 'create'; day: number; a: number; b: number }
  | { kind: 'move'; id: number; grab: number; day: number; start: number; duration: number; moved: boolean }
  | { kind: 'resize'; id: number; day: number; start: number; end: number };

const blockColor = (item: TodoItem) =>
  item.status === 'done'
    ? 'bg-default-100 text-desc line-through'
    : item.priority >= 3
      ? 'bg-red-500/20 border-red-500'
      : item.priority === 2
        ? 'bg-amber-500/20 border-amber-500'
        : 'bg-primary/15 border-primary';

const fmtMin = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

/**
 * Week / day view on a 24h time axis. Drag on empty space to create a task for that time range,
 * drag a task to move it (also across days), drag its bottom edge to change the end time.
 */
export const TimeGridView = observer(() => {
  const { t, i18n } = useTranslation();
  const mode = (store().calendarMode.value ?? 'week') as CalendarMode;
  const days = calendarDays(mode, store().calendarAnchor);
  const scrollRef = useRef<HTMLDivElement>(null);
  const colsRef = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragRef = useRef<Drag | null>(null);
  const [now, setNow] = useState(dayjs());
  dragRef.current = drag;

  useEffect(() => {
    const timer = setInterval(() => setNow(dayjs()), 60_000);
    return () => clearInterval(timer);
  }, []);

  // start the day around 8:00, or an hour before the current time when today is shown
  useEffect(() => {
    const showsToday = days.some((d) => d.isSame(dayjs(), 'day'));
    const hour = showsToday ? Math.max(0, Math.min(dayjs().hour() - 1, 8)) : 8;
    scrollRef.current?.scrollTo({ top: hour * HOUR_PX });
  }, [mode]);

  const allDayByDay = useMemo(() => {
    const map = new Map<string, TodoItem[]>();
    for (const item of store().filtered) {
      if (!item.dueAt || !item.allDay) continue;
      const key = dayjs(item.dueAt).format('YYYY-MM-DD');
      map.set(key, [...(map.get(key) ?? []), item]);
    }
    return map;
  }, [store().filtered]);

  const timed = store().filtered.filter((x) => taskSpan(x));

  /** pointer position → (day index, minute of day) */
  const locate = (e: { clientX: number; clientY: number }) => {
    const rect = colsRef.current!.getBoundingClientRect();
    const day = Math.max(0, Math.min(days.length - 1, Math.floor(((e.clientX - rect.left) / rect.width) * days.length)));
    const minute = Math.max(0, Math.min(24 * 60, (e.clientY - rect.top) / MIN_PX));
    return { day, minute };
  };

  useEffect(() => {
    if (!drag) return;
    const onMove = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d) return;
      const { day, minute } = locate(e);
      if (d.kind === 'create') setDrag({ ...d, b: minute });
      else if (d.kind === 'move') {
        // ignore jitter so a click still opens the task
        if (!d.moved && day === d.day && Math.abs(minute - d.grab - d.start) < 6) return;
        const start = snapMinutes(Math.min(24 * 60 - d.duration, Math.max(0, minute - d.grab)));
        if (start !== d.start || day !== d.day) setDrag({ ...d, day, start, moved: true });
      } else setDrag({ ...d, end: Math.max(d.start + 15, snapMinutes(minute)) });
    };
    const onUp = () => {
      const d = dragRef.current;
      setDrag(null);
      if (!d) return;
      if (d.kind === 'create') {
        // a plain click makes a 30 minute slot, a drag uses the dragged range
        const { from, to } = Math.abs(d.b - d.a) < 5 ? dragRange(d.a - 0.0001, d.a + 30) : dragRange(d.a, d.b);
        const base = days[d.day]!;
        showTaskEditor(undefined, { startAt: base.add(from, 'minute').toDate(), dueAt: base.add(to, 'minute').toDate(), allDay: false });
        return;
      }
      const item = store().items.find((x) => x.id === d.id);
      if (!item) return;
      if (d.kind === 'move') {
        if (!d.moved) return showTaskEditor(item);
        const base = days[d.day]!;
        store().update(item.id, { startAt: base.add(d.start, 'minute').toDate(), dueAt: base.add(d.start + d.duration, 'minute').toDate(), allDay: false });
      } else {
        const base = days[d.day]!;
        store().update(item.id, { startAt: base.add(d.start, 'minute').toDate(), dueAt: base.add(d.end, 'minute').toDate(), allDay: false });
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp, { once: true });
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [!!drag]);

  const weekdayFmt = new Intl.DateTimeFormat(i18n.language, { weekday: 'short' });
  const today = dayjs();
  const draggedId = drag && drag.kind !== 'create' ? drag.id : null;

  return (
    <div className="rounded-2xl border border-border/60 overflow-hidden select-none">
      {/* day headers + all-day row */}
      <div className="flex border-b border-border/60 bg-sencondbackground">
        <div className="w-12 shrink-0 text-[10px] text-desc flex items-end justify-end pr-1 pb-1">{t('all-day')}</div>
        <div className="flex-1 grid" style={{ gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }}>
          {days.map((d) => {
            const key = d.format('YYYY-MM-DD');
            const isToday = d.isSame(today, 'day');
            const items = allDayByDay.get(key) ?? [];
            return (
              <div key={key} className="border-l border-border/40 px-1 pb-1 min-w-0" onDoubleClick={() => showTaskEditor(undefined, { dueAt: d.hour(12).toDate(), allDay: true })}>
                <div
                  className={`text-xs py-1 text-center cursor-pointer ${isToday ? 'text-primary font-bold' : 'text-desc'}`}
                  onClick={() => mode === 'week' && store().openDay(d.toDate())}
                >
                  {weekdayFmt.format(d.toDate())} <span className={`inline-flex w-5 h-5 items-center justify-center rounded-full ${isToday ? 'bg-primary text-primary-foreground' : ''}`}>{d.date()}</span>
                </div>
                <div className="flex flex-col gap-0.5 min-h-[20px]">
                  {items.map((item) => (
                    <div key={item.id} onClick={() => showTaskEditor(item)} title={item.title} className={`truncate rounded px-1 text-[11px] leading-5 cursor-pointer ${blockColor(item)}`}>
                      {item.title}
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* time axis */}
      <div ref={scrollRef} className="relative overflow-y-auto" style={{ height: 'calc(100vh - 260px)', minHeight: 360 }}>
        <div className="flex" style={{ height: 24 * HOUR_PX }}>
          <div className="w-12 shrink-0 relative">
            {Array.from({ length: 23 }, (_, i) => (
              <div key={i} className="absolute right-1 text-[10px] text-desc -translate-y-1/2 tabular-nums" style={{ top: (i + 1) * HOUR_PX }}>
                {fmtMin((i + 1) * 60)}
              </div>
            ))}
          </div>
          <div ref={colsRef} className="flex-1 grid relative" style={{ gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }}>
            {days.map((d, dayIdx) => {
              const dayStart = d.valueOf();
              const placed = layoutDay(
                timed.filter((x) => x.id !== draggedId),
                dayStart,
              );
              const isToday = d.isSame(today, 'day');
              return (
                <div
                  key={d.format('YYYY-MM-DD')}
                  className={`relative border-l border-border/40 ${isToday ? 'bg-primary/[0.03]' : ''}`}
                  style={{ backgroundImage: `repeating-linear-gradient(to bottom, transparent 0, transparent ${HOUR_PX - 1}px, hsl(var(--heroui-default-200) / 0.6) ${HOUR_PX - 1}px, hsl(var(--heroui-default-200) / 0.6) ${HOUR_PX}px)` }}
                  onPointerDown={(e) => {
                    if (e.button !== 0 || e.target !== e.currentTarget) return;
                    e.preventDefault();
                    const { minute } = locate(e);
                    setDrag({ kind: 'create', day: dayIdx, a: minute, b: minute });
                  }}
                >
                  {placed.map((p) => {
                    const top = (p.start - dayStart) / 60_000;
                    const height = Math.max(18, ((p.end - p.start) / 60_000) * MIN_PX);
                    return (
                      <div
                        key={p.item.id}
                        title={p.item.title}
                        className={`absolute rounded-md border-l-2 px-1 text-[11px] leading-4 overflow-hidden cursor-grab active:cursor-grabbing ${blockColor(p.item)}`}
                        style={{ top: top * MIN_PX, height, left: `calc(${(p.col / p.cols) * 100}% + 2px)`, width: `calc(${100 / p.cols}% - 4px)` }}
                        onPointerDown={(e) => {
                          if (e.button !== 0) return;
                          e.preventDefault();
                          e.stopPropagation();
                          const span = taskSpan(p.item)!;
                          const startMin = Math.round((span.start - dayStart) / 60_000);
                          const { minute } = locate(e);
                          setDrag({ kind: 'move', id: p.item.id, grab: minute - startMin, day: dayIdx, start: startMin, duration: Math.round((span.end - span.start) / 60_000), moved: false });
                        }}
                      >
                        <div className="font-medium truncate">{p.item.title}</div>
                        {height > 30 && <div className="opacity-70 tabular-nums">{dayjs(p.start).format('HH:mm')} – {dayjs(p.end).format('HH:mm')}</div>}
                        <div
                          className="absolute left-0 right-0 bottom-0 h-1.5 cursor-ns-resize"
                          onPointerDown={(e) => {
                            if (e.button !== 0) return;
                            e.preventDefault();
                            e.stopPropagation();
                            const span = taskSpan(p.item)!;
                            const startMin = Math.round((span.start - dayStart) / 60_000);
                            setDrag({ kind: 'resize', id: p.item.id, day: dayIdx, start: startMin, end: startMin + Math.round((span.end - span.start) / 60_000) });
                          }}
                        />
                      </div>
                    );
                  })}

                  {/* drag preview */}
                  {drag && drag.day === dayIdx && <DragGhost drag={drag} title={drag.kind === 'create' ? '' : store().items.find((x) => x.id === drag.id)?.title ?? ''} />}

                  {isToday && (
                    <div className="absolute left-0 right-0 h-0 border-t-2 border-red-500 pointer-events-none z-10" style={{ top: (now.hour() * 60 + now.minute()) * MIN_PX }}>
                      <div className="absolute -left-1 -top-[5px] w-2 h-2 rounded-full bg-red-500" />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
      <div className="text-xs text-desc px-3 py-1.5 border-t border-border/60">{t('time-grid-hint')}</div>
    </div>
  );
});

const DragGhost = ({ drag, title }: { drag: Drag; title: string }) => {
  let from: number, to: number;
  if (drag.kind === 'create') ({ from, to } = Math.abs(drag.b - drag.a) < 5 ? dragRange(drag.a - 0.0001, drag.a + 30) : dragRange(drag.a, drag.b));
  else if (drag.kind === 'move') (from = drag.start), (to = drag.start + drag.duration);
  else (from = drag.start), (to = drag.end);
  return (
    <div
      className="absolute left-0.5 right-0.5 rounded-md border-2 border-dashed border-primary bg-primary/20 px-1 text-[11px] leading-4 pointer-events-none z-20"
      style={{ top: from * MIN_PX, height: Math.max(18, (to - from) * MIN_PX) }}
    >
      {title && <div className="font-medium truncate">{title}</div>}
      <div className="tabular-nums">
        {fmtMin(from)} – {fmtMin(to)}
      </div>
    </div>
  );
};
