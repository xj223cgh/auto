import { afterAll, describe, it } from 'vitest';
import { Web, Electron, ReportHelper, generateDisplayTimestamp, getDomain, getWebCookies } from '../../src/context';
import { a } from 'vitest/dist/chunks/suite.BJU7kdY9.js';
import { C } from 'vitest/dist/chunks/reporters.6vxQttCV.js';

const WPS_XIEZUO_PATH = process.env.WPS_XIEZUO_PATH!;
const timestamp = generateDisplayTimestamp();
let emailSubject: string;

describe('邮件收发demo', () => {
  const reportHelper = new ReportHelper();

  afterAll(() => {
    reportHelper.merge('邮件收发demo', { rmOriginalReports: true });
  });

  it('Web端发送邮件', (vitestCtx) =>
    Web.run(
      `https://${getDomain()}/email/`,
      vitestCtx,
      reportHelper,
      {
        headless: false,
        cookies: getWebCookies(),
        agentOptions: {
          cache: { id: 'mail-send', strategy: 'read-write' },
        },
      },
      async (ctx) => {
        await ctx.page.getByRole('button', { name: '写邮件' }).click(); // 点击写邮件按钮
        await ctx.agent.recordToReport('点击写邮件按钮'); // 记录报告

        await ctx.page.locator('.empty-area').click(); // 点击收件人输入区域
        await ctx.page.locator('.cursor-warp').fill('auto_pc_00002'); // 输入收件人姓名
        await ctx.page.locator('.avatar > .kdv-avatar__content > .kdv-avatar__img').first().click(); // 选择收件人
        await ctx.agent.recordToReport('填写收件人'); // 记录报告

        await ctx.page.getByRole('textbox').nth(1).click(); // 点击主题输入框
        emailSubject = `midscene调试 ${timestamp}`;
        await ctx.page.getByRole('textbox').nth(1).fill(emailSubject); // 填写邮件主题
        await ctx.agent.recordToReport('填写邮件主题'); // 记录报告

        await ctx.page.getByRole('paragraph').first().click(); // 点击正文编辑区
        await ctx.page.locator('.ProseMirror').fill('测试邮件正文'); // 填写邮件正文
        await ctx.agent.recordToReport('填写邮件正文'); // 记录报告

        await ctx.agent.aiTap('点击发送按钮'); // AI识别并点击发送按钮
        await ctx.agent.aiWaitFor('邮件已发送', { timeoutMs: 10_000 }); // 等待邮件发送完成
      },
    ));

  it('PC端查看邮件', (vitestCtx) =>
    Electron.run(
      {
        path: WPS_XIEZUO_PATH,
        launchDelay: 10_000,
        agentOptions: {
          cache: { id: 'mail-view', strategy: 'read-write' },
        },
      },
      vitestCtx,
      reportHelper,
      async (ctx) => {
        await ctx.agent.aiAct(`在收件箱列表中找到主题包含"${emailSubject}"的邮件，点击它打开详情`); // 找到目标邮件并打开
        await ctx.agent.aiWaitFor('邮件详情页面已打开，可以看到邮件主题、发件人和正文内容', { timeoutMs: 10_000 }); // 等待详情页加载
        await ctx.agent.aiAssert(`当前页面可以看到包含"${timestamp}"的邮件主题`); // 验证邮件主题

        await ctx.agent.aiAct('点击返回按钮或返回收件箱列表'); // 返回收件箱
        await ctx.page.getByRole('button', { name: '写邮件' }).click(); // 点击写邮件按钮
        await ctx.agent.aiWaitFor('写信的编辑界面已经打开', { timeoutMs: 10_000 }); // 等待写信界面打开
      },
    ));
});
