/** Sample content for a new account: enough to see how notebooks, links, projects, tasks and sparks fit together. */

export type SampleNote = { key: string; title: string; content: string; notebook: string | null; starred?: boolean; pinned?: boolean; color?: string; remindTomorrow?: boolean };
export type SampleData = {
  shelves: { name: string; notebooks: { name: string; icon: string; children?: { name: string; icon: string }[] }[] }[];
  notes: SampleNote[];
  sparks: { content: string; kind: string }[];
  project: { name: string; icon: string; description: string; notes: string[]; tasks: { title: string; done?: boolean; dueInDays?: number }[]; link: { url: string; title: string } };
  smart: { name: string };
  welcomeKey: string;
};

const ZH: SampleData = {
  shelves: [
    { name: '工作', notebooks: [{ name: '产品', icon: '📐', children: [{ name: '调研', icon: '🔍' }] }, { name: '会议记录', icon: '🗓️' }] },
    { name: '生活', notebooks: [{ name: '读书', icon: '📚' }] },
  ],
  welcomeKey: 'welcome',
  notes: [
    {
      key: 'welcome',
      title: '欢迎使用夕拾',
      notebook: null,
      pinned: true,
      starred: true,
      color: 'yellow',
      content: `夕拾是你自己的笔记工作台：白天随手记，傍晚再收拾。这几篇示例可以随便改、随便删。

### 先试试这几件事

- [ ] 按 ⌘K（Windows 是 Ctrl+K）搜索任何东西
- [ ] 按 ⌥N（Alt+N）随手记一条闪念
- [ ] 在正文里输入空格加 [[，链接到另一篇笔记，比如 [[Q1 路线图]]
- [ ] 点左上角「今天」，打开今天的日记
- [ ] 在笔记列表的 + 旁边，用模板新建一篇会议记录

### 各个模块

- **笔记**：笔记本可以多级，用「抽屉」分组；智能笔记本按规则自动收集笔记
- **待办**：清单、看板、周视图和日视图
- **项目**：把一件事的文档、任务、文件和链接放在一起，看看 [[周会纪要]] 属于哪个项目
- **闪念**：先记下来，自动分类，再合并成笔记或转成待办
- **报告**：AI 周报、月报，能对比不同版本

### 数据是你的

在「设置 → 数据与备份」可以一键导出全部笔记（Markdown，能直接用 Obsidian 打开），也能从 Obsidian 导入。

#夕拾`,
    },
    {
      key: 'roadmap',
      title: 'Q1 路线图',
      notebook: '产品',
      color: 'blue',
      starred: true,
      content: `## 目标

让「记下来」到「整理好」之间少走一步。

## 要做的事

- [x] 笔记本和抽屉
- [x] 智能笔记本
- [ ] 提醒推送到手机
- [ ] 桌面客户端

## 衡量

| 指标 | 现在 | 目标 |
| --- | --- | --- |
| 每周记录天数 | 3 | 5 |
| 闪念整理率 | 40% | 70% |

讨论记录见 [[周会纪要]]。

#规划`,
    },
    {
      key: 'meeting',
      title: '周会纪要',
      notebook: '会议记录',
      color: 'orange',
      remindTomorrow: true,
      content: `**参会**：产品、设计、后端

### 决定

1. 先做网页端提醒，再做系统通知
2. 周报改成后台定时生成

### 待办

- [ ] 出提醒弹窗设计稿
- [ ] 评估定时任务的数据库压力

对照 [[Q1 路线图]] 和 [[竞品笔记]] 再过一遍。

#会议`,
    },
    {
      key: 'research',
      title: '竞品笔记',
      notebook: '调研',
      content: `三种常见的笔记方式，重点看**整理成本**：

- 卡片式：记得快，但难回顾
- 文档式：结构清楚，但起步慢
- 大纲式：适合已经想清楚的人

结论：先快速记，再定期收拾。

#调研`,
    },
    {
      key: 'book',
      title: '《深度工作》摘录',
      notebook: '读书',
      color: 'green',
      content: `> 专注是一种可以训练的能力。

- 把一天切成整块时间，碎片时间只处理浅层事务
- 每天固定时间关掉通知
- 用「收尾仪式」结束一天的工作

#读书`,
    },
  ],
  sparks: [
    { content: '如果提醒能推到手机上，会议前十分钟提醒就够了', kind: 'idea' },
    { content: '闪念整理率按条数算还是按天算？', kind: 'question' },
    { content: '明天上午把提醒弹窗的设计稿发给设计', kind: 'action' },
  ],
  project: {
    name: '示例项目：上线 1.0',
    icon: '🚀',
    description: '把一件事相关的文档、任务、文件和链接放在一起。这是个示例，可以删掉。',
    notes: ['roadmap', 'meeting'],
    tasks: [{ title: '整理发布说明', done: true }, { title: '录 30 秒介绍视频', dueInDays: 3 }, { title: '检查中英文界面', dueInDays: 5 }],
    link: { url: 'https://github.com/CoderXiaopang/xishi', title: '夕拾代码仓库' },
  },
  smart: { name: '最近一周的收藏' },
};

const EN: SampleData = {
  shelves: [
    { name: 'Work', notebooks: [{ name: 'Product', icon: '📐', children: [{ name: 'Research', icon: '🔍' }] }, { name: 'Meetings', icon: '🗓️' }] },
    { name: 'Life', notebooks: [{ name: 'Reading', icon: '📚' }] },
  ],
  welcomeKey: 'welcome',
  notes: [
    {
      key: 'welcome',
      title: 'Welcome to Xishi',
      notebook: null,
      pinned: true,
      starred: true,
      color: 'yellow',
      content: `Xishi is your own notes workspace: jot things down by day, gather them up at dusk. Edit or delete these samples as you like.

### Try these first

- [ ] Press ⌘K (Ctrl+K on Windows) to search anything
- [ ] Press ⌥N (Alt+N) to capture a quick thought
- [ ] Type a space and [[ in a note to link another one, like [[Q1 roadmap]]
- [ ] Click "Today" at the top left to open today's note
- [ ] Use the arrow next to + in the note list to start from a template

### The modules

- **Notes**: nested notebooks grouped in drawers; smart notebooks collect notes by rules
- **To-dos**: list, board, week and day views
- **Projects**: the docs, tasks, files and links of one piece of work — see which one [[Weekly sync]] is in
- **Sparks**: write it down first; it sorts itself; merge into notes or turn into to-dos
- **Reports**: AI weekly and monthly reports, with versions you can compare

### Your data is yours

Settings → Backup & data exports everything as Markdown (opens in Obsidian) and imports Obsidian vaults.

#xishi`,
    },
    {
      key: 'roadmap',
      title: 'Q1 roadmap',
      notebook: 'Product',
      color: 'blue',
      starred: true,
      content: `## Goal

One step fewer between writing it down and having it sorted.

## To do

- [x] Notebooks and drawers
- [x] Smart notebooks
- [ ] Reminders on the phone
- [ ] Desktop app

## Measures

| Measure | Now | Target |
| --- | --- | --- |
| Days a week with notes | 3 | 5 |
| Sparks sorted | 40% | 70% |

Discussed in [[Weekly sync]].

#planning`,
    },
    {
      key: 'meeting',
      title: 'Weekly sync',
      notebook: 'Meetings',
      color: 'orange',
      remindTomorrow: true,
      content: `**Who**: product, design, backend

### Decisions

1. Web reminders first, system notifications later
2. Weekly reports are generated in the background

### Action items

- [ ] Design the reminder popup
- [ ] Check the database load of scheduled jobs

Compare with [[Q1 roadmap]] and [[Research notes]].

#meeting`,
    },
    {
      key: 'research',
      title: 'Research notes',
      notebook: 'Research',
      content: `Three common ways to take notes, judged by **how much tidying they need**:

- Cards: quick to write, hard to review
- Documents: clear structure, slow to start
- Outlines: for people who already know what they think

Takeaway: capture fast, tidy up regularly.

#research`,
    },
    {
      key: 'book',
      title: 'Deep Work — notes',
      notebook: 'Reading',
      color: 'green',
      content: `> Focus is a skill you can train.

- Cut the day into blocks; leave small gaps for shallow work
- Turn notifications off at fixed times
- End the day with a shutdown ritual

#reading`,
    },
  ],
  sparks: [
    { content: 'If reminders reached the phone, ten minutes before a meeting would be enough', kind: 'idea' },
    { content: 'Should we count sparks sorted per item or per day?', kind: 'question' },
    { content: 'Send the reminder popup design to the designer tomorrow morning', kind: 'action' },
  ],
  project: {
    name: 'Sample project: ship 1.0',
    icon: '🚀',
    description: 'The docs, tasks, files and links of one piece of work in one place. This is a sample; delete it any time.',
    notes: ['roadmap', 'meeting'],
    tasks: [{ title: 'Write the release notes', done: true }, { title: 'Record a 30-second intro', dueInDays: 3 }, { title: 'Check the Chinese and English UI', dueInDays: 5 }],
    link: { url: 'https://github.com/CoderXiaopang/xishi', title: 'Xishi source code' },
  },
  smart: { name: 'Starred this week' },
};

export const sampleData = (lang: 'zh' | 'en') => (lang === 'zh' ? ZH : EN);
