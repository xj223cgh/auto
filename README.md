# UI 自动化测试

基于 **Vitest + Midscene** 的跨平台 AI 驱动 E2E 测试框架，支持 **Web**、**Android**、**iOS**、**Electron** 四个平台。

## 项目结构

```text
├── e2e/                          # 测试用例
│   ├── web/
│   │   └── mail-demo.test.ts     # 邮件收发demo（Web + Electron 跨平台）
│   ├── electron/
│   │   └── xiezuo-demo.test.ts   # WPS协作启动demo
│   ├── android/
│   │   └── todo.test.ts
│   └── ios/
│       └── todo.test.ts
├── src/                          # 框架封装
│   ├── context/                  # 平台上下文
│   │   ├── base.ts               # 基类（生命周期、报告集成）
│   │   ├── web.ts                # Web 上下文
│   │   ├── electron.ts           # Electron 上下文
│   │   ├── android.ts            # Android 上下文
│   │   ├── ios.ts                # iOS 上下文
│   │   └── index.ts              # 统一导出
│   ├── env-config.ts             # 环境配置（URL、cookies、hosts）
│   ├── ai-gateway-adapter.ts     # AI 网关适配器
│   ├── report-helper.ts          # 报告收集与合并
│   ├── reporter.ts               # 自定义 Vitest reporter
│   └── utils.ts                  # 工具函数
├── data/                         # 环境数据
│   ├── test.json                 # test 环境（URL + cookies）
│   ├── test.host                 # test 环境 hosts 映射
│   └── prod.json                 # prod 环境（URL + cookies）
├── .env                          # 环境变量配置
├── vitest.config.ts
└── package.json
```

## 准备工作

### 1. 安装依赖

```bash
npm install
```

### 2. 配置 AI 网关

在 `.env` 中配置 AI 网关参数：

```env
GATEWAY_URL="https://ai-gateway.wps.cn/api/v2/llm/multimodal"
GATEWAY_INTENTION_CODE="your_intention_code"
GATEWAY_UID="your_uid"
GATEWAY_PRODUCT_NAME="your_product_name"
GATEWAY_PROVIDER="ali"
GATEWAY_API_KEY="your_api_key"
GATEWAY_MODEL_NAME="qwen3-vl-plus"
GATEWAY_MODEL_FAMILY="qwen3-vl"
```

设置 `GATEWAY_URL` 后，所有平台会自动通过网关调用 AI 模型，无需在测试文件中做任何修改。

### 3. 配置测试环境

通过 `.env` 中的 `TEST_ENV` 切换环境（`test` 或 `prod`）：

```env
TEST_ENV="test"
```

每个环境的 **域名**、**Web cookies**（`webCookies`）及可选的 **管理员 cookies**（`adminCookies`）存放在 `data/<env>.json`；hosts 映射存放在 `data/<env>.host`（标准 hosts 文件格式，可直接从 SwitchHosts 复制）。Web 入口 URL 一般为 `https://${getDomain()}/email/` 等形式，由用例自行拼接。

### 4. 平台配置

- **Web**：无需额外配置，自动使用 Playwright Chromium。
- **Electron**：在 `.env` 中设置 `WPS_XIEZUO_PATH` 指向应用可执行文件路径。
- **Android**：连接设备或启动模拟器，确保 `adb devices` 可列出。
- **iOS**：确保 WebDriverAgent 在目标设备上运行，默认端口 8100。

## 运行测试

```bash
npm run test              # 运行所有测试
npm run test:web          # 仅 Web 测试
npm run test:electron     # 仅 Electron 测试
npm run test:android      # 仅 Android 测试
npm run test:ios          # 仅 iOS 测试
npm run test:ui           # 打开 Vitest UI
```

## 核心 API

### 平台上下文

每个平台提供两种使用模式，回调中的 `ctx` 和 `it` 参数的 `vitestCtx` 职责不同：

| 参数 | 类型 | 来源 | 用途 |
|------|------|------|------|
| `vitestCtx` | Vitest `TestContext` | Vitest 框架（`it` 回调参数） | 测试元信息（用例名称、状态），用于生成报告分组 |
| `ctx` | `Web` / `Electron` 等 | 项目封装的平台上下文 | 实际操作页面：`ctx.page`（Playwright DOM 操作）、`ctx.agent`（Midscene AI 操作） |

**`setup()` 模式** — 适合多个 `it` 共享同一个上下文：

```ts
describe('测试套件', () => {
  const ctx = Electron.setup({ path: '...', launchDelay: 10_000 });

  it('用例1', async () => {
    await ctx.agent.aiTap('按钮');
  });

  it('用例2', async () => {
    await ctx.page.getByRole('button').click();
  });
});
```

**`run()` 模式** — 适合单个 `it` 独立管理生命周期：

```ts
it('发送邮件', (vitestCtx) =>
  Web.run(`https://${getDomain()}/email/`, vitestCtx, reportHelper, { ...options, cookies: getWebCookies() }, async (ctx) => {
    await ctx.page.getByRole('button').click();
    await ctx.agent.aiWaitFor('操作完成');
  }));
```

### 环境配置

```ts
import { getDomain, getWebCookies, getAdminCookies, getEnv } from './src/context';

getEnv(); // 'test' | 'prod'，读取 TEST_ENV
getDomain(); // 当前环境站点域名
getWebCookies(); // 当前环境的 Web 端 cookies
getAdminCookies(); // 可选的管理员 cookies（无则返回 []）
```

### Hosts 映射

```ts
import { applySystemHosts, restoreSystemHosts } from './src/context';

applySystemHosts(); // 将 data/<env>.host 写入系统 hosts
restoreSystemHosts(); // 清理写入的 hosts 条目
```

## 参考

- https://midscenejs.com/integrate-with-playwright.html
- https://midscenejs.com/android.html
- https://midscenejs.com/ios.html
- https://midscenejs.com/computer.html
- https://midscenejs.com/api.html
