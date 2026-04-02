export { Web } from './web';
export type { WebOptions } from './web';

export { AndroidTest } from './android';
export type { AndroidTestOptions } from './android';

export { IOSTest } from './ios';
export type { IOSTestOptions } from './ios';

export { Electron } from './electron';
export type { ElectronOptions } from './electron';

export { ReportHelper } from '../report-helper';

export {
  formatReportFileName,
  generateTimestamp,
  generateDisplayTimestamp,
} from '../utils';

export {
  getEnv,
  getDomain,
  getWebCookies,
  getAdminCookies,
  getHostResolverRules,
  applySystemHosts,
  restoreSystemHosts,
} from '../env-config';
export type { TestEnv } from '../env-config';

export {
  buildGatewayClient,
  gatewayModelConfig,
  isGatewayConfigured,
  getGatewayAgentOptions,
} from '../ai-gateway-adapter';

