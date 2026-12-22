import { z } from 'zod';
import { prisma } from '@server/prisma';

export const WEBHOOK_PROVIDERS = ['feishu', 'dingtalk', 'telegram', 'generic'] as const;
export type WebhookProvider = (typeof WEBHOOK_PROVIDERS)[number];

export const REMINDER_WEBHOOK_CONFIG_KEY = 'reminder_webhook';

export const webhookConfigSchema = z.object({
  enabled: z.boolean().default(false),
  provider: z.enum(WEBHOOK_PROVIDERS).default('feishu'),
  url: z.string().trim().max(1000).default(''),
  telegramChatId: z.string().trim().max(100).default(''),
  notifyNotes: z.boolean().default(true),
  notifyTodos: z.boolean().default(true),
});
export type WebhookConfig = z.infer<typeof webhookConfigSchema>;

export const DEFAULT_WEBHOOK_CONFIG: WebhookConfig = {
  enabled: false,
  provider: 'feishu',
  url: '',
  telegramChatId: '',
  notifyNotes: true,
  notifyTodos: true,
};

/** Reject non-HTTP(S) URLs and obvious loopback / cloud-metadata hosts. */
export function isSafeWebhookUrl(raw: string): boolean {
  if (!raw) return false;
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host === '[::1]' ||
    host === '169.254.169.254' ||
    host.endsWith('.local')
  ) {
    return false;
  }
  return true;
}

export function buildWebhookPayload(provider: WebhookProvider, title: string, content: string, telegramChatId = '') {
  const text = content ? `${title}\n${content}` : title;
  switch (provider) {
    case 'feishu':
      return { msg_type: 'text', content: { text } };
    case 'dingtalk':
      return { msgtype: 'text', text: { content: text } };
    case 'telegram':
      return { chat_id: telegramChatId, text };
    case 'generic':
    default:
      return { event: 'xishi.reminder', title, content, text, sentAt: new Date().toISOString() };
  }
}

export async function getWebhookConfig(accountId: number): Promise<WebhookConfig> {
  const row = await prisma.config.findFirst({ where: { key: REMINDER_WEBHOOK_CONFIG_KEY, userId: accountId } });
  const parsed = webhookConfigSchema.safeParse(row?.config ?? {});
  return parsed.success ? parsed.data : DEFAULT_WEBHOOK_CONFIG;
}

export async function saveWebhookConfig(accountId: number, cfg: WebhookConfig): Promise<WebhookConfig> {
  const existing = await prisma.config.findFirst({ where: { key: REMINDER_WEBHOOK_CONFIG_KEY, userId: accountId }, select: { id: true } });
  if (existing) {
    await prisma.config.update({ where: { id: existing.id }, data: { config: cfg as any } });
  } else {
    await prisma.config.create({ data: { key: REMINDER_WEBHOOK_CONFIG_KEY, userId: accountId, config: cfg as any } });
  }
  return cfg;
}

export async function sendWebhookMessage(cfg: WebhookConfig, title: string, content: string): Promise<{ ok: boolean; error?: string }> {
  if (!cfg.url) return { ok: false, error: 'Webhook URL is empty' };
  if (!isSafeWebhookUrl(cfg.url)) return { ok: false, error: 'Unsafe webhook URL' };
  if (cfg.provider === 'telegram' && !cfg.telegramChatId) return { ok: false, error: 'Telegram chat ID is required' };

  const body = buildWebhookPayload(cfg.provider, title, content, cfg.telegramChatId);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(cfg.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!res.ok) {
      return { ok: false, error: `HTTP ${res.status}` };
    }
    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: err?.message ?? String(err) };
  } finally {
    clearTimeout(timer);
  }
}

export async function pushReminderWebhook(accountId: number, kind: 'note' | 'todo', title: string, content: string) {
  try {
    const cfg = await getWebhookConfig(accountId);
    if (!cfg.enabled || !cfg.url) return;
    if (kind === 'note' && !cfg.notifyNotes) return;
    if (kind === 'todo' && !cfg.notifyTodos) return;
    const prefix = kind === 'todo' ? '✅ 待办提醒' : '⏰ 笔记提醒';
    const res = await sendWebhookMessage(cfg, `${prefix}：${title}`, content);
    if (!res.ok) console.warn(`[webhook] push failed for account ${accountId}:`, res.error);
  } catch (err) {
    console.warn(`[webhook] push error for account ${accountId}:`, err);
  }
}
