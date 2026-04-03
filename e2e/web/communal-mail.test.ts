import { afterAll, describe, it } from 'vitest';
import { Web, Electron, ReportHelper, generateDisplayTimestamp, getDomain, getCookies } from '../../src/context';

const WPS_XIEZUO_PATH = process.env.WPS_XIEZUO_PATH!;
const ADMIN_PATH = '3rd/work/kmail-admin/communal-mail';
const ADMIN_URL = `https://${getDomain()}/${ADMIN_PATH}`;
//const MAILBOX_NAME = generateDisplayTimestamp();
const now = new Date();
const cnTime = new Date(now.toLocaleString('en-US', { timeZone: 'Asia/Shanghai' }));
const MAILBOX_NAME = `${cnTime.getMonth() + 1}_${cnTime.getDate()}_${cnTime.getHours()}_${String(cnTime.getMinutes()).padStart(2, '0')}_${String(cnTime.getSeconds()).padStart(2, '0')}`;
const MAILBOX_EMAIL = `${MAILBOX_NAME}@uibeta.lsmail.asia`;
const OWNER_KEYWORD = 'auto_负责人_00003';
const OWNER_TEXT = 'auto_负责人_00003';
const MEMBER_KEYWORD = 'auto_pc_00002 ';
const MEMBER_TEXT = 'auto_pc_00002 ';

describe('公共邮箱创建demo', () => {
  const reportHelper = new ReportHelper();

  afterAll(() => {
    reportHelper.merge('公共邮箱创建demo', { rmOriginalReports: true });
  });

  it('Web端创建公共邮箱', (vitestCtx) =>
    Web.run(
      ADMIN_URL,
      vitestCtx,
      reportHelper,
      {
        headless: false,
        viewport: null,
        cookies: getCookies('admin'),
        agentOptions: {
          cache: { id: 'communal-mail-create', strategy: 'read-write' },
        },
      },
      async (ctx) => {
        // 创建公共邮箱页面
        await ctx.page.getByRole('button', { name: '创建公共邮箱', exact: true }).click();
        await ctx.page.waitForLoadState('networkidle');
        await ctx.page.getByPlaceholder('请输入邮箱名称').fill(MAILBOX_NAME);
        await ctx.page.getByPlaceholder('请输入邮箱地址前缀').fill(MAILBOX_NAME);
        await ctx.agent.recordToReport('填写公共邮箱名称和地址前缀');

        // 添加负责人
        await ctx.page.getByRole('button', { name: '添加', exact: true }).click();
        await ctx.agent.aiAct(`找到弹窗中选择成员下方的搜索框，点击并输入 "${OWNER_KEYWORD}"`);
        await ctx.page.waitForTimeout(1000);
        await ctx.page.locator('.checkbox-input').first().click();
        await ctx.agent.recordToReport('选中负责人');
        await ctx.page.getByRole('button', { name: '确 定' }).click();

        await ctx.page.waitForTimeout(2000);

        // 添加成员
        await ctx.page.getByRole('button', { name: '添加成员', exact: true }).click();
        await ctx.agent.aiAct(`找到弹窗中选择成员下方的搜索框，点击并输入 "${MEMBER_KEYWORD}"`);
        await ctx.page.waitForTimeout(1000);
        await ctx.page.locator('.checkbox-input').first().click();
        await ctx.agent.recordToReport('选中成员');
        await ctx.page.getByRole('button', { name: '确 定' }).click();

        // 创建公共邮箱
        await ctx.page.getByRole('button', { name: '创建' }).click();
        await ctx.page.waitForTimeout(2000);
        await ctx.agent.recordToReport('点击创建后');

        // 验证公共邮箱出现在管理后台
        await ctx.page.getByPlaceholder('请输入名称或邮箱地址').fill(MAILBOX_NAME);
        await ctx.page.getByRole('button', { name: '搜索' }).click();
        await ctx.page.waitForTimeout(1000);
        await ctx.page.getByText(MAILBOX_NAME).first().waitFor({ state: 'visible', timeout: 5000 });
        await ctx.agent.recordToReport('管理后台搜索验证结果');

       
      },
    ));

  it('PC端验证公共邮箱创建', (vitestCtx) =>
    Electron.run(
      {
        path: WPS_XIEZUO_PATH,
        launchDelay: 10_000,
        agentOptions: {
          cache: { id: 'communal-mail-view', strategy: 'read-write' },
        },
      },
      vitestCtx,
      reportHelper,
      async (ctx) => {
        await ctx.page.waitForLoadState('networkidle');
        await ctx.agent.aiAct(`在左侧邮箱列表中上下滚动，直到找到名称包含 "${MAILBOX_NAME}" 的公共邮箱`);
        await ctx.agent.aiAssert(`当前列表中可见名称包含 "${MAILBOX_NAME}" 的公共邮箱条目`);
        // 在当前页面删除公共邮箱开启提示邮件
        await ctx.page.getByText(`[公共邮箱启用通知] ${MAILBOX_NAME}`).first().click();
        await ctx.agent.recordToReport('打开公共邮箱启用通知邮件');
        await ctx.page.getByRole('button', { name: '删除' }).click();
        await ctx.page.waitForTimeout(1000);
        await ctx.agent.recordToReport('删除通知邮件后');      
      },
    ));
    it('Web端删除公共邮箱', (vitestCtx) =>
        Web.run(
          ADMIN_URL,
          vitestCtx,
          reportHelper,
          {
            headless: false,
            viewport: null,
            cookies: getCookies('admin'),
            agentOptions: {
              cache: { id: 'communal-mail-delete', strategy: 'read-write' },
            },
          },
        async (ctx) => {
          await ctx.page.waitForLoadState('networkidle');
          await ctx.page.getByPlaceholder('请输入名称或邮箱地址').fill(MAILBOX_NAME);
          await ctx.page.getByRole('button', { name: '搜索' }).click();
          await ctx.page.waitForTimeout(1000);
          await ctx.agent.recordToReport('删除前搜索结果');
          await ctx.agent.aiTap(`搜索结果中邮箱名称为 "${MAILBOX_NAME}" 的数据行末尾操作列的"删除"按钮`);
          await ctx.page.getByRole('button', { name: '删除' }).click();
          await ctx.page.getByRole('button', { name: '搜索' }).click();
          await ctx.page.waitForTimeout(1000);
          await ctx.page.getByText(MAILBOX_NAME).first().waitFor({ state: 'hidden', timeout: 5000 });
          await ctx.agent.recordToReport('删除后验证结果');

        },
    ));
});
