import { describe, test, expect, mock } from 'bun:test';

mock.module('@server/prisma', () => ({ prisma: { config: {} } }));
const { buildWebhookPayload, isSafeWebhookUrl } = await import('../../../lib/webhookPush');

describe('webhookPush', () => {
  test('blocks non-http(s), loopback, local and metadata URLs', () => {
    expect(isSafeWebhookUrl('https://open.feishu.cn/open-apis/bot/v2/hook/abc')).toBe(true);
    expect(isSafeWebhookUrl('https://oapi.dingtalk.com/robot/send?access_token=xyz')).toBe(true);
    expect(isSafeWebhookUrl('http://localhost:8080/hook')).toBe(false);
    expect(isSafeWebhookUrl('http://127.0.0.1/hook')).toBe(false);
    expect(isSafeWebhookUrl('http://169.254.169.254/latest/meta-data')).toBe(false);
    expect(isSafeWebhookUrl('ftp://example.com/hook')).toBe(false);
    expect(isSafeWebhookUrl('not-a-url')).toBe(false);
  });

  test('builds provider-specific payloads', () => {
    expect(buildWebhookPayload('feishu', 'Hi', 'Body')).toEqual({ msg_type: 'text', content: { text: 'Hi\nBody' } });
    expect(buildWebhookPayload('dingtalk', 'Hi', 'Body')).toEqual({ msgtype: 'text', text: { content: 'Hi\nBody' } });
    expect(buildWebhookPayload('telegram', 'Hi', 'Body', '123')).toEqual({ chat_id: '123', text: 'Hi\nBody' });
    expect(buildWebhookPayload('generic', 'Hi', 'Body')).toMatchObject({ event: 'xishi.reminder', title: 'Hi', content: 'Body' });
  });
});
