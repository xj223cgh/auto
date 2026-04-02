import { PlaywrightAgent, type WebPageAgentOpt } from '@midscene/web/playwright';
import { type ElectronApplication, type Page, _electron as electron } from 'playwright';
import { getGatewayAgentOptions } from '../ai-gateway-adapter';
import { applySystemHosts, restoreSystemHosts } from '../env-config';
import { ReportHelper, buildReportMeta } from '../report-helper';
import { afterAll, afterEach, beforeAll, beforeEach } from 'vitest';
import type { RunnerTestSuite, TestContext as VitestTestContext } from 'vitest';
import { BaseTestContext } from './base';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface ElectronOptions {
  /** Path to the Electron app executable. */
  path: string;
  /** Arguments passed to the Electron app process. */
  appArgs?: string[];
  /** Extra environment variables for the app process. */
  appEnv?: Record<string, string>;
  /** Delay (ms) after launching the app to let it settle. Default: 5000. */
  launchDelay?: number;
  /** Options passed to PlaywrightAgent (e.g. aiActionContext, modelConfig). */
  agentOptions?: Omit<WebPageAgentOpt, 'groupName' | 'reportFileName'>;
}

/**
 * Test context for Electron applications via Playwright Electron + PlaywrightAgent.
 *
 * Provides both DOM access (Playwright selectors/assertions) and AI capabilities
 * (aiTap, aiAct, aiLocate, etc.) on the same page.
 */
export class Electron extends BaseTestContext<PlaywrightAgent> {
  private static sharedApp: ElectronApplication | null = null;
  private static sharedOptions: ElectronOptions = { path: '' };
  private static reportHelper = new ReportHelper();

  page: Page;

  private constructor(page: Page, agent: PlaywrightAgent) {
    super(agent);
    this.page = page;
  }

  protected async onDestroy(): Promise<void> {
    // page lifecycle is managed by the Electron app; don't close it
  }

  /**
   * Launch the Electron app. Called once in `beforeAll`.
   */
  static async launchApp(options: ElectronOptions): Promise<void> {
    Electron.sharedOptions = options;
    applySystemHosts();
    Electron.sharedApp = await electron.launch({
      executablePath: options.path,
      args: options.appArgs ?? [],
      env: {
        ...process.env,
        ELECTRON_DISABLE_SECURITY_WARNINGS: 'true',
        ...options.appEnv,
      },
    });

    const delay = options.launchDelay ?? 5000;
    if (delay > 0) await sleep(delay);

    Electron.reportHelper.reset();
  }

  /**
   * Create a test context from the running Electron app's first window.
   */
  static async create(
    vitestCtx: VitestTestContext,
    options?: Partial<Pick<ElectronOptions, 'agentOptions'>>,
  ): Promise<Electron> {
    if (!Electron.sharedApp) {
      throw new Error(
        'Electron.launchApp() must be called before create(). Call it in beforeAll.',
      );
    }

    const opts = { ...Electron.sharedOptions, ...options };

    // firstWindow() may return a splash screen; find the last opened
    // (main) window, falling back to firstWindow if only one exists.
    let page = await Electron.sharedApp.firstWindow();
    const allWindows = Electron.sharedApp.windows();
    if (allWindows.length > 1) {
      page = allWindows[allWindows.length - 1];
    }
    await page.waitForLoadState('domcontentloaded');

    const { groupName, reportFileName } = buildReportMeta(vitestCtx);
    const agent = new PlaywrightAgent(page, {
      ...getGatewayAgentOptions(),
      ...opts.agentOptions,
      groupName,
      reportFileName,
    });

    return new Electron(page, agent);
  }

  static async collectReport(
    ctx: Electron | undefined,
    vitestCtx: VitestTestContext,
  ): Promise<void> {
    return BaseTestContext._collectReport(
      Electron.reportHelper,
      ctx,
      vitestCtx,
    );
  }

  static async mergeAndTeardown(
    suite: RunnerTestSuite,
    reportName?: string,
  ): Promise<string | null> {
    return BaseTestContext._mergeAndTeardown(
      Electron.reportHelper,
      Electron.teardown,
      suite,
      reportName,
    );
  }

  static async teardown(): Promise<void> {
    await Electron.sharedApp?.close();
    Electron.sharedApp = null;
    restoreSystemHosts();
  }

  /**
   * One-shot lifecycle: launchApp → create → run callback → trackReport → destroy → teardown.
   *
   * Usage:
   * ```ts
   * it('检查收件箱', (vitestCtx) =>
   *   Electron.run({ path: '...' }, vitestCtx, reportHelper, async (ctx) => {
   *     await ctx.agent.aiAct('打开收件箱');
   *   }),
   * );
   * ```
   */
  static async run(
    launchOptions: ElectronOptions,
    vitestCtx: VitestTestContext,
    reportHelper: ReportHelper,
    fn: (ctx: Electron) => Promise<void>,
  ): Promise<void> {
    await Electron.launchApp(launchOptions);
    const ctx = await Electron.create(vitestCtx);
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
      await Electron.teardown();
    }
  }

  /**
   * Register lifecycle hooks and return a context whose `page` and `agent`
   * properties point to the current test's instances.
   *
   * Usage:
   * ```ts
   * describe('WPS协作', () => {
   *   const ctx = Electron.setup({
   *     path: 'D:\\xiezuoB\\xiezuoB.exe',
   *     launchDelay: 10000,
   *   });
   *
   *   it('should click compose', async () => {
   *     await ctx.agent.aiTap('点击写邮件按钮');
   *     await expect(ctx.page.locator('.subject')).toBeVisible();
   *   });
   * });
   * ```
   */
  static setup(options: ElectronOptions) {
    let currentCtx: Electron | undefined;

    beforeAll(() => Electron.launchApp(options));
    beforeEach(async (vitestCtx) => {
      currentCtx = await Electron.create(vitestCtx);
    });
    afterEach((vitestCtx) => {
      const ctx = currentCtx;
      currentCtx = undefined;
      return Electron.collectReport(ctx, vitestCtx);
    });
    afterAll((suite) => Electron.mergeAndTeardown(suite));

    return {
      get page() { return currentCtx!.page; },
      get agent() { return currentCtx!.agent; },
    } as { page: Page; agent: PlaywrightAgent };
  }
}
