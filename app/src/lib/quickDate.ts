import dayjs from 'dayjs';

/**
 * Quick-add date suffix: "写周报 明天" / "交方案 12-20" / "call bob tomorrow".
 * Returns the title without the suffix and the due date (noon, all-day) if one was found.
 */
export function parseQuickAdd(text: string, now = dayjs()): { title: string; dueAt?: Date } {
  const m = text.match(/\s+(今天|明天|后天|today|tomorrow|(\d{4}-)?\d{1,2}-\d{1,2})$/i);
  if (!m) return { title: text };
  const token = m[1]!.toLowerCase();
  const today = now.startOf('day').hour(12);
  let due: dayjs.Dayjs | undefined;
  if (token === '今天' || token === 'today') due = today;
  else if (token === '明天' || token === 'tomorrow') due = today.add(1, 'day');
  else if (token === '后天') due = today.add(2, 'day');
  else {
    const parsed = dayjs(token.length <= 5 ? `${today.year()}-${token}` : token);
    if (parsed.isValid()) due = parsed.startOf('day').hour(12);
  }
  return due ? { title: text.slice(0, m.index).trim(), dueAt: due.toDate() } : { title: text };
}
