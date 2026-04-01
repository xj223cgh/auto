import type { TestStatus } from '@midscene/core';
import { ReportMergingTool } from '@midscene/core/report';
import type {
  RunnerTestSuite,
  TestContext as VitestTestContext,
} from 'vitest';
import { formatReportFileName, generateTimestamp } from './utils';

export interface ReportableContext {
  reportFile: string | null | undefined;
  startTime: number;
  destroy(): Promise<void>;
}

/**
 * Manages report collection and merging across test runs.
 * Each platform context class creates its own instance.
 */
export class ReportHelper {
  private reportTool = new ReportMergingTool();
  private individualReports: string[] = [];

  reset(): void {
    this.reportTool = new ReportMergingTool();
    this.individualReports = [];
  }

  async collectReport(
    ctx: ReportableContext | undefined,
    vitestCtx: VitestTestContext,
  ): Promise<void> {
    let status: TestStatus = 'passed';
    if (vitestCtx.task.result?.state === 'pass') {
      status = 'passed';
    } else if (
      vitestCtx.task.result?.errors?.[0]?.message.includes('timed out')
    ) {
      status = 'timedOut';
    } else if (vitestCtx.task.result?.state === 'fail') {
      status = 'failed';
    }

    try {
      await Promise.race([
        ctx?.destroy(),
        new Promise((_, reject) => setTimeout(() => reject(new Error('destroy timeout')), 30_000)),
      ]);
    } catch {
      // destroy may hang if the app already exited
    }

    const reportFile = ctx?.reportFile ?? undefined;

    if (reportFile) {
      this.reportTool.append({
        reportFilePath: reportFile,
        reportAttributes: {
          testId: vitestCtx.task.id,
          testTitle: vitestCtx.task.name,
          testDescription: '',
          testDuration: Math.round(performance.now() - (ctx?.startTime ?? 0)),
          testStatus: status,
        },
      });
      this.individualReports.push(reportFile);
    }
  }

  /**
   * Manually track a single test report entry (useful for cross-platform
   * scenarios where `collectReport` lifecycle doesn't apply).
   */
  trackReport(
    reportFile: string | null | undefined,
    testTitle: string,
    duration: number,
    status: TestStatus,
  ): void {
    if (!reportFile) return;
    this.reportTool.append({
      reportFilePath: reportFile,
      reportAttributes: {
        testId: testTitle,
        testTitle,
        testDescription: '',
        testDuration: duration,
        testStatus: status,
      },
    });
    this.individualReports.push(reportFile);
  }

  /**
   * Simple merge by name — adds `E2E-` prefix and timestamp automatically.
   * Use this when you don't have a `RunnerTestSuite` reference.
   */
  merge(
    reportName: string,
    options?: { rmOriginalReports?: boolean },
  ): string | null {
    const finalReportName = formatReportFileName(
      `E2E-${reportName}-${generateTimestamp()}`,
    );
    const merged = this.reportTool.mergeReports(finalReportName, options);
    this.individualReports = [];
    return merged;
  }

  mergeReports(
    suite: RunnerTestSuite,
    reportName?: string,
  ): string | null {
    const finalReportName = formatReportFileName(`E2E-${(reportName ?? suite.name) || 'MergedReport'}-${generateTimestamp()}`);

    for (const task of suite.tasks) {
      if (task.mode === 'skip') {
        this.reportTool.append({
          reportAttributes: {
            testId: task.id,
            testTitle: task.name,
            testDescription: '',
            testDuration: 0,
            testStatus: 'skipped',
          },
        });
      }
    }

    const merged = this.reportTool.mergeReports(finalReportName);

    const report = merged ?? this.individualReports[0] ?? null;
    if (report && suite.meta) {
      suite.meta.midsceneReport = report;
    }

    this.individualReports = [];
    return merged;
  }
}

/**
 * Build report file name and group name from vitest test context.
 */
export function buildReportMeta(vitestCtx: VitestTestContext): {
  groupName: string;
  reportFileName: string;
} {
  const groupName = vitestCtx.task.suite?.name || 'UnnamedGroup';
  return {
    groupName: `E2E: ${groupName}`,
    reportFileName: formatReportFileName(`E2E-${groupName}-${generateTimestamp()}`),
  };
}
