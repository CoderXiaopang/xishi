/** Note templates: a few built in, plus the user's own. {{date}} and friends are filled in on use. */

export type Lang = 'zh' | 'en';
export type TemplateDef = { key: string; icon: string; name: string; title: string; content: string };

const BUILTIN: Record<Lang, TemplateDef[]> = {
  zh: [
    {
      key: 'meeting',
      icon: '🗓️',
      name: '会议记录',
      title: '{{date}} 会议',
      content: '**时间**：{{date}} {{time}}\n**参会**：\n\n### 议题\n\n- 议题一\n\n### 决定\n\n1. 决定一\n\n### 待办\n\n- [ ] 待办一\n\n#会议',
    },
    {
      key: 'weekly',
      icon: '📅',
      name: '周计划',
      title: '第 {{week}} 周计划',
      content: '### 本周重点\n\n1. 重点一\n2. 重点二\n3. 重点三\n\n### 要完成的事\n\n- [ ] 第一件事\n\n### 回顾\n\n- 做得好的：\n- 要改进的：\n\n#周计划',
    },
    {
      key: 'reading',
      icon: '📚',
      name: '读书笔记',
      title: '《》读书笔记',
      content: '**作者**：\n**读完于**：{{date}}\n\n### 一句话总结\n\n\n### 摘录\n\n> 摘录的句子\n\n### 我的想法\n\n\n#读书',
    },
    {
      key: 'daily',
      icon: '☀️',
      name: '日记',
      title: '{{date}} {{weekday}}',
      content: '### 今天最重要的三件事\n\n- [ ] 第一件事\n- [ ] 第二件事\n- [ ] 第三件事\n\n### 记录\n\n\n### 今天的收获\n\n',
    },
  ],
  en: [
    {
      key: 'meeting',
      icon: '🗓️',
      name: 'Meeting notes',
      title: 'Meeting {{date}}',
      content: '**When**: {{date}} {{time}}\n**Who**: \n\n### Agenda\n\n- First topic\n\n### Decisions\n\n1. First decision\n\n### Action items\n\n- [ ] First action\n\n#meeting',
    },
    {
      key: 'weekly',
      icon: '📅',
      name: 'Weekly plan',
      title: 'Week {{week}} plan',
      content: '### Focus this week\n\n1. Focus one\n2. Focus two\n3. Focus three\n\n### To do\n\n- [ ] First thing\n\n### Review\n\n- Went well: \n- To improve: \n\n#weekly',
    },
    {
      key: 'reading',
      icon: '📚',
      name: 'Reading notes',
      title: 'Notes on ',
      content: '**Author**: \n**Finished**: {{date}}\n\n### In one sentence\n\n\n### Quotes\n\n> A line worth keeping\n\n### My thoughts\n\n\n#reading',
    },
    {
      key: 'daily',
      icon: '☀️',
      name: 'Journal',
      title: '{{date}} {{weekday}}',
      content: '### Top three today\n\n- [ ] First thing\n- [ ] Second thing\n- [ ] Third thing\n\n### Notes\n\n\n### What I learned\n\n',
    },
  ],
};

export const builtinTemplates = (lang: Lang) => BUILTIN[lang];

const WEEKDAYS: Record<Lang, string[]> = {
  zh: ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'],
  en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
};

const pad = (n: number) => String(n).padStart(2, '0');

/** Local calendar date as YYYY-MM-DD. */
export const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** ISO week number (weeks start on Monday). */
export function isoWeek(d: Date) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return Math.ceil(((t.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
}

/** Fill {{date}} {{time}} {{weekday}} {{week}} {{year}} {{month}} {{day}}. Unknown {{x}} stay as they are. */
export function renderTemplate(text: string, now: Date, lang: Lang) {
  const vars: Record<string, string> = {
    date: ymd(now),
    time: `${pad(now.getHours())}:${pad(now.getMinutes())}`,
    weekday: WEEKDAYS[lang][now.getDay()]!,
    week: String(isoWeek(now)),
    year: String(now.getFullYear()),
    month: pad(now.getMonth() + 1),
    day: pad(now.getDate()),
  };
  return text.replace(/\{\{\s*(\w+)\s*\}\}/g, (m, k: string) => vars[k] ?? m);
}

/** The title a daily note gets. */
export const dailyTitle = (d: Date, lang: Lang) => renderTemplate('{{date}} {{weekday}}', d, lang);

export const isYmd = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(new Date(`${s}T00:00:00`).getTime());
