import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { WebCookie } from './context/web';

const HOSTS_MARKER_START = '# --- vitest-hosts-start ---';
const HOSTS_MARKER_END = '# --- vitest-hosts-end ---';
const SYSTEM_HOSTS_PATH = process.platform === 'win32'
  ? 'C:\\Windows\\System32\\drivers\\etc\\hosts'
  : '/etc/hosts';

export type TestEnv = 'test' | 'prod';

interface EnvConfig {
  domain: string;
  webCookies: WebCookie[];
  adminCookies?: WebCookie[];
}

let _cached: EnvConfig | null = null;
let _hostRulesCached: string | null = null;

function loadEnvConfig(): EnvConfig {
  if (_cached) return _cached;
  const env = getEnv();
  const filePath = resolve(__dirname, '..', 'data', `${env}.json`);
  _cached = JSON.parse(readFileSync(filePath, 'utf-8')) as EnvConfig;
  return _cached;
}

export function getEnv(): TestEnv {
  const env = process.env.TEST_ENV?.toLowerCase();
  if (env === 'prod') return 'prod';
  return 'test';
}

export function getDomain(): string {
  return loadEnvConfig().domain;
}

export function getWebCookies(): WebCookie[] {
  return loadEnvConfig().webCookies;
}

export function getAdminCookies(): WebCookie[] {
  return loadEnvConfig().adminCookies ?? [];
}

/**
 * Read `data/<env>.host` content.
 * Returns the raw file content, or `undefined` if no hosts file exists.
 */
function loadHostsContent(): string | undefined {
  if (_hostRulesCached !== null) return _hostRulesCached || undefined;

  const env = getEnv();
  const filePath = resolve(__dirname, '..', 'data', `${env}.host`);
  if (!existsSync(filePath)) {
    _hostRulesCached = '';
    return undefined;
  }

  _hostRulesCached = readFileSync(filePath, 'utf-8');
  return _hostRulesCached;
}

/**
 * Parse `data/<env>.host` into a Chrome `--host-resolver-rules` value.
 * Returns `undefined` when no hosts file exists for the current env.
 */
export function getHostResolverRules(): string | undefined {
  const content = loadHostsContent();
  if (!content) return undefined;

  const seen = new Map<string, string>();
  for (const line of content.split('\n')) {
    const trimmed = line.replace(/#.*/, '').trim();
    if (!trimmed) continue;
    const [ip, ...domains] = trimmed.split(/\s+/);
    for (const domain of domains) {
      seen.set(domain, ip);
    }
  }

  const rules = [...seen.entries()]
    .map(([domain, ip]) => `MAP ${domain} ${ip}`)
    .join(', ');

  return rules || undefined;
}

/**
 * Write `data/<env>.host` entries into the system hosts file.
 * Entries are wrapped in marker comments so `restoreSystemHosts()` can
 * cleanly remove them later.
 *
 * Requires admin/root privileges. On Windows run the test process as
 * Administrator; on macOS/Linux use sudo.
 */
export function applySystemHosts(): void {
  const content = loadHostsContent();
  if (!content) return;

  restoreSystemHosts();

  const current = readFileSync(SYSTEM_HOSTS_PATH, 'utf-8');
  const block = `\n${HOSTS_MARKER_START}\n${content.trimEnd()}\n${HOSTS_MARKER_END}\n`;
  writeFileSync(SYSTEM_HOSTS_PATH, current + block, 'utf-8');
}

/**
 * Remove previously injected hosts entries (between the marker comments)
 * from the system hosts file.
 */
export function restoreSystemHosts(): void {
  const current = readFileSync(SYSTEM_HOSTS_PATH, 'utf-8');
  const regex = new RegExp(
    `\\n?${HOSTS_MARKER_START.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[\\s\\S]*?${HOSTS_MARKER_END.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\n?`,
  );
  const cleaned = current.replace(regex, '');
  if (cleaned !== current) {
    writeFileSync(SYSTEM_HOSTS_PATH, cleaned, 'utf-8');
  }
}
