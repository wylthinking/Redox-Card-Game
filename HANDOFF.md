# 《氧化还原牌》交接卡｜给负责写提示词的新 AI

涉及玩法时，配合 [RULES.md](RULES.md) 查阅。第 6–7 节讲功能牌与王炸，第 8 节给出可复算的验收样例，第 10 节列出待定边界。调整牌库或电势后应同步核对附录 A、B。

**使用方式**　把本文件和用户这一轮的需求一起交给新对话。你负责把创意、截图或报错转成一份能直接交给本地 Codex 的中文任务书。用户若只要提示词，就给可复制的完整正文。用户若只要审计，就明确只读。没有实际读文件或跑测试时，别声称已验证。下文是交接时的基线，后续以用户最新决定和工作区实况为准。

**项目**　`D:\Projects\Redox Card Game Main`。一款以氧化还原为核心的中文派对牌桌游戏，支持 2–12 人本地轮流操作、AI、联机房间和游客。玩家投放物种、触发连锁、赚取额度，争取先清空手牌。配平、学习面板和终局 CSV 也用于复盘。保持全局明暗两套半透明实验室风格、清晰上下标、触摸与窄屏可用。化学是游戏模型，有近似与未覆盖情形。

## 给 Codex 写任务时

1. 开头用一句 `/goal` 锁定本轮目标和路径。区分“用户要的结果”“现有行为”“建议方案”。只改本轮相关模块。若用户没指定实现，优先复用下表里的入口。默认不提交、不推送。
2. 每个问题写出触发条件、当前表现、预期状态、禁止副作用。给可重现数值、页面入口或两席位场景，要求补断言。不要把猜测当根因，也不要把文末待办全塞进下一轮。
3. 规则变更同时考虑单机、服务端、AI、学习、日志与 CSV。纯 UI 任务只验证相关规则不回归。协议变更写清请求、快照、旧版本拒绝和隐私。多端差异要说明。
4. 结尾列相应验收命令、人工观测点和交付格式。要求真实跑过，报告文件/函数、结果与未验证处。涉及规则取舍时先指出冲突，别替用户发明新惩罚或胜利条件。

**可直接改写的示例**（假设收到选牌错误的反馈，仅作示范）

```text
/goal 在 D:\Projects\Redox Card Game Main 只修【堆叠手牌跨张投放】。先复现，再直接改工作区并自测。保持现有 TS、Vite、Node 和规则。

【复现与预期】
1. 构造两张同形态 Fe2+，分别 0.60 和 0.40 mol，空场极酸、稀有气体，额度 1.00。手牌显示一摞 1.00 mol，实际为两张。
2. 输入 0.77 mol，先用完 0.40 的牌，再扣 0.37，剩 0.23 mol，溶液 0.77，额度 0.23，实际张数 1。
3. 核对 shared/stacks.ts、openCardModal、playCard 和联机 cardId。同一次出牌只结算一次，禁止按第一张的余量限制整摞。

【验收】
补可重复断言。运行 npm run check、npm run self-test、npm run test:browser、npm run test:online。验证桌面及 360px 窄屏、重连后仍按 ID 结算、对手只收到张数。输出改动函数、实测结果和仍有限制。不要提交或推送。
```

## 先定位，按需读文件

原生 DOM + TypeScript 5.9 + Vite 8，Node.js 24 LTS + tsx 4，ESM。仅有开发依赖，另含 `@types/node`。默认沿用现有工具，不引入框架、第二套引擎或常驻基础设施。离子风暴是独立参考项目，按需参考交互，不跨仓 import 或复制后端。根目录 `game.js`、`engine.js`、`chem-data.js`、`transport.js` 是兼容入口。不要修改 `dist/` 产物。

| 需求 | 最小阅读范围与关键函数 |
|---|---|
| 页面、设置、出牌、AI 节奏、终局 | `index.html`、`style.css` → `src/client/main.ts` → `src/client/ui/table.ts` 的 `initializeTable`、`submit`、`runAI`、`renderOnlineGame`、`scheduleWinner` |
| 手牌、滚轮、浮窗 | `src/client/hand-view.ts` 的 `pretty/handGroups`，`number-wheel.ts`，`panels.ts` 的可行操作/信息和记录，`ui/card-study.ts` 的单张出牌/学习，`records.ts` 下载 CSV |
| 开始页、全局偏好 | `src/client/{preferences,start-scene,scene-physics}.ts`。明暗、静音占位与完整 / 精简 / 关闭存于 `redox.appearance.v1`。系统偏好只设置首次默认值，手动优先。首页、单机和联机牌桌左上角共享本机偏好。精简档手牌和三区从左上角逐行排列，保留合并后的大小变化 |
| 飞牌、冲击波、溶液漂浮 | `src/client/ui/{motion,card-fx,reaction-fx}.ts`、`src/client/solution-motion.ts`。只读局面，后台、动画档位、密集静态布局均不影响结算 |
| 物种与配平 | `src/shared/chem-data.ts` 定义物种、通项、特殊转换。看 `formula.ts` 的 `balanceHalf/validateCombined` 和 `half-reactions.ts` 的 `HALF_TRANSITIONS/directedHalf/combineHalfReactions` |
| 规则与统计 | `src/shared/engine.ts` 管发牌、三区、连锁、功能牌、回合、AI 与 `availableActions`。`bomb.ts` 管成对校验、抵挡资格和原子升降，`records.ts` 管半反应文本及 `recordsCSV` |
| 联机与协议 | `src/shared/types.ts` 定义 `GameState/PublicState/EngineIntent/ActionPayload/RoomView` 等，`protocol.ts` 做运行时校验。`src/client/transport.ts` 管本地分发、POST、SSE 与重连。`src/server/{server,rooms,sse,types}.ts` 管 HTTP、房间、推送和私有类型 |
| 身份与头像 | `src/client/accounts-ui.ts`、`src/server/{accounts,avatar}.ts`。接口见 README，房间时序见 MULTIPLAYER-PLAN.md，化学例子见 CHEM-AUDIT.md |

**动作链**　单机从 `submit → LocalTransport.dispatch → dispatchIntent`，克隆后结算并替换状态。联机发 `ClientIntent + revision`，由 `rooms.ts` 的 `action → apply → dispatchIntent → publish → snapshot` 校验和广播。客户端按 SSE 快照渲染，禁止本地再结算。线上用 `cardId`，服务端按本人手牌映射内部索引。动作包括 `env/playCard/utility/uraniumChoice/endTurn/bomb/block/accept-draw`。注意 `pendingDefense.player` 可与 `currentPlayer` 不同，待选期间只接受对应决定。

## 核心规则不可破坏清单

- **动画边界**　不得用掉帧实现精简。完整档每次 rAF 都绘制，长帧限制物理时间增量。精简停掉首页碰撞和牌桌漂浮，仅保留弹窗淡入淡出、发牌和加牌、逐步反应。关闭档静态。弹窗由 `ui/dialogs.ts` 和 CSS 管理交互与淡出，保留原生 dialog 焦点行为。反应动画不改变引擎结算，不等待播放结束才推进回合。只读当前席位可见的记录，不推测私有步骤。时间集中在 `ui/reaction-fx.ts` 的 `REACTION_TIMING`，每步约 1.02 秒（靠近 380 ms、发光停顿 240 ms、弹开归位 400 ms），前 6 步逐步展示，其余合为一次 700 ms 金色闪光。以出牌前测得的目标位置或场上反应物中点为锚点，下一步沿用中间产物的实际落点。局部金光后产物反向弹开，离子与气体交给 `solution-motion.ts` 漂浮，固体加速落入沉淀区。区域过密时退回静态布局。新快照取消旧动画并释放落点，不阻塞 SSE。
- **动画反应必须复用共享半反应配对与守恒校验，不得自建第二套反应表**。开始页按碰撞双方索引 `REDOX_REACTIONS`（生成时调用 `validateCombined`），用 `stableForm` 处理形态，不跑牌局连锁。固定空气，每 0.5 秒从白名单随机抽一张牌（允许重复），随机选择左侧或右侧及投放高度。每 5 秒共投 10 张，保留之前的物质与产物。屏幕内卡牌碰撞矩形的并集占比达到 80% 时暂停投放，降至 80% 以下后按原节奏继续，不补发。开始页与牌桌在 `src/client/ui/wave.ts` 共用王炸对撞和波前判定。极酸向上、极碱向下，绿波不清场，局内仅覆盖反应区。开始页 `ScenePhysics.setPhase` 保留粒子并更新形态与配对环境。同种同相相撞才合并，不同物种按碰撞双方可用 mol 动态配平，保留余量，牌面与碰撞矩形随 mol 同步变化。背景王炸清场后停 4 秒，不写牌局、CSV 或 SSE。

- **开局**　设置初始空白，输入中不强制截断。留空提交按 4 人、其余 AI、5 张、极酸、空气。AI 数 0 到总人数减一。起手 4 至 `min(25,floor(200/人数))`，8 人各 25 张余 0，12 人各 16 张余 8。前后端校验，不得少发。局内取消设置回原局，确认新局才重置。
- **库存与显示**　200 张通项牌含元素 60、化合物 100、功能 40。牌顶 `pop`，抽时按模板白名单随机坍缩，空库先洗回弃牌。可反哺产物按每步生成量 `ceil` 入底，封顶 200。显示实际 `deck.length/deckCount`。手牌按式、物态、电荷合并为一摞，出牌和升降按总量，保留各张 ID、mol 和真实张数，功能牌单列，不露模板名。场上同区同式同态才合并 mol。
- **回合**　每回合基础 1.00 mol，免费确认一次 pH 0/14 与空气/稀有气体，可维持。真人弹窗，AI 选环境。可按 0.01 mol 拆分，不超过整摞余量或额度，`round2(x)=Math.round(x*100)/100`。普通投放结算完奖励、塞牌和胜负后，若未获胜且额度为零，引擎自动换人一次。确认环境后可主动空过。方向 ±1 环形推进。单机与服务端各自按 `nextAIIntent` 约 1 秒一步，保留 20 步保护、关键计量候选剪枝，别在界面一次跑完整个 `aiTakeTurn`。
- **配平**　基线为 84 个物种记录、16 组白名单共 48 种可抽物种。酸/碱分别 35/33 条半反应，自动组合 545/479 条总反应。数量仅用于比较。半反应正系数消耗、负系数生成。按电子最小公倍数反向叠加，消去电子，校验元素含 H/O 及电荷，去重并排除同元素组合。电势源是半反应对的 E°，不要用物种单值代替。跨三区按当前环境选最大正 `round2(E°氧化剂−E°还原剂)`，默认同分按 ID。
- **连锁**　`groups=min(氧化剂mol/a,还原剂mol/b)`，勿先舍入组数。按比例消耗、分流，重新搜索，最多 100 步。主动奖励 `min(5,round2(Σ n×groups))`，n 为总式每组电子数。每步两种实际用量加环境 H⁺/OH⁻ 净耗或净产的量计入 `totalConsumed`，水只记配平和明细。普通塞牌取主动累计总消耗向下取整。与蒸馏、过滤、洗气共用 `penaltyShares`。双人塞牌全部给对手，不绕回，不限 5 张。三人及以上沿方向每席至多一次、最多 5 张，可绕到出牌者。按实际抽到的张数记录，抵挡只适用于既有功能牌。
- **环境转换**　`chem-data.ts` 中 `SPECIAL_REACTIONS` 仅做七项单向形式水解，`REVERSIBLE_FORMS` 独立定义 14 对形态并生成酸侧映射。先水解、合并，再执行可逆转换。切酸时释放 Ag⁺、Cu⁺ 的私有余量，CrO₄²⁻ 余 0.01 mol 以溶液牌保留并计容量，不能重复记账。形态日志按现有 passive 行进入 CSV，不计电子、奖励和塞牌。学习面板和开始场景共用该映射。确认环境不搜索普通主动连锁，发生爆仓时保留原换人流程。
- **空气缓慢氧化**　换人后、选环境前仅在空气中执行。先跑排除 O₂ 氧化剂的场上被动连锁，再由 resolveAirOxidation 对共享总式筛出的稳定物种（ΔE° > 0.20 V）合计氧化最多 0.10 mol。优先消耗场上 O₂，缺额取自空气。独立 air-oxidation 被动行，无奖励、不塞牌，按常规分流、反哺、查爆仓。稀有气体跳过。
- **环境自发**　确认环境形态转换并检查容量后、普通投放的主动连锁结束后调用 `resolveSpontaneous`。只用 H⁺ / H₂O 与单质金属，复用共享半反应组合与守恒校验，两位 ΔE° > 0.20 V。空气 O₂ 不参与，换人不新增自发。独立 `spontaneous` 行不奖励、不塞牌。自发爆仓取消整次投放的奖励和塞牌，不判胜。AI 用独立场面预演。
- **容量与胜负**　`normalizeSpeciesForEnvironment` 先转换再统计。极碱下 Fe、Mg、Cu²⁺、Mn²⁺、Cr³⁺ 等转氢氧化物，Ag⁺、Cu⁺ 两份成一份氧化物，奇数百分位用 `oxideCarry`。Al、Zn 转可溶羟基络离子。`solutionMol` 只计带电水溶物，排除 H⁺、OH⁻、水、气体和沉淀。投放或连锁产物使容量 **>15.00** 时只清溶液、无奖励、强制换人，不判胜。看 `burstCount` 和日志，换人会清掉瞬时标志。正常结算手牌清空才胜，延迟横幅保留牌桌，单机终局才可看全部手牌。
- **功能牌**　整张扣 1.00，不拆、不奖励。完成选择与摸牌后有额度继续，零额度自动换人。逆转自摸 1 张不可抵挡，反向后仍本人行动，零额度手动结束。主动王炸单独结算并结束回合。蒸馏、过滤、洗气和通氟/加钠的原清区与转换条件不变。
- **铀**　铀在沉淀区独立计时 5 回合（含打出回合），每回合只升变一摞。入场即触发，换人时扣 1，仍在场则在空气处理后、环境选择前升变。过滤可移除。保留 ID 和 mol，计时仅控制选择权。按 `ELEMENT_ORDER` 与 `URANIUM_SPECIES` 指定形态，末段 Fe → Cu → Zn → Ag。换一个主元素原子后校验其余原子和电荷。选择与结果均按席位保密。
- **王炸**　主动扣 2.00。抵挡他人蒸馏、过滤、洗气、单独通氟/加钠无需额度，保留已发、终止原队列全部剩余加牌，不单独换人。两者共用 `clearBomb` 清三区和氧化物余量，保留背景水与离子，全员各摸 1 张不可抵挡。若有铀则清空所有计时，摸完后每人分两个弹窗先选升阶牌摞，再选不同的降阶牌摞，沿用 uraniumChoice，服务端逐席校验，H 不降、Ag 不升，无法完成的方向跳过并私记。普通塞牌和逆转自摸不可抵挡。
- **记录**　结构化 `RecordEvent` 含出牌者、投放量、两半反应、总式、ΔE、组数和明细。CSV 按时间顺序，保留 BOM、转义与公式防护。累计看 `chain`，连锁爆仓看 `burst`，避免和逐步记录重复计数。

**两条数值验收**　空余容量充足、极酸、稀有气体。① 5 mol Fe2+ 遇 0.01 mol MnO4-，消耗 H+ 0.08，生成水 0.04，总消耗 0.14，转移与奖励各 0.05，基础额度出牌后为 1.04。② 各 1 mol 的 `Cl2 + SO2 + 2H2O → 2Cl- + SO4^2- + 4H+`，ΔE 1.19 V，溶液 3 mol，奖励 2，塞牌 6，四人局分 5+1。

## 联机与本地数据边界

- 单进程内存房间，六位房间码。房主、AI、其余真人依次入席，真人满员且全准备后房主开局。SSE 每 15 秒心跳，断线约 1.5 秒重试，首帧恢复不重播。无连接且距更新超过一小时会回收，重启丢房间。比赛中主动退出解散，终局独立退出。没有断线托管或跨进程同步。
- 服务端检查令牌、版本、席位、阶段、归属、额度和精度。只发本人完整手牌，别人仅 `{count}`。不发牌序、弃牌、他人的铀细节与私有日志。CSV、动画、重连、终局同样遵守。账号令牌和房间席位令牌分开，浏览器存储键为 `redox.account.v1`、`redox.room.v1`，同源标签页共享身份。
- `data/` 或 `REDOX_DATA_DIR` 为私有目录，每目录只允许一个服务写入。首次生成 `secret.json` 中 32 字节密钥、`users.json`、`sessions.json` 和 `avatars/`。空用户库初始化管理员，随机密码只在终端显示一次。密码加盐 scrypt，7 天会话存受 HMAC 保护的摘要。无需写 `.env`。禁止把密钥、令牌、用户文件、头像、原始启动日志放进提示词、截图、提交或公开目录。测试用临时目录，不清空真实数据。

- 账号与运维分工见 [DEPLOYMENT.md](DEPLOYMENT.md)。`src/server/accounts.ts` 管鉴权、改密与会话，`store.ts` 管原子替换、准入配置、schema v1 和滚动日志，`http.ts` 管请求体与按 IP 限流，`csp.ts` 只接收脱敏报告。禁止在日志中直接保存密码、令牌、URL 或报告全文。禁用撤销所有账号会话，恢复不复活旧会话。改密保留当前会话，管理员仅可重置普通用户。logout-all 不影响席位令牌。
- `settings.json` 三个布尔值 registrationEnabled、guestRoomCreation、guestRoomJoin 默认全开。新版本一并备份 meta.json、settings.json、audit.jsonl、csp-reports.jsonl、上次轮转文件及旧密钥备份。不要把 REDOX_ALLOW_EMPTY_USER_STORE 或 REDOX_ROTATE_SECRET 作为常驻配置。CSP 只报告，不能直接改成强制模式。
- 登录/注册/头像/建房/入房/CSP 每 IP 每分钟默认 10/5/10/10/30/30 次。只对显式可信反代启用 REDOX_TRUST_PROXY。最多 300 房，每房 24 个 SSE，全局 500。客户端 45 秒无帧后重连。服务重启丢失房间和内存计数，生产只运行一个实例。

## 启动与验收

发布时保留 dev 依赖完成 `npm run build`，随后用 `npm run serve` 运行 dist/server/server.js。检查同一版本的 dist/client、dist/shared、dist/server。跳过构建的兼容入口是 REDOX_SKIP_BUILD=1 的 npm start。性能命令 `npm run bench:snapshot` 只测合成开局，不能代表长局并发。

在 PowerShell 执行 `Set-Location -LiteralPath 'D:\Projects\Redox Card Game Main'`。双击 `start.bat` 自动补依赖，`start-dev.mjs` 拉起 `npm run server` 和 `npm run dev`。后端优先 3000–3002，Vite 优先 5173–5199，整段不可用时 Vite 从 15173 等备用端口中选择。两端实际地址以终端为准。检查两端 `/api/health` 返回 `{"ok":true}`，浏览器打开前端。Ctrl+C 后如有提示按 Y。手动双终端先启动后端，多个实例时给 Vite 指定实际 `REDOX_API_PORT`。

| 变更范围 | 建议验收 |
|---|---|
| 通用 | `npm run check`、`npm run self-test`，Windows 双击 `check.bat` 等效。看最终退出码，摘要打印后还有断言 |
| 共享规则、联机、账号 | `npm test` 包含构建、检查、规则、`test:online` 和 `test:accounts`。测 2/12 席位、重连、待选择、隐私和非法请求 |
| 界面、动画、操作 | 另跑 `npm run test:browser`，用本机 Edge 或 `BROWSER_PATH` 指向 Chromium。看控制台、桌面与 360px 窄屏。模拟触屏不代表真机验收 |
| 启动脚本、端口、代理 | 另跑 `npm run test:startup`。自动测试禁开浏览器，若改自动打开逻辑再单测默认浏览器。测试默认隔离，勿把 `REDOX_TEST_ORIGIN` 指向真实对局 |

## 当前状态、风险与候选待办

**历史版本锚点**　早期交接时本地 `main` 与本地记录的 `origin/main` 同为 `d31a3cd`（提交说明 beta-0.1.1）。旧版分支 `backup/pre-vite-b6697a8` 位于 `b6697a8`。本机另有 `D:\Projects\Redox-Migration-b6697a8-1798774570728`，含 `00-playable` 至 `05-final` 六个目录，非最新工作区。需要比较旧版可用 `git worktree add --detach ../redox-before-vite backup/pre-vite-b6697a8`，不要重置当前目录。

**最近变更风险**　一键启动已包含在 beta-0.1.1，Windows 整段端口保留的回退修复在此之后。前端选端口逻辑在 `vite.config.ts`，后端在 `src/server/server.ts`。先看 `git status -sb` 和未跟踪文件，不能只看 HEAD。启动器解析 Node 和 Vite 就绪日志，升级工具或改日志时验证端口选择与代理。`npm run server` 复用已有 `dist/client`，`npm start` 重新构建再用 Node 单端口托管。`npm run server` 和 `start.bat` 通过 `watch-server.mjs` 监听 `src/server`、`src/shared` 下的 TypeScript 改动（排除自测），自动重启并固定首次选定的端口。重启会清空内存房间。`npm start` 与 `npm run serve` 不监听。`test:startup` 在隔离副本中验证修改共享规则和服务端后同一 Vite 代理能读到新逻辑。

以下只在用户选择相应方向时立项。优先级是建议，未授权改规则。

| 建议 | 已核对的现状 | 下次任务需明确 |
|---|---|---|
| P1 爆仓后的空手席位 | 15 mol Na+、1 mol SO2，最后一张 Cl2 触发连锁爆仓。实测换人且无胜者，绕回该玩家仍为 0 张 | 明确后续如何恢复行动。禁止把爆仓直接判胜或擅加罚抽 |
| P1 满库反哺 | `addProduct` 先 `unshift` 后 `shift`，满库时移除刚插入的牌。旧需求希望挤掉旧底牌 | 明确同一步多产物的保留顺序。用 199/200 张和唯一 ID 验证牌顶、牌底和总数 |
| P1 空气与形态 | 切换气氛不会立即触发空气氧化，选环境后仍可能自发析氢。形态转换可触发爆仓 | 不要让普通被动连锁再消耗 O₂，勿在确认环境、重连时重复氧化 |
| P2 AI 与化学覆盖 | `chooseAIEnvironment` 只评估维持或单项切换，切换前在独立三区及余量副本上预演转换、排除立即爆仓的方案，并按转换后容量和特定物种评分。`estimateAction` 未完整模拟连锁。物种电势含回退值，部分电势估算，同元素组合被排除，NaH、NaN3、P2O3、N2O、N2O5、NO2、MnO4^2- 保留在数据库但不可抽取 | AI 优化保留大手牌剪枝。化学扩展先核对 `MANUAL_ONLY_SPECIES` 与 `SPECIAL_REACTIONS`，区分不可抽物种、形式转换和氧化还原反应 |
| P2 工程限制 | `strictNullChecks`、`strictPropertyInitialization` 关闭。动作克隆全状态，SSE 快照携带该席位完整可见日志 | 先量测长局性能，再决定是否改数据结构。收紧类型时分模块验证 |
