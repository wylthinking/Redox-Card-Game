> 此文件记录迁移前的旧版。TypeScript + Vite 版本的启动与测试方式见 [README](README.md)。

# Windows 启动和联机验收记录

## 本地一键启动验收

在 Node.js 24.19.0 和 npm 12.2.0 下验证。使用独立临时数据目录，测试后关闭服务。另建不含 node_modules、dist 和 data 的项目副本，首次启动自动安装已有开发依赖并完成编译。未改动依赖清单。

| 入口 | 预先占用 | 实际使用 | 首页、健康接口、主模块 |
| --- | --- | --- | --- |
| npm start | 3000 | 3001 | 通过 |
| start.bat，从其他目录调用 | 3000、3001 | 3002 | 通过 |
| node server.js | 3000、3001 | 3002 | 通过 |

- 启动测试确认首次输出一次管理员凭据，后续复用同一个 32 字节随机密钥。账号测试还覆盖旧会话迁移、过期、注销、禁用和头像处理。
- 23 个入口、编译产物和测试脚本通过 node --check。npm run check、单机、联机、账号和双客户端浏览器测试均通过。
- 两个独立 Edge 配置文件完成建房、入座、准备、出牌、刷新、终局复盘和分别离开。测试期间未收集到控制台错误。另验证 2–12 人场景、动态手牌上限、七张功能牌、电子奖励、学习面板、拖动和 CSV 导出。
- 本轮未复现旧版 404。服务启动时会检查模块文件和相对导入，页面加载模块失败时会提示核对服务地址。

## 历史记录（以下端口及界面行为仅供排查旧版问题）

项目目录为 D:\Projects\Redox Card Game Main，Node.js v24.19.0。启动时已有另一个 node server.js 进程监听 ::1 的 3000 端口，未将其停止。

## 迁移前的原始输出

```text
> npm run check
npm notice run check
npm notice run node --check chem-data.js && node --check engine.js && node --check transport.js && node --check game.js && node --check rooms.js && node --check server.js

> npm start
npm notice run start
npm notice run node server.js
REDOX Lab: http://localhost:3001

> node server.js
REDOX Lab: http://localhost:3002
```

这两个进程本身均可启动。三个端口占满后再次运行得到以下完整错误。

```text
> node server.js
REDOX Lab 启动失败（EADDRINUSE）。请检查端口或设置 PORT。
```

原始监听地址只有 ::1，curl 分别访问三个回环地址的结果如下。

```text
localhost:3001 200 ::1
curl: (7) Failed to connect to 127.0.0.1 port 3001 after 2046 ms: Could not connect to server
127.0.0.1:3001 000
[::1]:3001 200 ::1
```

## 终局回归期间的服务端崩溃

在实现终局独立退出后，第一次双端退出的 UI 断言通过，但后续健康检查失败。最后一位成员的 SSE 已经结束，关闭房间时又向它写入事件。完整进程错误如下。

```text
node:events:487
      throw er; // Unhandled 'error' event
      ^

Error [ERR_STREAM_WRITE_AFTER_END]: write after end
    at write_ (node:_http_outgoing:952:11)
    at ServerResponse.write (node:_http_outgoing:901:15)
    at sendEvent (file:///D:/Projects/Redox%20Card%20Game%20Main/dist/rooms.js:41:9)
    at publish (file:///D:/Projects/Redox%20Card%20Game%20Main/dist/rooms.js:48:13)
    at closeRoom (file:///D:/Projects/Redox%20Card%20Game%20Main/dist/rooms.js:106:42)
    at roomsApi (file:///D:/Projects/Redox%20Card%20Game%20Main/dist/rooms.js:179:21)
    at process.processTicksAndRejections (node:internal/process/task_queues:104:5)
Emitted 'error' event on ServerResponse instance at:
    at emitErrorNt (node:_http_outgoing:924:9)
    at process.processTicksAndRejections (node:internal/process/task_queues:91:21) {
  code: 'ERR_STREAM_WRITE_AFTER_END'
}

Node.js v24.19.0
```

现在 detach 先删除连接再结束响应，推送与心跳均检查响应状态。测试会在最后一人退出后再请求健康接口并创建新房。测试过程中还修复了刷新后测试用例未重新指定两真人配置导致的 409，以及 Edge 测试进程随机端口偶发被 fetch 拒绝的问题。

## 修复后实测

```text
> npm run check
npm notice run check
npm notice run tsc --noEmit

> npm run build
npm notice run build
npm notice run tsc

> npm start
npm notice run start
npm notice run node server.js
REDOX Lab: http://localhost:3001
Health: http://localhost:3001/api/health

> node server.js
REDOX Lab: http://localhost:3002
Health: http://localhost:3002/api/health

> node server.js
REDOX Lab: http://localhost:36032
{"ok":true}
```

第三个实例由验证脚本读取第一行 URL 后请求健康接口，36032 是本次随机分配值。两个临时实例在验证后停止。

```text
{"ok":true} localhost 200 ::1
{"ok":true} 127.0.0.1 200 127.0.0.1
{"ok":true} [::1] 200 ::1
index.html 200 text/html; charset=utf-8
game.js 200 text/javascript; charset=utf-8
chem-data.js 200 text/javascript; charset=utf-8
engine.js 200 text/javascript; charset=utf-8
transport.js 200 text/javascript; charset=utf-8
style.css 200 text/css; charset=utf-8
```

使用 npm start 在 3001 端口启动的实例进行双客户端验收。游戏消息使用 HTTP POST 和 SSE。两个独立的 Edge 浏览器配置文件通过页面创建和加入房间、准备、开局、出牌、刷新恢复、获胜并查看记录。房主返回后另一端刷新仍能看到终局。单机爆仓测试预置了 8 mol 重铬酸根，随后由原引擎完成极碱转换和爆仓。浏览器测试同时检查两个客户端的控制台错误。

```text
Online final passed: both clients retained result and exited independently; health and new room passed
Browser passed: burst settlement and continuation,  2 clients, delayed result, last turn, draft, blur, limits, 0.37, slider, mobile, room, reload, local, AI
联机通过 { playerCount: 2, aiCount: 0, split: true, revision: 8 }
联机通过 { playerCount: 12, aiCount: 0, split: true, revision: 28 }
联机通过 { playerCount: 12, aiCount: 11, split: true, revision: 8 }
联机铀选择、额度和隐私通过
{"ok":true}
```

