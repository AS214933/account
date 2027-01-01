# Authentik 对接核对表

登录页的通行密钥自动填充、会话延期和邮箱验证器见[登录配置与回滚](authentik-login.md)。Authentik 邮件样式和源站挂载方式见[Hyperion 11 邮件样式](authentik-email.md)。边缘发布不会自动导入蓝图或批量绑定设备。

参照 `sso.haori.ink` 上检查到的 Authentik 2026.11.0 配置。此文记录当时的公开字段、路径和行为，未包含用户信息、密钥、短信参数或 SMTP 凭据。流程执行顺序取决于源站运行时策略。前端收集当前步骤的字段，不能替源站批准注册或决定组成员资格。

## 门户如何执行流程

1. 账号首页和受保护页面读取 `GET /api/v3/core/users/me/`。登录、注册、找回和 OAuth 授权页面不会为了渲染首屏先等待这次请求，而是直接启动对应的 Flow Executor。忽略匿名、停用或无法确认身份的结果。网络异常和没有登录分别处理。
2. 从门户主动开始新流程时，先请求 `/flows/-/cancel/` 清理当前计划，使用手动重定向，随后读取 `/api/v3/flows/executor/{slug}/?query=...`。原生流程、邮件链接、来源回调进入时保留已有计划。
3. 表单提交给相同 Executor，携带服务端指定的 `component`。浏览器发送原站 Cookie，写入时从 `authentik_csrf` 读取当前值写入 `X-authentik-CSRF`。应用不存储会话令牌，不自动重试提交。错误提示不会展示请求 URL 或 Authentik 后台堆栈。
4. 同一 Authentik 会话只保留一份活动计划。在支持 BroadcastChannel 的浏览器中，门户启动新流程时会通知其他门户标签停用旧表单。通道只发“已开始”信号，不发送个人信息。原版页面、其他浏览器或限制了通道的环境无法收到此信号，最终以 Authentik 判断为准。
5. 中间跳转交还给来源或应用，普通登录成功后重新读取会话。已经恢复的 OAuth 授权在拿到源站签发的回调地址后直接交给第三方应用，不再为了这次外跳额外等待一次本地用户接口。普通登录成功后进入个人资料或受限的 `returnTo` 路径。第三方回调只能由源站返回，切换注册或找回时仅透传受控的同源 `next` 和相关上下文。原始查询的转义字符会保留。
6. 未识别的阶段交给 Authentik 原版处理。已知流程路径默认由自定义门户渲染，即使 URL 带 `sfe` 或 `inspector`。只有显式的 `h11_native=1` 才直接回源。自定义页面仍由 Authentik Flow Executor 执行全部服务端验证，原版入口可作为兼容回退。

## 注册与身份来源

| 入口 | 现有流程 | 保留的行为 |
| --- | --- | --- |
| 登录 | `default-authentication-flow` | 用户名或邮箱、密码、实例指定的安全验证、保持登录 |
| 通行密钥 | `h11-passkey-login` | 根据挑战调用浏览器 WebAuthn |
| 公开注册 | `h11-public-enrollment` | 邮箱、邀请码、邀请校验、地区告知、设置密码、写入待激活用户、邮件激活、授予用户组和登录 |
| 内部注册 | `h11-internal-enrollment` | 地区告知、资格和渠道校验、原账号选项、Origami 认领、只读资料、用户名、邮箱、密码、待激活写入、邮件和组检查、登录 |
| 外部来源 | `default-source-authentication`、`default-source-enrollment` | 源站已建立的登录或补全资料计划 |
| 授权 | `default-provider-authorization-explicit-consent`、`default-provider-authorization-implicit-consent` | 展示权限并提交服务端令牌，或依实例的授权策略继续 |
| 退出 | `default-invalidation-flow`、`default-provider-invalidation-flow` | 区分退出账号和结束单个应用会话 |

- 登录页只显示一个“创建账号”链接。内部入口需要显式访问 `/register/internal`，仍有 Authentik 资格校验。路径保密不能替代权限校验。
- 公开和内部注册都保留实际的 CN / EU 条款步骤。静态提示经 HTML 白名单清洗后显示，要求同意的复选框必须手动勾选。切换线路不会在浏览器中改地区、补勾同意或者替换流程。若源站策略按 IP 重新判断，仍可能要求重新确认。
- 邮件里的 `flow_token` 必须先点击“验证并继续”才交给 Executor。Authentik 可能继续下发邮箱确认阶段。这里会显示“确认邮箱地址”，需要再次确认。不得用自动访问测试链接的方式检查邮件投递。
- 外部账号由 `/sources/all/user_settings/` 和 `/sources/user_connections/all/` 提供。仅显示当前用户的关联。门户允许 Discord、Google、Telegram，内部使用的 `h11-origami` 不作为普通登录或关联选项。Telegram 原生预认证和 `/source/` 的回调不拦截。原站关联完成的 `/if/user/settings/sources` 精确返回 `/account/connected`。

## 个人资料与安全

| 功能 | 流程或资源 | 核对重点 |
| --- | --- | --- |
| 姓名、头像和个人照片 | `h11-user-settings` | `name`、`h11_picture`、`h11_remove`，保留联系方式提示。无独立相册或第二个存储服务 |
| 更换邮箱 | `h11-email-change` | `h11_new_address` 后验证 `h11_code`，已绑定的专用邮箱验证器在同一事务内更新并清空旧码 |
| 手机号 | `h11-phone-setup`、`h11-phone-unlink` | 提交号码及验证码，解绑需确认。短信设备不从 MFA 列表直接删除 |
| 修改密码 | `default-password-change` | 核对重复输入，强度提示仅供参考。以实际密码策略为准 |
| 双重验证 | `default-authenticator-totp-setup`、`default-authenticator-webauthn-setup`、`default-authenticator-static-setup` | 二维码在本机生成，通行密钥由浏览器创建，恢复码需确认已保存 |
| 邮箱二次验证 | `h11-email-mfa-setup` | 源站提供配置链接后显示。保留原计划，提交验证码后回读已确认设备，不预取邮件 |
| 找回密码 | `h11-sms-recovery` 和待启用的 `h11-email-recovery` | 仅使用短信或当前主邮箱。短信和邮箱验证设备需先选中触发发送，再单独提交 `code` |
| 设备、会话 | `/authenticators/all/`、`/core/authenticated_sessions/` | 使用当前用户设备接口，按用户名查询会话再核对所属用户，当前会话只能通过退出结束 |
| 应用、组 | `/core/applications/`、`/core/users/me/` | 根据登录身份读取，过滤隐藏或没有可用地址的应用，组成员关系只读 |

上传照片只接受 PNG、JPEG、WebP，原文件不超过 10 MiB。浏览器居中裁切为正方形，最长 1024 像素，重新编码为 data URI 后使用原有资料流程提交。移除图片与上传新图片互斥。显示优先使用 Authentik 返回的头像，加载失败显示姓名缩写。如果实例选择外部头像服务，用户端仍有访问相应图片域名的可能。

## 邮箱找回的启用检查

现有两项注册邮件阶段均使用独立发送设置，没有证据能直接认定全局邮件设置可用。新蓝图单独处理找回，避免调用会激活待注册账号的注册阶段。

1. 在独立测试环境核对 `default-password-change-prompt` 的名称、字段、验证策略和绑定。蓝图通过 `!Find` 使用这个现有对象，不改它的字段。
2. 核实全局 SMTP。若只配置了阶段发件，给新建的 `h11-email-recovery-verify` 在 Authentik 内设置专用发件参数，并确保后续重新应用蓝图不会覆盖这个选择。不要把密码复制到仓库、环境示例或边缘。
3. 明确进入部署阶段后再审核并应用 [蓝图](../authentik/h11-email-recovery.yaml)。它创建独立恢复流程，并绑定账号识别、邮件验证、原密码提示和用户写入。仅未登录用户可用，不能建新用户、激活停用用户或自动登录，不改变品牌默认恢复流程。先检查同名对象，已有对象可能被蓝图更新。
4. 对测试账号验证有效、过期、重复使用和错误链接。验证未知账号不会收到邮件且提示一致，检查限流、密码策略、停用用户和原注册激活。邮件验证阶段设置 20 分钟有效期及 5 分钟窗口内最多 5 次尝试。实际计时和风控由 Authentik 负责。
5. 测试通过后才在同一次前端构建中设置 `H11_EMAIL_RECOVERY=true` 并核对 `release/routes.json`。关闭开关只会关掉自定义入口。若要在源站禁用恢复能力，还需要单独停用这个流程。

## 人机验证和跨境依赖

页面支持 Authentik 下发的独立或内嵌 Turnstile 阶段。脚本按需加载，限制到许可的脚本来源。超时可重试或回原版，缺少有效令牌不能跳过验证。第三方登录、外部头像、验证码和源站回源均应从境内和境外实测。原版遇到同一外部依赖也可能失败。

当前没有新建独立的境内人机验证服务。若需要改用另一家服务，须先让 Authentik 能签发并验证对应挑战，再同步客户端适配和 CSP，不能在边缘根据访问地直接放行。手机短信找回与人机验证是独立能力。
