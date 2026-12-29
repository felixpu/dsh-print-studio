# 账号与权限（Cloudflare 免费线路）

打印工具箱认证版运行在 **Cloudflare Pages + Pages Functions + D1** 上，不绑定信用卡、不使用 Cloudflare Zero Trust。账号、会话与工具权限由自己的 Worker 代码和 D1 数据库管理；打印历史与付款基础资料仍只存在各自浏览器，并按账号 ID 隔离。

## 免费额度与边界

- Pages 静态资源请求免费且不计流量；免费版每月 500 次构建。
- Workers Free：每天 100,000 次请求、单次 10 ms CPU。PBKDF2 在浏览器端执行，服务端对派生凭证只做一次快速加盐 SHA-256；普通会话校验也只做 SHA-256。
- D1：用于 users、sessions、login_attempts、audit_log；办公室规模远低于免费额度。
- 免费版没有 SLA。自助部署、忘记密码等运维由管理员负责。

## 当前安全基线

- 密码：浏览器端用 WebCrypto 计算 `PBKDF2-HMAC-SHA256(password, "print-toolbox:v1:" + 规范化用户名, 210000 次, 32B)`，得到 43 位 base64url 凭证（密码不 trim，用户名 trim + 小写）；服务端不接收明文、不做 PBKDF2，只接收该凭证并存储 `SHA-256(随机 16B salt || 凭证)`，校验恒时比较。该拆分既降低 Workers 免费 CPU 风险，又让离线破解每个口令必须付出 210,000 次 PBKDF2 的代价。旧服务端 PBKDF2 用户行不兼容，新部署从空库开始。
- 会话：32 字节随机 token，仅通过 `HttpOnly; SameSite=Lax` Cookie 传递；D1 只存 SHA-256 哈希，12 小时过期；停用账号、删除账号、重置密码会撤销会话。HTTPS 时 Cookie 加 `Secure`，响应加 HSTS。
- 防爆破：15 分钟内同一用户名失败 ≥5 次或同一 IP 失败 ≥20 次触发 429 并返回 Retry-After；失败与成功登录写入 audit_log。
- 请求校验：登录/管理写操作要求同源 Origin 与 JSON 请求；请求体上限 8 KB；未知用户名也执行等价 PBKDF2 以减轻枚举时序差异。
- 管理权限：只有 `role=admin` 可访问 `/api/admin/users`；禁止停用/降级/删除最后一个管理员或自己；普通用户非法工具过滤为 `layout/payment` 白名单。
- 本机数据隔离：打印历史 IndexedDB 名带账号 ID 后缀；付款基础资料 localStorage key 带账号 ID 后缀。退出登录清认证 profile 与 Service Worker 缓存，不删除业务数据。
- 工具可见性：前端按 `/api/auth/me` 返回的 `tools` 显示/隐藏工具；`layout=自由排版打印`、`payment=付款申请单`。打印工具箱的代码是公开前端代码，权限界面控制不构成代码保密；业务数据未上传服务器。

## 首次部署步骤（管理员执行）

```sh
cd ~/git/dsh-print-studio
npm install
npm run build:web
npx wrangler login
npx wrangler d1 create dsh-print-toolbox-auth
```

把 `wrangler d1 create` 返回的 `database_id` 写入 `wrangler.toml` 的占位符 `REPLACE_WITH_REAL_D1_DATABASE_ID`，然后：

```sh
npx wrangler d1 migrations apply DB --remote
npx wrangler pages project create dsh-print-toolbox --production-branch main
npx wrangler pages deploy site
```

部署完成后打开 `https://dsh-print-toolbox.pages.dev`（实际地址以 Cloudflare 返回为准）。首次访问且数据库为空时，页面会要求创建管理员账号；初始化后该入口自动关闭。管理员登录后可在「账号管理」添加同事账号、设置初始密码、勾选可用工具（自由排版打印 / 付款申请单）；新账号与重置密码后的用户首次登录必须改密。

## 本地开发与测试

```sh
npm run build:web          # 生成 site/（含 login.html）
npm run dev:cf             # http://127.0.0.1:8788，使用本地 D1：.tmp-auth-d1
npm run test:auth          # 后端单元测试
npm run test:auth:integration  # 真实 wrangler pages dev + 本地 D1 集成测试
npm test                   # 全部单测（集成测试默认跳过）
```

本地 D1 数据位于 `.tmp-auth-d1/`（已忽略），删除该目录即可重置本地账号。
