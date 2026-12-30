# 双线路发布与回滚

门户已从同一仓库向 ESA 与 Cloudflare 发布。平台上的生产路由独立管理。每次发布后分别检查 `/h11/status`、实际页面和资源摘要。源站流程变更另见[登录配置](authentik-login.md)。

## 哪些东西一起交付

| 位置 | 内容 | 对外可见性 |
| --- | --- | --- |
| `release/assets/` | 两端共用的 JS、CSS、字体、品牌图片及许可证 | 唯一静态资源目录，公开路径以 `/h11/` 开头 |
| `release/cloudflare/index.js`、`release/wrangler.toml` | 已内嵌网页框架的 Cloudflare Worker 与资源绑定 | 函数入口和配置，路由由平台维护 |
| `release/esa/index.js`、`release/esa.jsonc` | 同一网页框架的 ESA 函数与 Pages 配置 | 函数入口和配置，无重新构建命令 |
| `release/routes.json` | 版本号、功能开关、两端路由建议、资源和函数 SHA-256 | 运维清单，不作为公开接口 |
| `authentik/h11-email-recovery.yaml` | 可选的独立密码恢复流程 | 保留在源码中，单独审核，不放进边缘包 |

从仓库运行 `npm run check:package` 检查目录。解压独立包后，可以在源码目录通过 `node --input-type=module -e "import {checkPackage} from './scripts/transition.mjs'; await checkPackage('解压目录')"` 检查。摘要可发现拷贝错误，校验时还要核实包的来源。

不要将 `dist/`、`.output/public/`、`release/` 整个目录或源码仓库作为 Pages 的静态目录。两个平台从 Git 分别构建时，Nuxt 生成的构建标识可能不同。核对同一提交和功能开关，用两端实际资源摘要、跨线路加载与原版回退验证兼容性。手动交付时可以用同一个发布包。

## 单域名与回源

现状为 DNSPod 按线路分别返回 ESA 和 Cloudflare 目标。继续使用 `https://sso.haori.ink`，保留已有回源目的地。两条线路都要用对应的站点规则，先核实账号权限、站点接入形态、证书、路由配额、路径优先级以及回退行为。当前发布包没有指定账号 ID、源站 IP、密钥或线上路由。

- **Cloudflare** 使用现有代理站点的 Worker Routes 和 Static Assets 绑定 `ASSETS`。只在站点已支持该主机的路由时使用。不要把整个 SSO 主机改成仅服务静态文件的自定义域名。按 `routes.json` 的 `routes` 核对路径，尾部通配符使带查询的链接也能进入函数。函数再次检查精确路径，未知路径交给原站。裸根目录规则只匹配不带查询的 `/`，根目录加查询时可继续走原站，不要为此增加全站通配。
- **ESA** 使用同一站点的函数和 Pages，并按 `esaRoutes` 配置 Host、GET / HEAD、精确路径及 `/h11/` 前缀。注意路径与尾斜杠。原版回退的请求按清单排除。默认静态文件先命中，也支持函数优先时的 `env.Assets.fetch`。不要设置 `assets.notFoundStrategy`，否则导航请求可能绕过函数。已知资源缺失必须返回 404，不得回送登录页。函数的意外未命中使用 `cdnProxy: true` 和手动重定向，必须在真实站点确认不会递归。
- **源站** 两边均使用同一套 Authentik 会话、缓存、数据库、签名设置和时间基准。认证请求不重新用公共分线路域名做二次解析。保留外部 Host、HTTPS 协议、Origin、查询编码、Cookie、多个 Set-Cookie、CSRF 头、重定向和请求体。可信代理名单只包含实际入站代理。边缘清理不可信的客户端转发头，源站按两条链路的明确规则还原真实 IP。
- **流量边界** 只接管清单中的门户和已核对过的 `/if/flow/{slug}/` 入口。仅 `/if/user/settings/sources` 这个关联完成地址精确跳回门户。`/api/v3/`、`/flows/`、`/application/`、`/source/`、`/if/admin/`、其他 `/if/user/`、未知流程、Telegram 原生预认证、`/ws/`、`/.well-known/`、`/outpost.goauthentik.io/`、`/static/` 和媒体资源沿用原站。切勿给 `/*`、`/if/*` 或 `/if/flow/*` 配置 SPA 兜底。已知流程 URL 默认进入自定义门户，只有显式的 `?h11_native=1` 才回到 Authentik 原版页面。`sfe` 和 `inspector` 不再绕过门户。

## 缓存、风控和跨境

1. 认证页面、API、验证码、重定向、返回 Set-Cookie 的响应和 `/h11/status` 禁止缓存。明确配置两端的绕过缓存规则，避免站点级“缓存所有内容”覆盖响应头。仅带内容哈希的 JS、CSS、字体适合长期缓存。固定名称的品牌图和许可文件按短缓存或发布时刷新。
2. 不重写 HTML、不插入统计脚本、不自动合并或压缩脚本。内联脚本内容和 CSP 摘要在构建时确定。不要将登录查询、邮件链接、授权码、手机号、密码和验证码记录到请求日志、埋点或错误平台。源站和两侧 WAF 都要核对脱敏设置。
3. 验证流程 API 返回预期 JSON，WAF 不向 API 注入 HTML 挑战或对写请求做透明重试。检查 WAF、请求体大小、图片上传、CORS 与 CSRF。限流、邮件发送、短信次数和注册资格在共同的源站实施。两个提供商的独立限流计数不能作为全局总量。按钮倒计时只改善交互。
4. 从真实境内和境外网络分别测试回源延迟、邮件、短信、Turnstile、外部登录与头像。前端不使用外部字体或 JS CDN 加载核心页面。外部登录和按需出现的人机验证仍涉及第三方。若源站在境外，身份数据仍要跨境传输。部署前另行核对数据处理位置、告知文本、日志留存和适用要求。
5. 切线路时同源 Cookie 仍能随请求发送。节点 IP、风控评分、区域识别、挑战令牌的上下文可能改变，不能保证每个挑战无感续接。对已提交但网络超时的步骤，先检查源站结果，不要盲目重放验证码或创建账号。

## 上线顺序与验证

按变更范围复查以下项目。无头浏览器使用模拟账号的结果与生产账号实测分开记录。

- [ ] 保存两个平台当前路由、缓存和 WAF 配置及回退方式，确认可以直达原版登录和管理后台。开启邮箱找回前按 [邮件核对表](authentik.md) 独立验证。没有完成时保持 `features.emailRecovery=false`。
- [ ] 在安全测试环境装载同一份包。先让两边的 `/h11/` 资源和状态可用，再接入测试范围内的页面。跨域预览只能检查渲染，真实 Cookie、RP ID 和 OAuth 回调必须在正确的同源环境测试。
- [ ] 请求每一侧的 `/h11/status`，确认 `edge` 分别为 `esa` 和 `cloudflare`，`release` 相同且与清单一致。检查 HTML 的 `X-H11-Release`、CSP、`Cache-Control`、脚本 MIME、文件摘要、HTTPS 和证书。验证不存在的 JS 返回 404。
- [ ] 确认路径未误接管。检查管理后台、`h11_native=1` 原版入口、未知流程、来源回调、OIDC discovery 和 WebSocket。验证带 `sfe`、`inspector` 的已知流程仍显示自定义门户。若有嵌入式登录或静默授权，单独核对 iframe 要求，门户页面默认禁止嵌入。
- [ ] 使用隔离测试账号完成密码登录、多因素验证、真实设备通行密钥、公开和内部注册、邀请与拒绝路径、地区同意、激活链接、短信找回、邮箱变更、绑定与解绑、资料照片、关联服务、结束其他会话以及单点退出。对启用的邮箱找回补做有效和失效链接检查。
- [ ] 真实应用发起 OIDC 授权，保留原始 state、nonce、重定向和 PKCE 参数。检查应用发起后切注册、找回、通行密钥和外部来源，再回到原应用。包括直接登录、应用授权和应用退出后退出整个账号。
- [ ] 同一浏览器保持主机名、Cookie 和 TLS 不变，在用户名与密码、选择与提交验证码、打开激活邮件以及授权返回之间分别切换线路，双向重试。核实两边 API 命中同一会话、无重复发信、无错误缓存。对不可用的第三方服务测试可恢复错误。
- [ ] 定向开放，按线路分别观察状态码、回源超时、认证失败率、验证码错误、资源 404 和异常重定向。全部验证后再扩大覆盖。

## 后续跨版本升级

初次接入时，两边先装好静态资源，再接管页面。已有上一版独立包时，在源码目录执行以下离线准备命令。参数是上一版已解压目录，当前版本为 `release/`。

```powershell
npm run prepare:transition -- E:/saved/h11-previous
```

工具校验两套资源并在 `artifacts/<旧版本>-to-<新版本>/` 下创建两个目录。不会覆盖已有输出，不会操作云资源。

1. `1-preload` 保留旧页面和旧函数，附带两版脚本、样式和字体。两边都准备好以后才切页面。
2. `2-switch` 使用新页面和新函数，继续保留旧资源，允许用户在此期间刷新或切换线路。
3. 状态稳定、旧会话窗口结束后再改用干净的新包。固定名称的 Logo、许可证使用各自阶段的版本。此工具解决静态文件缺失，新的流程和源站配置仍需兼容旧页面。

## 回滚

如果出现页面白屏、验证码异常、错误跨域、登录循环或鉴权 API 被缓存，停止扩大流量。先撤销受影响的门户和已接管流程的路由，让其恢复原站，保留静态资源供已打开页面读取。已有旧版时可先回到 `1-preload`，待旧页面恢复后再清理新资源。验证两边原版登录和应用回调，清理错误的缓存规则与已缓存的私有响应。回滚不需要清空所有用户会话，也不应删除原有注册流程。若本次另启用了邮件恢复，单独评估停用该蓝图对应流程和处理已发出的链接。

## 相关文档

[Cloudflare 静态资源路由](https://developers.cloudflare.com/workers/static-assets/routing/worker-script/) · [Cloudflare Routes](https://developers.cloudflare.com/workers/configuration/routing/routes/) · [ESA Pages 构建](https://help.aliyun.com/zh/edge-security-acceleration/esa/build-pages) · [ESA 函数访问静态资源](https://help.aliyun.com/zh/edge-security-acceleration/esa/user-guide/access-assets-using-edge-functions)
