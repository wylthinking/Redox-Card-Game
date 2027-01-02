# 氧化还原牌 · 单实例发布与恢复

## 1. 构建和发布

使用 Node 24 LTS。构建机保留开发依赖，在干净的发布副本运行下列命令。测试使用独立临时目录，事先取消 REDOX_TEST_ORIGIN、REDOX_ROTATE_SECRET 和管理员初始化变量，不指向正式服务。

```sh
npm ci --include=dev
npm run build
npm run self-test
npm run test:accounts
npm run test:online
npm run test:browser
npm run test:startup
npm run bench:snapshot
```

每次发布应将同一次构建的 dist/client、dist/server、dist/shared 与根目录 package.json、check-build.mjs 一起交付。不要混用新旧构建。上线使用 `npm run serve`，npm 的 preserve 前置脚本检查入口后执行 `node dist/server/server.js`。该路径不安装工具，不运行 Vite。保留根目录 server.js 时也可使用 `REDOX_SKIP_BUILD=1 npm start`。开发用 npm start 仍会检查工具及构建前端，npm run dev 只用于本地开发。

## 2. 初始化与服务

在应用目录内保留私有 data/，发布文件不能覆盖它。示例根目录为 /opt/redox，部署前创建非 root 服务用户 redox，仅允许它写 data/，目录权限 0700，应用和构建产物只需可读。禁止将整个项目目录静态公开。防火墙仅允许需要的 HTTPS 来源和受控管理入口，不开放 Node 及 Vite 端口。

**首次初始化**应在开放入口前进行。以服务用户在私有终端进入应用目录。通过密码管理器提供独立管理员强密码。首次缺少管理员变量时会随机生成，初始凭据仅显示一次，勿将该输出转入公共日志。已有用户库不接受初始化变量改密。

```bash
umask 077
export NODE_ENV=production HOST=127.0.0.1 PORT=3100
read -r -p '管理员用户名 ' ADMIN_USERNAME
read -r -s -p '管理员密码 ' ADMIN_PASSWORD
export ADMIN_USERNAME ADMIN_PASSWORD
npm run serve
# 核对初始化及登录后按 Ctrl+C，清除变量
unset ADMIN_USERNAME ADMIN_PASSWORD
```

只允许一个进程写同一数据目录。示例使用固定非 3000 端口。3000 保留开发时自动回退行为。首次初始化后可按下例配置 systemd，先确认 npm 路径。已有旧版库需先在维护窗口中备份、以相同目录启动一次以生成 settings.json、meta.json，再启用下方文件检查。

```ini
[Unit]
Description=Redox Card Game
After=network.target

[Service]
User=redox
Group=redox
WorkingDirectory=/opt/redox
Environment=NODE_ENV=production
Environment=HOST=127.0.0.1
Environment=PORT=3100
Environment=REDOX_TRUST_PROXY=1
ExecStartPre=/usr/bin/test -s /opt/redox/data/users.json
ExecStartPre=/usr/bin/test -s /opt/redox/data/secret.json
ExecStartPre=/usr/bin/test -s /opt/redox/data/sessions.json
ExecStartPre=/usr/bin/test -s /opt/redox/data/settings.json
ExecStartPre=/usr/bin/test -s /opt/redox/data/meta.json
ExecStart=/usr/bin/npm run serve
Restart=on-failure
RestartSec=5
UMask=0077
NoNewPrivileges=true
PrivateTmp=true

[Install]
WantedBy=multi-user.target
```

保存为 redox.service 后运行 `sudo systemctl daemon-reload`、`sudo systemctl enable --now redox`。从服务器回环请求 `curl -fsS http://127.0.0.1:3100/api/health`，应返回 {"ok":true}。健康检查不替代登录与联机验证。

## 3. HTTPS 与 SSE

以下示例假设单层 Nginx 直接接收访客请求并覆盖 X-Forwarded-For，Node 仅本机可访问。只有满足该条件才启用 REDOX_TRUST_PROXY=1。默认使用 socket 地址，开启时读取 X-Forwarded-For 最右侧有效 IP 位置，格式无效回退到 socket 地址。多级代理需先在可信网关确定真实来源。保持页面、API、SSE 同源。不要用 Basic Auth 占用 Bearer 请求头。

```nginx
server {
    listen 443 ssl;
    server_name <站点域名>;
    ssl_certificate <完整证书链>;
    ssl_certificate_key <证书私钥路径>;

    # 朋友内测保留以下两行，填写可信来源
    allow <可信网段>;
    deny all;
    client_max_body_size 512k;
    location / {
        proxy_pass http://127.0.0.1:3100;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header Authorization $http_authorization;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header Connection "";
        proxy_buffering off;
        proxy_cache off;
        proxy_read_timeout 90s;
        gzip off;
    }
}
```

替换占位符并运行 nginx -t 后再重载。若请求在代理层被体积限制拒绝，响应体由代理生成。应用层超限使用 JSON error。不要重复添加或覆盖应用的 CSP Report-Only 头。浏览器只报告，策略不强制执行。报告路径 /api/csp-report，只记时间、枚举化指令和资源类别，舍弃网址和代码样本。参考 [Nginx 代理文档](https://nginx.org/en/docs/http/ngx_http_proxy_module.html) 和 [OWASP CSP 指南](https://cheatsheetseries.owasp.org/cheatsheets/Content_Security_Policy_Cheat_Sheet.html)。

## 4. 准入与资源

管理页三个开关 registrationEnabled、guestRoomCreation、guestRoomJoin 均默认 true。关闭后相应请求返回 403，登录用户不适用游客限制。已有席位不自动退出。账号改密、注销全部设备和管理员重置密码的行为见 [README](README.md)。禁用仅针对账号身份。管理员重置只允许普通用户。没有邮件找回或邀请制。

按 IP 独立计算以下 POST 请求，固定 60 秒窗口，超限 429 并返回 Retry-After 秒数。GET、SSE 不计入。可用正整数覆盖默认值。

| 入口 | 每分钟 | 环境变量 |
|---|---:|---|
| 登录 | 10 | REDOX_LIMIT_LOGIN |
| 注册 | 5 | REDOX_LIMIT_REGISTER |
| 头像 | 10 | REDOX_LIMIT_AVATAR |
| 建房 | 10 | REDOX_LIMIT_CREATE |
| 入房 | 30 | REDOX_LIMIT_JOIN |
| CSP | 30 | REDOX_LIMIT_CSP |

账号与房间 JSON 按 UTF-8 字节限 8 KiB，头像 512 KiB，CSP 和其他 JSON 16 KiB。房间上限 REDOX_MAX_ROOMS=300，每房 REDOX_MAX_ROOM_SSE=24，总连接 REDOX_MAX_SSE=500，满额返回 503。每 15 秒发送心跳，客户端 45 秒无完整帧后中止重连，约 1.5 秒后重试。无连接且最后一次房间状态更新超过 1 小时回收。重启清空房间及限流计数。

## 5. 备份、恢复与密钥轮换

数据统一在 data/ 或指定的同一 REDOX_DATA_DIR 内。备份包含 users.json、sessions.json、secret.json、avatars/、settings.json、meta.json、audit.jsonl、csp-reports.jsonl、两种日志的 .1.jsonl 以及可能存在的 secret.previous-<时间戳>.json。日志在首次写入时生成。各日志超过 2 MiB 前轮换并只保留上一次。审计字段为 time、operatorId、targetId、action、result、previousRole、nextRole 和可选 detail。日志不可写会告警，已完成的管理操作仍生效。监控 stderr 和磁盘容量。

- 在无对局的维护窗口停服，对整个目录制作同一时点的加密备份。限制访问，禁止将备份放进公开目录、提交或粘贴到工单。换版本前和日常定期备份。
- 演练时解密到权限受限的临时副本，设置 REDOX_DATA_DIR 指向副本，用独立回环端口运行同版本 serve。检查健康、测试账号、头像、设置和审计。检查现有账号会话是否应该全部撤销。只在完成演练后按保管策略清理副本。
- 恢复正式服务时先停机并另存当前目录，再整体恢复，检查属主与权限。从备份恢复旧数据会回滚账号、角色与会话，必要时在开放前轮换密钥。重启不能恢复内存房间。
- schemaVersion 当前为 1。旧版没有 meta.json 时按现有用户与会话格式校验后补齐。未知版本、结构损坏或已有元数据却缺少设置时拒绝启动。生产已有 users.json 内容为 [] 时拒绝，只有确认要初始化空库才临时使用 REDOX_ALLOW_EMPTY_USER_STORE=1。首次缺少用户文件仍走新建流程，务必核对目录。缺失密钥会自动生成，原受保护会话将失效。
- 轮换前先备份并停止常驻实例。以同一服务用户、目录及配置执行一次 `REDOX_ROTATE_SECRET=1 npm run serve`。旧密钥独占备份为 secret.previous-<时间戳>.json，清空全部账号会话并写入新密钥，不迁移旧摘要。用户密码不变。检查轮换审计及重新登录后停止临时实例，以正常配置重启。进程仅在启动初始化时消费开关，勿将轮换变量留在 systemd 或父进程环境，否则下次启动会再次轮换。

## 6. 页面渲染检查清单

当前应用源码中 innerHTML 写入点全部位于 src/client/ui/table.ts。下表列出本版行号，后续优先按函数和元素定位。

| 行 | 目标 | 动态值与处理 |
|---|---|---|
| 132 | start-game | 根据是否已有对局选择固定按钮文案 |
| 245 | ap | actionPoints.toFixed(2) 与固定单位 |
| 258 | solution-cards | zoneMarkup，化学式在属性和文本中使用 escapeHtml，物态限定枚举，其余为数值 |
| 260 | gas-cards、solid-cards | 复用相同 zoneMarkup 或固定空状态文字 |
| 311 | hand | 固定等待文字 |
| 313 | hand | cardMarkup 转义卡牌 ID 串和化学式，叠放标志、物态、图标来自固定分支，数量、索引、时长和尺寸为数值 |
| 479 | 终局手牌 | 与 313 共用模板 |

escapeHtml 在 src/client/hand-view.ts。账号昵称、签名、房间名牌、错误、房间码和记录均走文本节点或 textContent。头像经同源路径校验后赋给 Image.src。入口加载提示用 CSS 延迟显示，main.ts 加载后移除，HTML 不使用内联脚本处理器。浏览器回归检查含标签字符的昵称保持原文且不生成图片节点。

## 7. 发布验收

在两份独立浏览器配置文件中登录、上传头像、准备并开始房间。静置数分钟，检查出牌、断网恢复、席位隐私和退出。核对注册关闭、管理员重置及全设备退出。确认浏览器看到的是 Report-Only，未启用强制 CSP。核对发布包中没有 data/、环境文件或测试账号。所有上述部署步骤需在目标环境独立验收。
