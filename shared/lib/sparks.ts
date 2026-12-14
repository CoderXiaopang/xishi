/**
 * Sparks: short captured thoughts. Each has one of six kinds, guessed on capture
 * (AI can refine it later) and changeable by hand. Related sparks and notes are
 * suggested by text similarity, which works without any AI model.
 */
export const SPARK_KINDS = ['idea', 'question', 'fact', 'action', 'quote', 'feeling'] as const;
export type SparkKind = (typeof SPARK_KINDS)[number];

export const isSparkKind = (k: unknown): k is SparkKind => typeof k === 'string' && (SPARK_KINDS as readonly string[]).includes(k);

/** Text without markdown noise, tags and links: what the thought actually says. */
export function sparkPlainText(md: string): string {
  return (md ?? '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/(^|\s)#[^\s#]+/g, ' ')
    .replace(/[*_`>~]+/g, ' ')
    .replace(/^\s*[-+]\s+(\[[ xX]\]\s*)?/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const QUOTE_RE = /^["“「『'‘].+["”」』'’]\s*(?:[-—–~]{1,2}\s*\S.*)?$|(?:^|\s)[-—–]{1,2}\s*\S[^。！？.!?]{0,30}$/;
const QUESTION_RE = /[?？]\s*$|^(为什么|为何|怎么|怎样|如何|是否|能否|可不可以|要不要|有没有|哪|什么|谁|why|how|what|when|where|which|who|should|could|can|is there|does|do)\b/i;
const ACTION_RE = /^(todo|待办|记得|别忘|别忘了|要|需要|得|该|明天|今天|今晚|下周|本周|周[一二三四五六日天]|尽快|马上|联系|打电话|发邮件|买|预约|提交|安排|跟进|确认|整理|准备)|^(remember to|need to|must|should|call|email|buy|book|send|follow up|schedule|fix|finish)\b|\[ \]/i;
const FEELING_RE = /(开心|高兴|难过|伤心|焦虑|烦|累|疲惫|紧张|害怕|生气|感动|幸福|失落|孤独|郁闷|兴奋|后悔|感觉|觉得.{0,6}(好|不|很|太)|心情|😀|😂|😭|😢|😡|❤️|😊|🥲)|\b(feel|feeling|felt|happy|sad|tired|anxious|angry|excited|lonely|grateful|upset|stressed)\b/i;
const FACT_RE = /\d{2,}|\d+(\.\d+)?\s*(%|元|万|亿|kg|km|ms|GB|MB|岁|年|月|日|号|点|小时|分钟)|(是|等于|位于|成立于|发布于|定义为|指的是|叫做)|\b(is|are|was|were|equals|founded|released|means)\b/i;

/** Quick rule-based guess for a new spark. Defaults to an idea. */
export function guessSparkKind(md: string): SparkKind {
  if (/^\s*[-*+]\s+\[ \]/m.test(md ?? '')) return 'action';
  const text = sparkPlainText(md);
  if (!text) return 'idea';
  if (QUOTE_RE.test(text)) return 'quote';
  if (QUESTION_RE.test(text)) return 'question';
  if (FEELING_RE.test(text)) return 'feeling';
  if (ACTION_RE.test(text)) return 'action';
  if (FACT_RE.test(text)) return 'fact';
  return 'idea';
}

/* ---------------- similarity ---------------- */

const STOP = new Set(
  'the a an and or of to in on for is are was were be it this that with as at by from i you we they he she my our your not no but so if then than just very 的了是在和与及或也就都而且又还很我你他她它们这那一个有个吧呢吗啊哦么'.split(/\s+|(?=[一-鿿])/),
);

/** Tokens for similarity: latin words, and two-character pieces of CJK runs. Tags count twice. */
export function textTokens(md: string): Map<string, number> {
  const out = new Map<string, number>();
  const add = (t: string, w = 1) => {
    if (!t || STOP.has(t)) return;
    out.set(t, (out.get(t) ?? 0) + w);
  };
  for (const m of (md ?? '').matchAll(/(?:^|\s)#([^\s#]+)/g)) add(`#${m[1]!.toLowerCase()}`, 2);
  const text = sparkPlainText(md).toLowerCase();
  for (const w of text.match(/[a-z0-9][a-z0-9'-]+/g) ?? []) add(w);
  for (const run of text.match(/[一-鿿㐀-䶿]+/g) ?? []) {
    if (run.length === 1) add(run);
    for (let i = 0; i < run.length - 1; i++) add(run.slice(i, i + 2));
  }
  return out;
}

/** Cosine similarity of two token bags, 0..1. */
export function tokenSimilarity(a: Map<string, number>, b: Map<string, number>): number {
  if (!a.size || !b.size) return 0;
  let dot = 0, na = 0, nb = 0;
  for (const v of a.values()) na += v * v;
  for (const v of b.values()) nb += v * v;
  const [small, big] = a.size < b.size ? [a, b] : [b, a];
  for (const [k, v] of small) {
    const w = big.get(k);
    if (w) dot += v * w;
  }
  return dot / Math.sqrt(na * nb);
}

export type LinkCandidate = { id: number; content: string };

/** The closest candidates to `source`, best first. */
export function rankRelated(source: string, candidates: LinkCandidate[], opts: { limit?: number; minScore?: number } = {}) {
  const { limit = 5, minScore = 0.2 } = opts;
  const src = textTokens(source);
  if (!src.size) return [];
  return candidates
    .map((c) => ({ id: c.id, score: tokenSimilarity(src, textTokens(c.content)) }))
    .filter((r) => r.score >= minScore)
    .sort((x, y) => y.score - x.score)
    .slice(0, limit)
    .map((r) => ({ ...r, score: Math.round(r.score * 100) / 100 }));
}

/** Combine several sparks into the body of one note, oldest first. */
export function settleSparksToNote(sparks: { content: string; createdAt: Date | string }[]): string {
  return [...sparks]
    .sort((a, b) => +new Date(a.createdAt) - +new Date(b.createdAt))
    .map((s) => s.content.trim())
    .filter(Boolean)
    .join('\n\n---\n\n');
}

/** Prompt for the AI classifier: one kind per line, in input order. */
export const SPARK_CLASSIFY_INSTRUCTIONS = `You sort short personal notes ("sparks") into exactly one of six kinds:
idea – a thought, plan or possibility
question – something the writer wants answered or to think about
fact – information, data, a definition or something learned
action – something to do
quote – words from someone else, a book or a source
feeling – a mood or emotional reaction
The input is a numbered list. Reply with one line per item, in the same order, formatted as "<number>: <kind>", nothing else.`;

/** Read the AI reply back into kinds; anything unreadable stays null. */
export function parseKindReply(reply: string, count: number): (SparkKind | null)[] {
  const out: (SparkKind | null)[] = Array(count).fill(null);
  for (const line of (reply ?? '').split('\n')) {
    const m = /^\s*(\d+)\s*[:.、)\-]\s*([a-z]+)/i.exec(line);
    if (!m) continue;
    const i = Number(m[1]) - 1;
    const k = m[2]!.toLowerCase();
    if (i >= 0 && i < count && isSparkKind(k)) out[i] = k;
  }
  return out;
}
