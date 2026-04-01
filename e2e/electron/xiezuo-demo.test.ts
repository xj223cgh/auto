import { describe, it } from 'vitest';
import { Electron } from '../../src/context';

const WPS_XIEZUO_PATH = process.env.WPS_XIEZUO_PATH!;

describe('协作demo', () => {
  const ctx = Electron.setup({
    path: WPS_XIEZUO_PATH,
    launchDelay: 10_000,
    agentOptions: {
      cache: { id: 'xiezuo-launch', strategy: 'read-write' },
    },
  });

  it('启动WPS协作端', async () => {
    await ctx.page.getByRole('button', { name: '写邮件' }).click(); // 点击写邮件按钮
    await ctx.agent.aiWaitFor('写信的编辑界面已经打开', { timeoutMs: 5_000 }); // 等待写信界面打开
  });
});
