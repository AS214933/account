# 发布验证

## 邮箱验证器与记住会话

2026 年 12 月 30 日在 Windows 上完成构建、类型检查、Oxlint、27 项 Node 测试、54 项浏览器测试、Worker 本地运行、两种 ESA 打包和发布目录检查。离线核对 Authentik 2026.11.0 的 20 个 API 路径、17 类挑战和 14 个蓝图条目。另有 6 项邮箱资格单元测试和使用合成数据的事务检查。

覆盖了密码管理器条件式通行密钥、30 天选项、跨阶段选择、配置邮箱时切换模拟线路、输错验证码后重试，以及无已确认设备时防止误报成功。真实邮件投递、密码管理器解锁签名和登录后 Cookie 到期时间需要独立验收。

## 早期归档

2026 年 12 月 29 日，Windows 上使用 Node 26.7.0、npm 11.19.0、Nuxt 4.7.1、Vue 3.5.48 和无头 Edge 完成。最终归档版本为 `77b8ba5fc1cd17f8`，`emailRecovery=false`。后续重新构建的版本标识可能不同。

| 检查 | 结果 |
| --- | --- |
| 干净安装、构建、边缘 TypeScript 和 Vue 类型检查、Oxlint | 通过 |
| 单元及构建产物测试 | 20 项通过，0 项失败 |
| 浏览器自动化 | 38 项通过，0 项失败 |
| 邮箱找回临时开启构建 | 单独验证了模拟邮件、链接确认和重设密码分支 |
| Cloudflare | 仅 dry-run 和本地运行，验证 49 个公开文件的摘要 |
| ESA | 预打包与二次打包均含 1 个函数入口和 49 个公开文件 |
| Authentik 2026.11.0 | 核对 14 个 API 路径、16 类挑战、8 条蓝图条目 |
| 项目 npm audit | 0 项已知依赖告警 |
| 独立 ZIP | 已解压复核 54 个文件，确认两端版本相同且未启用邮箱恢复 |

本次归档的 SHA-256 为 `791842a6e71e427162773f018996a64ec1b0ea10e508c989814768a77d7928e2`。这份归档用于下一阶段验收，真实服务状态未发生变化。

## 复现方式

使用 Node.js 26。锁文件由 npm 11 生成。下列命令在项目根目录运行。正式验证前先退出曾经手动启动的 4181 端口测试进程，交互预览使用独立的 4182 端口。

```powershell
npm ci
$env:NUXT_TELEMETRY_DISABLED = '1'
$env:WRANGLER_SEND_METRICS = 'false'
$env:H11_EMAIL_RECOVERY = 'false'
npm run verify
npm run check:package
npm audit
```

测试优先使用 Playwright 安装的 Chromium。如果 Windows 没有相应浏览器文件，会使用已安装的 Microsoft Edge 和单独的临时用户目录。两者都没有时可执行 `npx playwright install chromium`。全量验证命令会先构建，单独运行 `npm test` 或 `npm run test:e2e` 需要先生成 `release/`。

单独测试邮箱开关时设 `$env:H11_EMAIL_RECOVERY = 'true'`，运行 `npm run build` 和 `npm run test:e2e -- security.spec.mjs`。验证完毕后恢复默认值并重新构建。测试不会发出任何真实邮件。

### ESA 离线校验

```powershell
npm install --prefix .cache/esa-tools --ignore-scripts --no-fund --no-audit esa-cli@1.0.14
npm run check:esa
```

使用固定版本官方 CLI 的本地压缩模块，在临时目录测试默认重新打包和保留已构建入口两条路径。校验 ZIP 中的文件清单、资源摘要及函数返回值。脚本不调用 CLI 登录、提交、发布或域名管理命令。工具单独安装，不随项目打包，项目的 npm 审计结果也不涵盖该临时工具目录。若升级该 CLI，需要重新核对压缩模块的接口。

### Authentik 离线校验

```powershell
npm run check:authentik -- .cache/schema.json .cache/blueprints-schema.json
```

第一个参数是目标实例公开 API schema 导出的 OpenAPI JSON，第二个参数是对应版本的 Authentik 蓝图 JSON Schema。文件只用作本地验证输入，不随源代码和发布包交付。本工作区保留了本次使用的两个版本为 2026.11.0 的参考文件。新检出时可改传其他位置的同版本文件。

脚本核对 API 方法、查询过滤条件、响应字段、挑战和提交结构。对蓝图检查模型、字段、属性类型、可选值、引用顺序和 `!Find` 的查找条件。引用以占位主键做结构校验，是否能解析出目标实例中的真实对象需要导入时验证。

## 测试覆盖

| 范围 | 验证方式 |
| --- | --- |
| 边缘路由 | 两端函数产出相同 HTML，允许列表、HEAD、未知路径、跨站主机拒绝、原版回退、多个 Cookie、POST 透传、CSP、资源丢失和摘要 |
| 跨线路 | 浏览器使用 Cloudflare 获取 HTML、改走 ESA 函数读取 JS 和 CSS、再切回 Cloudflare 进入注册。另模拟用户名和密码之间切换线路，保留同一会话 |
| 注册与恢复 | 公开注册、内部注册、邀请码、手动同意、旧账号认领、只读字段、拒绝阶段、邮件链接确认、短信错误与重试、邮箱找回开关 |
| 安全 | 多标签页、重复提交、匿名访问敏感设置、CSRF 请求头、严控返回路径、异常信息、未知阶段、模拟 Turnstile、虚拟 WebAuthn 注册和登录 |
| 资料与管理 | 照片格式、裁切与移除、密码、手机号、邮箱、用户组、应用、关联服务、会话、TOTP 和一次性恢复码 |
| 更新与回滚 | 两阶段资源重叠、哈希冲突、重复输出、文件损坏拒绝、独立包配置完整性 |
| 平台适配 | Wrangler dry-run、本机 Workers 运行时读取每个文件、ESA 官方 CLI 双模式压缩与模拟 Assets 绑定 |

## 结果边界

- 浏览器测试使用真实构建的前端和两份边缘函数，身份接口与第三方页面仅使用本机模拟数据。测试目录和预览入口不在发布包里。
- 本地浏览器的虚拟验证器测试确认 WebAuthn 调用和字段传递。没有给用户账号添加安全设备。二维码和验证码是测试数据。
- 判断生产可用性仍需要真实线路、源站会话、WAF、真实邮件短信、外部登录服务和真实设备的验收。见[第七阶段清单](release.md)。
- 当前 Nuxt 与 Vite 在构建时可能提示 CSS 开发 sourcemap 选项弃用。静态包关闭客户端 source map，打包器拒绝分发 .map 文件。Playwright 在 Node.js 26 上也可能提示加载器弃用。这些提示与测试断言分开记录。

## 预览图

[浅色登录](previews/login.png) · [深色登录](previews/dark.png) · [手机登录](previews/mobile.png) · [桌面个人资料](previews/account.png) · [手机个人资料](previews/account-mobile.png)

截图使用本机预览账号与示例邮箱。再次运行浏览器测试会在 `.cache/` 生成当前截图。
