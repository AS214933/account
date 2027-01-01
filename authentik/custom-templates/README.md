# Hyperion 11 Authentik 邮件模板

这组模板覆盖 Authentik 2026.11 的内置邮件类型，使用 `DESIGN.md` 中的视觉规则和 `Hyperion 11` 品牌名。

- 深蓝 `#021E68` 用于正文和标题
- 亮蓝 `#0166D3` 用于链接和主操作
- 明黄 `#F0FA79` 只用于邮箱验证码这个当前目标
- 浅色底 `#F5F7FB` 和分隔线 `#BAC9E2` 保持邮件层次
- 邮件使用安全字体栈，避免依赖外部字体和第三方资源

将整个目录挂载到 Authentik 容器的 `/templates`，保留目录结构。模板文件名覆盖 Authentik 的内置路径，因此现有 Email Stage 和 Email Authenticator Stage 不需要改变 `template` 字段。

Docker Compose 示例：

```yaml
services:
  authentik-server:
    volumes:
      - ./authentik/custom-templates:/templates:ro
  authentik-worker:
    volumes:
      - ./authentik/custom-templates:/templates:ro
```

实际部署需要让 server 和 worker 使用同一份目录，然后重建或重启两个容器。后台的“文件”页面管理的是媒体文件，不能替代 `/templates` 挂载。
