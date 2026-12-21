# 氧化还原牌 REDOX

## Windows 本地启动

在项目目录打开 PowerShell，使用 Node.js 24 和随附的 npm。首次运行或锁文件变化后安装开发依赖。运行时没有第三方依赖。

```powershell
Set-Location 'D:\Projects\Redox Card Game Main'
node -v
npm ci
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
```

- 指定端口可执行 `$env:PORT="3100"; npm start`。指定端口冲突时会明确报错。清除覆盖可执行 `Remove-Item Env:PORT -ErrorAction SilentlyContinue`。
- 局域网联机可在主机上执行 `$env:HOST="0.0.0.0"; npm start`。其他设备使用主机局域网 IP 和实际端口。检查 Windows 防火墙中 Node 的专用网络入站权限。默认回环模式只供本机使用。不要把同一房间的 localhost 与 IP 地址混用于刷新重连，身份存储按来源隔离。
- 两位玩家请使用两个浏览器配置文件或独立浏览器。房主创建 2 人、0 AI 的房间，另一位用房间码加入。双方准备后由房主开始。详见[联机协议](MULTIPLAYER-PLAN.md)。

## 设置与结算

| 设置 | 初始显示 | 提交规则 |
| --- | --- | --- |
| 总人数 | 4 | 2–12 的整数 |
| AI 数 | 3 | 0 至总人数减 1 |
| 起手牌数 | 5 | 4–10 的整数 |
| 酸碱、气氛 | 极酸、空气 | 可选极碱、稀有气体 |
| 建房和加入昵称 | 留空 | 留空分别显示房主、玩家 |
| 回合数、行动时长 | 不限制 | 无对应上限参数 |

必填数字允许临时删空，提交时提示无效值。每次 AI 决策的保护次数和单次连锁保护次数不限制整局轮数。爆仓后显示回合记录，点击“继续对局”进入下一回合。联机中结算期间服务器照常推进，继续时显示最新状态。获胜后每位玩家可查看对局记录，点击右上角“返回开始界面”独立离开。

## 开发与验证

- `npm run dev` 监听 src 变动，重新编译并重启服务。重启会清空内存房间。
- `npm run check` 运行 tsc --noEmit。当前 strict 为 false。
- `npm run build` 编译 src 下的 TypeScript 到 dist。根目录 server.js 仅负责启动，静态路由将 /game.js 等浏览器脚本映射到 dist。
- `npm test` 构建并执行 `node self-test.mjs` 和 `node online-test.mjs`，包含化学、AI、健康检查、静态资源、2 人及 12 人联机测试。
- `npm run test:browser` 使用已安装的 Edge 启动两个独立的临时浏览器配置文件，检查输入、SSE 联机、刷新、终局和控制台。可用 BROWSER_PATH 指定 Chromium 浏览器程序。
- 联机和浏览器测试默认启动独立服务。要验证本地已运行的实例，在另一个终端设置 `$env:REDOX_TEST_ORIGIN="http://localhost:3001"` 后运行 `node browser-test.mjs`。测试只操作自行新建的房间。

[化学组合与极碱形态审计](CHEM-AUDIT.md)
