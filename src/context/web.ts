import { PlaywrightAgent, type WebPageAgentOpt } from '@midscene/web/playwright';
import { type Browser, type Page, chromium } from 'playwright';
import { getGatewayAgentOptions } from '../ai-gateway-adapter';
import { getHostResolverRules } from '../env-config';
import { ReportHelper, buildReportMeta } from '../report-helper';
import { afterAll, afterEach, beforeAll, beforeEach } from 'vitest';
import type { RunnerTestSuite, TestContext as VitestTestContext } from 'vitest';
import { BaseTestContext } from './base';

const DEFAULT_ARGS = ['--no-sandbox', '--ignore-certificate-errors'];

export interface WebCookie {
  name: string;
  value: string;
  domain: string;
  path?: string;
  httpOnly?: boolean;
  secure?: boolean;
  sameSite?: 'Strict' | 'Lax' | 'None';
}

export interface WebOptions {
  viewport?: { width: number; height: number } | null;
  headless?: boolean;
  cookies?: WebCookie[];
  /** Options passed to PlaywrightAgent (e.g. aiActionContext, modelConfig). */
  agentOptions?: Omit<WebPageAgentOpt, 'groupName' | 'reportFileName'>;
}

export class Web extends BaseTestContext<PlaywrightAgent> {
  private static sharedBrowser: Browser | null = null;
  private static sharedOptions: WebOptions = {};
  private static reportHelper = new ReportHelper();

  page: Page;

  private constructor(page: Page, agent: PlaywrightAgent) {
    super(agent);
    this.page = page;
  }

  protected async onDestroy(): Promise<void> {
    await this.page.close();
  }

  /**
   * Launch the shared Chromium browser. Called once in `beforeAll`.
   */
  static async launchBrowser(options?: WebOptions): Promise<void> {
    Web.sharedOptions = options ?? {};
    const args = [...DEFAULT_ARGS];
    const hostRules = getHostResolverRules();
    if (hostRules) {
      args.push(`--host-resolver-rules=${hostRules}`);
    }
    if (!(options?.headless ?? true)) args.push('--start-maximized');
    Web.sharedBrowser = await chromium.launch({
      headless: options?.headless ?? true,
      args,
    });
    Web.reportHelper.reset();
  }

  /**
   * Create a new page + agent on the shared browser.
   */
  static async create(
    targetUrl: string,
    vitestCtx: VitestTestContext,
    options?: WebOptions,
  ): Promise<Web> {
    if (!Web.sharedBrowser) {
      await Web.launchBrowser(options);
    }
    const opts = { ...Web.sharedOptions, ...options };
    const viewport = opts.viewport === null ? null : (opts.viewport ?? { width: 1920, height: 1080 });
    const page = await Web.sharedBrowser!.newPage({
      viewport,
    });
    if (opts.cookies?.length) {
      await page.context().addCookies(opts.cookies);
    }
    await page.goto(targetUrl);

    const { groupName, reportFileName } = buildReportMeta(vitestCtx);
    const agent = new PlaywrightAgent(page, {
      ...getGatewayAgentOptions(),
      ...opts.agentOptions,
      groupName,
      reportFileName,
    });
    return new Web(page, agent);
  }

  static async collectReport(
    ctx: Web | undefined,
    vitestCtx: VitestTestContext,
  ): Promise<void> {
    return BaseTestContext._collectReport(
      Web.reportHelper,
      ctx,
      vitestCtx,
    );
  }

  static async mergeAndTeardown(
    suite: RunnerTestSuite,
    reportName?: string,
  ): Promise<string | null> {
    return BaseTestContext._mergeAndTeardown(
      Web.reportHelper,
      Web.teardown,
      suite,
      reportName,
    );
  }

  static async teardown(): Promise<void> {
    await Web.sharedBrowser?.close();
    Web.sharedBrowser = null;
  }

  /**
   * One-shot lifecycle: launch → create → run callback → trackReport → destroy → teardown.
   *
   * Usage:
   * ```ts
   * it('发送邮件', (vitestCtx) =>
   *   Web.run('https://mail.example.com', vitestCtx, reportHelper, { headless: false }, async (ctx) => {
   *     await ctx.agent.aiTap('写邮件');
   *   }),
   * );
   * ```
   */
  static async run(
    targetUrl: string,
    vitestCtx: VitestTestContext,
    reportHelper: ReportHelper,
    options: WebOptions | undefined,
    fn: (ctx: Web) => Promise<void>,
  ): Promise<void> {
    await Web.launchBrowser(options);
    const ctx = await Web.create(targetUrl, vitestCtx, options);
    let status: 'passed' | 'failed' = 'passed';
    try {
      await fn(ctx);
    } catch (e) {
      status = 'failed';
      throw e;
    } finally {
      await ctx.destroy();
      reportHelper.trackReport(
        ctx.reportFile,
        vitestCtx.task.name,
        Math.round(performance.now() - ctx.startTime),
        status,
      );
      await Web.teardown();
    }
  }

  /**
   * Register lifecycle hooks and return a context object whose `page` and
   * `agent` properties point to the current test's instances.
   *
   * Usage:
   * ```ts
   * describe('百度搜索', () => {
   *   const ctx = Web.setup('https://baidu.com');
   *
   *   it('搜索', async () => {
   *     await ctx.agent.aiAct('...');
   *     await ctx.page.waitForLoadState('networkidle');
   *   });
   * });
   * ```
   */
  static setup(targetUrl: string, options?: WebOptions) {
    let currentCtx: Web | undefined;

    beforeAll(() => Web.launchBrowser(options));
    beforeEach(async (vitestCtx) => {
      currentCtx = await Web.create(targetUrl, vitestCtx, options);
    });
    afterEach((vitestCtx) => {
      const ctx = currentCtx;
      currentCtx = undefined;
      return Web.collectReport(ctx, vitestCtx);
    });
    afterAll((suite) => Web.mergeAndTeardown(suite));

    return {
      get page() { return currentCtx!.page; },
      get agent() { return currentCtx!.agent; },
    } as { page: Page; agent: PlaywrightAgent };
  }
}
