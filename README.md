# 氧化还原牌 REDOX

## Windows 本地启动

在项目目录打开 PowerShell，使用 Node.js 24 和随附的 npm。首次运行或锁文件变化后安装开发依赖。运行时没有第三方依赖。

```powershell
Set-Location 'D:\Projects\Redox Card Game Main'
node -v
npm ci
# 如果旧版静态服务器仍在托管项目根目录，先将账号目录设在项目外。
# $env:REDOX_DATA_DIR = Join-Path $env:LOCALAPPDATA 'Redox\data'
npm start
```

`npm ci` 安装 TypeScript 和 Node 类型定义并编译。以后直接执行 `npm start` 或 `node server.js` 即可，两者都会先编译再启动。按 Ctrl+C 停止。请用终端打印的 HTTP 地址进入游戏，不要双击 index.html。

默认同时绑定 127.0.0.1 和 ::1，依次尝试 3000、3001、3002，若都被占用则尝试 20000–48999 范围的随机空闲端口。端口必须在两个回环地址上都可用。IPv6 不可用时只监听 IPv4。请核对地址栏端口，旧服务可能仍在 3000 运行。

## 启动自检

把下面的端口替换为终端实际打印的端口。健康接口应返回 `{"ok":true}`，脚本应返回 HTTP 200 和 JavaScript 类型。

```powershell
curl.exe http://localhost:3001/api/health
curl.exe http://127.0.0.1:3001/api/health
curl.exe -I http://localhost:3001/game.js
curl.exe -i http://localhost:3001/game.js | Select-Object -First 12
```

首页从站点根路径加载 `/game.js`。服务端将它和 `/engine.js`、`/chem-data.js`、`/transport.js`、`/account-ui.js` 映射到 `dist/` 的编译产物，启动时检查文件，收到脚本请求后打印路径、状态码和类型。若首页能打开但按钮无响应，请核对终端打印的端口。旧版服务可能仍能提供首页却对 `/game.js` 返回 404。请使用当前服务地址并刷新页面。

- 指定端口可执行 `$env:PORT="3100"; npm start`。指定端口冲突时会明确报错。清除覆盖可执行 `Remove-Item Env:PORT -ErrorAction SilentlyContinue`。
- 局域网联机可在主机上执行 `$env:HOST="0.0.0.0"; npm start`。其他设备使用主机局域网 IP 和实际端口。检查 Windows 防火墙中 Node 的专用网络入站权限。默认回环模式只供本机使用。不要把同一房间的 localhost 与 IP 地址混用于刷新重连，身份存储按来源隔离。
- 两位玩家请使用两个浏览器配置文件或独立浏览器。房主创建 2 人、0 AI 的房间，另一位用房间码加入。双方准备后由房主开始。详见[联机协议](MULTIPLAYER-PLAN.md)。

根目录的四个同名 JS 文件仅供直接托管项目根目录的旧服务使用，转入 `dist/` 下的模块。修改逻辑请编辑 `src/` 内的 TypeScript 文件，然后重新构建。新版 Node 服务直接返回编译产物。

## 账号与头像

开始界面可直接以游客身份游戏，或注册并登录。点击头像昵称可编辑昵称、签名和头像。签名最多 100 个 Unicode 码点，昵称 1–20 字，服务端去除控制和格式字符。用户名为 3–32 个字母、汉字、数字或 `_.-`，不区分大小写。密码 8–128 位。管理员在开始界面另有“用户管理”，可更改角色、禁用、恢复和重置公开资料，必须保留至少一名管理员。

首次启动可同时设置环境变量 `ADMIN_USERNAME` 和 `ADMIN_PASSWORD`。缺少的值由服务端随机生成，仅首次初始化时在终端显示，请当场保存。以后启动不会覆盖管理员或重发密码。默认使用项目内的 `data/users.json`、`data/sessions.json` 和 `data/avatars/<用户 UUID>.png`。整个 `data/` 已被 Git 忽略。新服务仅提供白名单静态文件。**请勿用其他静态服务器共享含账号数据的目录**。可在启动前用 `REDOX_DATA_DIR` 指定项目外的私有目录，后续启动沿用同一目录。只允许一个服务进程写入同一目录。备份时请妥善保管整个目录。

账号模块在 `src/accounts.ts`，头像校验在 `src/avatar.ts`，界面逻辑在 `src/account-ui.ts`。密码使用加盐 scrypt。登录令牌由 32 个随机字节生成，服务端只保存摘要，7 天后过期，登出立即失效。浏览器使用本地存储，请在共享设备上退出账号。默认服务使用本地 HTTP，跨设备传输账号凭据应使用 HTTPS。当前没有聊天、密码找回和跨进程同步。游客可独立入房，禁用针对账号身份。

### 账号 API

除注册、登录、公开资料和头像外，均需 `Authorization: Bearer <账号令牌>`。请求体默认为 JSON，错误响应包含 `error`。

| 接口 | 内容 |
| --- | --- |
| POST /api/auth/register | username、password、nickname，成功返回 201 和 user |
| POST /api/auth/login | username、password，返回 token 和 user |
| POST /api/auth/logout | 注销当前会话 |
| GET /api/auth/me | 返回当前 user |
| PATCH /api/auth/profile | nickname、signature 可选，至少一项 |
| POST /api/auth/avatar | 原始图片字节，返回 avatarUrl、user |
| GET /api/avatars/:userId | 公开的 PNG 头像 |
| GET /api/users/:id/profile | 公开 nickname、signature、avatarUrl |
| GET /api/admin/users | 仅管理员，返回 users |
| PATCH /api/admin/users/:id | 仅管理员，role 取 user、admin、banned，或传 resetProfile 为 true |

头像原图最大 512 KiB。页面使用 FileReader 与 Canvas 居中裁剪 PNG、JPEG、WebP，再提交 128×128 PNG。直接请求头像接口时也须提供 128×128 且不超过 512 KiB 的图片，Content-Type 与实际内容一致。Node 原生处理 8 位非隔行 RGB/RGBA PNG。直接提交 JPEG 或 WebP 时需要 Windows PowerShell 与对应系统解码器，其他环境请用页面上传或直接提交 PNG。头像与文字通过两个接口依次保存。

## 设置与结算

| 设置 | 初始显示 | 提交规则 |
| --- | --- | --- |
| 总人数 | 4 | 2–12 的整数 |
| AI 数 | 3 | 0 至总人数减 1 |
<<<<<<< HEAD
| 起手牌数 | 5 | 4–25 的整数，受公共牌库限制 |
=======
| 起手牌数 | 5 | 4–20 的整数 |
>>>>>>> 15e35cedad2b6f6302171b91e99c0de0f13eb582
| 酸碱、气氛 | 极酸、空气 | 可选极碱、稀有气体 |
| 建房和加入昵称 | 留空 | 游客可填临时昵称，已登录时自动取账号资料 |
| 回合数、行动时长 | 不限制 | 无对应上限参数 |

必填数字允许临时删空，提交时提示无效值。每次 AI 决策的保护次数和单次连锁保护次数不限制整局轮数。爆仓后显示回合记录，点击“继续对局”进入下一回合。联机中结算期间服务器照常推进，继续时显示最新状态。获胜后每位玩家可查看对局记录，点击右上角“返回开始界面”独立离开。

### 起手与公共牌库

单机和联机都按总人数（含 AI）计算每人上限 `min(25, floor(200 / 总人数))`。默认仍为 5 张。改变人数时面板会显示上限和预计余牌，超限时保留输入并提示修改。发牌前会再检查实际库存，不能足额发牌就取消开局。

| 人数 | 每人最多 | 按上限发牌后剩余 |
| --- | --- | --- |
| 2–8 | 25 | 4 人剩 100，8 人剩 0 |
| 9 | 22 | 2 |
| 10 | 20 | 0 |
| 11 | 18 | 2 |
| 12 | 16 | 8 |

手牌超过可见区域时可上下滚动，点击物种牌仍可按 0.01 mol 拆分。AI 会跳过重复牌，按快捷量、最大安全量和当前场上反应物的计量临界点评分。牌库为空时沿用弃牌回收及产物反哺规则，若无可回收牌则无法额外抽牌。

## 开发与验证

- `npm run dev` 监听 src 变动，重新编译并重启服务。重启会清空内存房间。
- `npm run check` 运行 tsc --noEmit。当前 strict 为 false。
- `npm run build` 编译 src 下的 TypeScript 到 dist。根目录 server.js 仅负责启动，静态路由将 /game.js 等浏览器脚本映射到 dist。
- `npm test` 构建并执行 `node self-test.mjs` 、`node online-test.mjs` 和 `node accounts-test.mjs`，包含化学、AI 候选剪枝、起手与库存边界、健康检查、静态资源、多人联机、账号权限、会话和头像测试。
- `npm run test:browser` 使用已安装的 Edge 启动两个独立的临时浏览器配置文件，检查注册与资料、游客联机、公开资料、输入、25 张手牌的换行与滚动拆分、SSE 联机、刷新、终局和控制台。可用 BROWSER_PATH 指定 Chromium 浏览器程序。
- 联机和浏览器测试默认启动独立服务。要验证本地已运行的实例，在另一个终端设置 `$env:REDOX_TEST_ORIGIN="http://localhost:3001"` 后运行 `node browser-test.mjs`。外部实例模式下浏览器跳过注册和账号写入，账号 API 自测始终使用临时目录。

[化学组合与极碱形态审计](CHEM-AUDIT.md)
