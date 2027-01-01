# Hyperion 11 账号中心

为 `sso.haori.ink` 定制的中文账号门户。用户可以登录、注册、找回密码、管理个人资料和登录安全。账号、权限、验证码、邮件、短信和会话都由同一个 Authentik 实例管理。

**门户已在境内 ESA 和境外 Cloudflare 上线。** 两条线路共用 Authentik。登录时可选择记住会话 30 天。邮箱验证码的发信配置、启用条件和回滚见[登录配置](docs/authentik-login.md)。当前密码找回默认使用短信，邮箱找回单独控制。Authentik 的 Hyperion 11 邮件模板见[邮件样式](docs/authentik-email.md)。

[浅色登录页](docs/previews/login.png) · [深色登录页](docs/previews/dark.png) · [手机登录页](docs/previews/mobile.png) · [个人资料](docs/previews/account.png) · [手机个人资料](docs/previews/account-mobile.png)

## 先在本机看看

需要 Node.js 26 和 npm。已有 `release/` 和依赖时，直接运行最后一行即可。

```powershell
npm ci
npm run build
npm run preview
```

打开 [本机预览](http://127.0.0.1:4182/__preview/)，选择登录、公开注册、内部注册、找回密码或示例账号。按 Ctrl+C 可以结束。预览仅在本机监听，使用虚构数据，展示页面和表单，不连接线上身份服务。请勿输入真实密码、验证码或个人资料。完整交互由浏览器自动化测试模拟。

## 一套代码，两条线路

```text
浏览器访问 sso.haori.ink
          │
       DNSPod 分线路
          ├── 境内 → ESA 函数和 Pages ─────────────┐
          └── 境外 → Cloudflare Worker 和静态资源 ──┤
                                                 │
       门户页面和 /h11/ 资源在边缘返回              │
       登录、API、回调、后台仍由同一 Authentik 处理 ←┘
```

- 前端使用 Nuxt 4、Vue、Pinia 和本地样式。Logo、图标、浅色和深色主题沿用 Hyperion 11 的品牌资源。字体、脚本与样式都打进静态包。
- Worker 负责匹配页面、设置安全响应头、提供静态文件和版本检查。两个平台共享同一份路由代码，差异集中在 [Cloudflare 适配器](edge/cloudflare.ts) 和 [ESA 适配器](edge/esa.ts)。
- 浏览器直接调用同域的 `/api/v3/`。需要写入时按 Authentik 约定读取当前的 CSRF Cookie 并发送请求头。没有新增 Fastify 服务、管理员令牌、发信接口、对象存储或边缘会话库。
- 单域名让同一浏览器在两条线路上使用同一套会话 Cookie。用户换节点后能否继续还取决于源站是否共享会话、两端版本是否兼容、Cookie 和回源头是否正确，以及区域策略和验证服务是否可用。境内访问海外源站和第三方服务仍可能受跨境网络影响。

## 入口和范围

| 路径 | 功能 |
| --- | --- |
| `/`、`/login` | 根据会话进入个人资料或登录。支持用户名、邮箱和实例下发的外部登录方式 |
| `/login/passkey` | 通行密钥或安全密钥登录 |
| `/register` | 唯一默认注册入口，使用 `h11-public-enrollment` |
| `/register/internal` | 独立内部注册入口，使用 `h11-internal-enrollment`。资格和认领由源站判断 |
| `/recover`、`/recover/sms` | 选择找回方式，使用现有短信找回流程 |
| `/recover/email` | 邮箱找回密码，需先启用下述独立流程 |
| `/account/profile`、`/account/avatar`、`/account/profile/edit` | 个人资料、昵称和照片。照片上传及恢复默认头像走 `h11-user-settings` |
| `/account/email` | 原有 `h11-email-change`，向新邮箱发送验证码后确认更改 |
| `/account/phone`、`/account/phone/unlink` | 手机号绑定、更换和解绑 |
| `/account/password`、`/account/mfa` | 修改密码、管理通行密钥、动态口令验证器和一次性恢复码，源站开放配置后可设置邮箱验证码 |
| `/account/sessions` | 查看自己的登录设备、结束其他会话 |
| `/account/applications`、`/account/groups` | 查看有权使用的应用和所属用户组 |
| `/account/connected` | 查看、关联和解除允许的外部登录服务 |
| `/logout`、`/signed-out` | 确认退出与退出结果 |

用户可见的外部来源为 Discord、Google、Telegram，实际显示还要看 Authentik 的响应。内部认领按原流程进入 Origami。门户已移除原项目的 Datatracker、GitHub 专属功能、备用找回邮箱、令牌管理、原机构邮箱限制和迁移逻辑。原站启用的来源和权限没有被远程修改。一次性 MFA 恢复码与 API 令牌是两项不同功能。

[流程映射](shared/portal.ts) 是唯一的路径和流程清单。注册邀请、地区告知、旧账号认领、邮箱验证和加入用户组均按源站给出的步骤运行。遇到不支持的步骤可以继续使用原版界面。[流程核对表](docs/authentik.md) 列出了本次对接的字段和约束。

## 邮箱找回的启用条件

现有实例已经有邮件能力，两个注册激活阶段各自配置了发件参数。实例检查时没有找到可直接使用的邮箱找回密码流程。仓库提供了 [独立恢复蓝图](authentik/h11-email-recovery.yaml)，默认读取 Authentik 全局邮件配置。若仅在注册阶段配置过 SMTP，需要在 Authentik 内为新阶段配置可用的发件设置。无需把 SMTP 密码交给前端或 Worker。

在测试环境验证发信、链接失效、密码策略以及原注册不受影响后，才把公开构建开关 `H11_EMAIL_RECOVERY` 设为 `true`，同步重建两端。默认值为 `false`。注册激活、修改邮箱、邮箱二次验证和短信找回独立于这个开关。

## 开发和交付

| 命令 | 用途 |
| --- | --- |
| `npm run dev` | 本机前端热更新，无线上 API 代理。查看示例数据请用预览命令 |
| `npm run build` | 生成前端与双端发布目录 `release/` |
| `npm run verify` | 构建、类型检查、代码检查、单元测试、浏览器回归、Cloudflare 本地打包与运行时检查 |
| `npm run check:esa` | 可选的 ESA 官方 CLI 离线打包校验，需按验证说明安装隔离工具 |
| `npm run check:authentik -- <OpenAPI文件> <蓝图Schema文件>` | 检查指定 Authentik 版本的本地接口定义和蓝图 |
| `npm run brand:sync` | 需要刷新品牌时才运行。只读取现有实例的公开品牌接口和同源图片 |

[验证说明](docs/verification.md) · [第七阶段操作和回滚清单](docs/release.md)

仓库推送后两端分别构建，发布后比对脚本、样式和字体摘要。手动交付时可分发同一份 `release/`。其中 `assets/` 是唯一静态公开目录。两份函数、平台配置和 `routes.json` 不属于公开文件。Nuxt 的 `dist` 和 `.output/public` 只作为中间产物。不要把仓库根目录或整个发布包设成静态站点目录。

## 许可

保留上游项目的 [BSD 3-Clause 许可和版权声明](LICENSE)。构建会附带 `/h11/LICENSE.txt` 与 `/h11/_nuxt/THIRD-PARTY.txt`，后者包括随包分发的字体及前端依赖的许可。
