# 氧化还原牌联机 MVP

## 运行方式

使用同一台 Node 服务。默认监听本机 IPv4 和 IPv6 回环地址。局域网联机可在 PowerShell 运行 `$env:HOST="0.0.0.0"; npm start`，其他设备用主机的局域网 IP 和终端显示的端口访问。在同一台电脑上测试多人时请使用独立的浏览器配置文件，普通标签页共享同一个 localStorage 身份。

## 房间协议

POST 使用 application/json。建房与加入返回 `{"code":"A1B2C3","playerId":"…","playerToken":"…"}`。除建房、加入和公共摘要，其他接口都需要请求头 `Authorization: Bearer <playerToken>`。客户端用 localStorage 的 redox.room.v1 保存当前身份。

| 请求 | 请求体或返回内容 |
| --- | --- |
| POST /api/rooms | `{"nickname":"小林","playerCount":4,"aiCount":2,"initialHand":5,"ph":"base","atmosphere":"inert"}`，成功返回 201 |
| POST /api/rooms/:code/join | `{"nickname":"小周"}` |
| GET /api/rooms/:code | code、revision、config、hostId、phase、members，无牌局和令牌 |
| POST /api/rooms/:code/ready | `{"ready":true}` 或 false |
| POST /api/rooms/:code/start | `{}`，仅限房主，真人席位全部入座且全员准备 |
| GET /api/rooms/:code/events | SSE，连接时立即发送当前完整裁剪快照，之后每步更新，15 秒心跳 |
| POST /api/rooms/:code/action | 下表意图，成功返回更新后的 revision |
| POST /api/rooms/:code/leave | `{}`，主动退出 |

总人数 2–12，AI 数 0 至总人数减一，起手默认 5 张，可设 4 至 `min(25, floor(200 / 总人数))` 张。建房超限返回 400，开局前再次核对库存。ph 为 acid 或 base，atmosphere 为 air 或 inert。房主占第一个席位，随后是 AI，再按加入顺序安排其他真人。大厅普通成员退出会腾出席位。大厅中房主离开或对局进行中任一真人主动退出会解散房间。获胜后每个客户端单独退出，其他玩家可继续查看、刷新恢复终局，全部退出后才回收房间。普通断线保留席位，所有人都断线且距最后更新超过一小时后回收。刷新时重新建立 SSE，断线后约 1.5 秒重试。

## 账号与席位

登录后建房和加入均可附加 `accountToken`。服务器从账号记录生成 accountId、nickname、avatarUrl、signature 快照，忽略客户端自报的资料。未传令牌时使用游客身份，昵称仅本房间有效。无效或过期的令牌会被拒绝。同一账号在同一房间只允许一个席位。

刷新时先用 `redox.account.v1` 恢复账号，再用 `redox.room.v1` 内的 playerToken 恢复席位。账号令牌不授予席位操作权限，房间令牌不能调用账号接口。公开资料存放在房间 members，前端按 seat 显示，GameState 保持原结构。点击头像可读取最新资料。禁用账号会注销该账号所有会话并移除大厅席位，房主被禁用或对局中被禁用时沿用离房解散规则。服务重启时账号和会话保留，房间仍只在内存中。

## 动作

revision 使用最近收到的 SSE 快照版本。牌 ID 来自本人的 state.hands[state.seat]。

| 意图 | JSON 示例 |
| --- | --- |
| 环境选择 | `{"type":"env","revision":5,"ph":"acid","atmosphere":"inert"}` |
| 普通牌 | `{"type":"playCard","revision":6,"cardId":"…","mol":0.37}` |
| 功能牌 | `{"type":"utility","revision":7,"cardId":"…"}` |
| 铀目标 | `{"type":"uraniumChoice","revision":8,"cardId":"目标手牌 ID"}` |
| 结束回合 | `{"type":"endTurn","revision":9}` |

服务端通过令牌确定操作者，校验席位、阶段、选择状态、牌权、精度、额度和版本。过期或非当前回合返回 409，无效动作返回 400。通过校验后调用 engine.dispatchIntent，服务端每约一秒运行一次 nextAIIntent。浏览器联机模式只提交意图，等待 SSE 快照更新界面，丢弃旧版本和重复版本。

快照包含大厅摘要和 state。公共信息包括环境、三区、玩家、方向、当前席位、额度、轮次、胜者、牌库剩余数 deckCount、铀计时及对局可见日志。自己的手牌是数组，其余手牌仅有 `{"count":5}`。铀牌目标选择及具体升阶日志仅发给本人。完整牌库、弃牌、其他玩家的手牌与铀目标不下发。

## 范围

当前使用单进程内存房间。服务重启后对局失效。掉线真人不会自动切换成 AI，等待其重连。账号与会话通过独立 JSON 文件持久化。尚未提供跨进程同步、对局持久化或公网部署配置。
