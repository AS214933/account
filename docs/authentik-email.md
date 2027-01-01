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

把 `authentik/custom-templates` 以只读方式挂载到 Authentik `server` 和 `worker` 的 `/templates`，再重启两个服务。当前仓库没有源站容器权限，所以提交模板不会自动改变生产邮件。部署后在后台检查邮件阶段的模板选项仍为内置名称，并发送一封测试邮件验证 HTML 和纯文本部分。

## 视觉实现

邮件遵循 `DESIGN.md` 的 `ink`、`signal`、`beacon`、`paper` 和 `rule` 色值。验证码是唯一使用明黄定位色的主要区块，按钮使用亮蓝实底白字，正文保持深蓝。邮件不加载外部脚本、图片或字体，Logo 继续使用 Authentik 的 `cid:logo` 内嵌附件。
