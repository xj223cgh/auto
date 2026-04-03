import { afterAll, describe, it } from 'vitest';
import { Web, Electron, ReportHelper, generateDisplayTimestamp, getDomain, getCookies } from '../../src/context';

const WPS_XIEZUO_PATH = process.env.WPS_XIEZUO_PATH!;
const ADMIN_PATH = '3rd/work/kmail-admin/mail-group-list';
const ADMIN_URL = `https://${getDomain()}/${ADMIN_PATH}`;
// const GROUP_NAME = generateDisplayTimestamp();
const now = new Date();
const cnTime = new Date(now.toLocaleString('en-US', { timeZone: 'Asia/Shanghai' }));
const GROUP_NAME = `${cnTime.getFullYear()}_${cnTime.getMonth() + 1}_${cnTime.getDate()}_${cnTime.getHours()}_${String(cnTime.getMinutes()).padStart(2, '0')}`;
const OWNER_KEYWORD = '陈国慧';
const OWNER_TEXT = '陈国慧chenguohui';
const MEMBER_KEYWORD = '开慧193';
const MEMBER_TEXT = '开慧193kh193';

describe('邮件组创建demo', () => {
  const reportHelper = new ReportHelper();

  afterAll(() => {
    reportHelper.merge('邮件组创建demo', { rmOriginalReports: true });
  });

  it('Web端创建邮件组', (vitestCtx) =>
    Web.run(
      ADMIN_URL,
      vitestCtx,
      reportHelper,
      {
        headless: true,
        cookies: getCookies('admin'),
        agentOptions: {
          cache: { id: 'communal-mail-create', strategy: 'read-write' },
        },
      },
      async (ctx) => {
        // 创建邮件组
        await ctx.page.getByRole('button', { name: /创建邮件组/ }).click();
        await ctx.page.waitForLoadState('networkidle');
        await ctx.page.getByPlaceholder('请输入邮件组名称').fill(GROUP_NAME);
        await ctx.page.getByPlaceholder('请输入邮件组账号').fill(GROUP_NAME);
        await ctx.agent.recordToReport('填写邮件组名称和账号');

        // 添加负责人
        await ctx.page.getByRole('button', { name: '添加', exact: true }).click();
        await ctx.agent.aiAct(`找到弹窗中选择成员下方的搜索框，点击并输入 "${OWNER_KEYWORD}"`);
        await ctx.page.waitForTimeout(1000);
        await ctx.page.getByText(OWNER_TEXT).click();
        await ctx.agent.recordToReport('选中负责人');
        await ctx.page.getByRole('button', { name: '确 定' }).click();

        await ctx.page.waitForTimeout(2000);

        // 添加成员
        await ctx.page.getByRole('button', { name: '添加成员', exact: true }).click();
        await ctx.agent.aiAct(`找到弹窗中选择成员下方的搜索框，点击并输入 "${OWNER_KEYWORD}"`);
        await ctx.page.waitForTimeout(1000);
        await ctx.page.getByText(OWNER_TEXT).click();
        await ctx.agent.recordToReport('选中成员');
        await ctx.page.getByRole('button', { name: '确 定' }).click();


        // 输入邮箱
        await ctx.page.getByRole('button', { name: '输入邮箱', exact: true }).click();
        await ctx.page.getByPlaceholder('请输入邮箱地址,使用分号可批量输入').fill('kh193@mherp.cn');
        // 回车
        await ctx.page.keyboard.press('Enter');
        await ctx.page.getByRole('button', { name: '添加' }).click();

        // 创建邮件组
        await ctx.page.getByRole('button', { name: '创建' }).click();
        await ctx.page.waitForTimeout(2000);
        await ctx.agent.recordToReport('点击创建后');

        // 验证邮件组出现在管理后台
        await ctx.page.getByPlaceholder('请输入名称或邮箱地址').fill(GROUP_NAME);
        await ctx.page.getByRole('button', { name: '搜索' }).click();
        await ctx.page.waitForTimeout(1000);
        await ctx.page.getByText(GROUP_NAME).first().waitFor({ state: 'visible', timeout: 5000 });
        await ctx.agent.recordToReport('管理后台搜索验证结果');
      },
    ));

  it('PC端验证邮件组收发邮件', (vitestCtx) =>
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
         // 在PC客户端邮箱应用中验证邮件组收发邮件
         await ctx.agent.aiAct(`在左侧邮箱列表中上下滚动，直到找到名称包含 "${GROUP_NAME}" 的邮件组`);

      },
    ));
    it('Web端删除邮件组', (vitestCtx) =>
        Web.run(
          ADMIN_URL,
          vitestCtx,
          reportHelper,
          {
            headless: true,
            cookies: getCookies('admin'),
            agentOptions: {
              cache: { id: 'communal-mail-delete', strategy: 'read-write' },
            },
          },
        async (ctx) => {
            await ctx.page.getByPlaceholder('请输入名称或邮箱地址').fill(GROUP_NAME);
            await ctx.page.getByRole('button', { name: '搜索' }).click();
            await ctx.page.waitForTimeout(1000);
            await ctx.agent.recordToReport('删除前搜索结果');
            await ctx.agent.aiTap(`搜索结果中邮件组名称为 "${GROUP_NAME}" 的数据行末尾操作列的"删除"按钮`);
            await ctx.page.getByRole('button', { name: '删除' }).click();
            await ctx.page.getByRole('button', { name: '搜索' }).click();
            await ctx.page.waitForTimeout(1000);
            await ctx.page.getByText(GROUP_NAME).first().waitFor({ state: 'hidden', timeout: 5000 });
            await ctx.agent.recordToReport('删除后验证结果');

        },
    ));
});
