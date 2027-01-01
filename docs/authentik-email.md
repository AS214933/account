# Hyperion 11 Authentik 邮件样式

`authentik/custom-templates/` 是 Authentik 2026.11 的自定义模板目录。它覆盖以下内置邮件：

| 模板 | 用途 |
| --- | --- |
| `account_confirmation` | 注册激活和邮箱确认 |
| `email_otp` | 邮箱 MFA 验证码 |
| `password_reset` | 密码重置和恢复邮件 |
| `invitation` | 邀请邮件 |
| `event_notification` | 事件通知 |
| `setup` | 邮件配置测试 |

模板保留 Authentik 原有变量和路径，流程、令牌、过期时间、链接和事件字段仍由 Authentik 生成。模板只改变邮件呈现，不改变验证逻辑。

## 部署

生产部署将 `authentik/custom-templates` 以只读方式挂载到 Authentik `server` 和 `worker` 的 `/templates`，再只重建这两个服务。当前生产主机 `/root/authentik` 已完成该部署，数据库、Redis、短信服务和现有流程没有改动。模板来源由 Django 的 `/templates` 目录优先加载。

已完成的生产核验包括两个容器的健康状态、只读挂载、模板校验和、Django 实际渲染，以及所有内置邮件模板的加载来源。未发送额外测试邮件，因此 SMTP 凭据和发信流程没有被测试动作改变。

## 视觉实现

邮件遵循 `DESIGN.md` 的 `ink`、`signal`、`beacon`、`paper` 和 `rule` 色值。验证码是唯一使用明黄定位色的主要区块，按钮使用亮蓝实底白字，正文保持深蓝。邮件不加载外部脚本、图片或字体，Logo 继续使用 Authentik 的 `cid:logo` 内嵌附件。
