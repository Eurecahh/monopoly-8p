# 工程架构

[返回项目首页](../README.md)

## 工作区

```text
.
├── apps/
│   ├── client/        React、Vite、Canvas 2D
│   └── server/        Node.js HTTP 和 WebSocket 服务
└── packages/
    ├── engine/        游戏规则、状态转换、机器人策略
    └── shared/        游戏数据、类型和通信协议
```

| 工作区 | 职责 |
| --- | --- |
| `@monopoly/shared` | 定义房间默认值、游戏状态和 WebSocket 消息，以及棋盘、角色、道具和事件数据。 |
| `@monopoly/engine` | 校验操作并推进状态，处理开局、移动、地产、卡牌、竞拍、交易、破产和胜负。提供房间管理、AI 决策与回合调度。 |
| `@monopoly/server` | 管理进程内房间和玩家会话，将操作交给规则引擎，广播快照，调度 AI 与超时操作。HTTP `GET /health` 返回服务状态和房间数。 |
| `@monopoly/client` | 提供大厅、对局界面和 Canvas 棋盘。向服务端提交操作，按快照更新界面并播放本地动画。 |

```mermaid
flowchart LR
    Client["客户端 · React / Canvas 2D"]
    Server["服务端 · 房间 / 会话 / 调度"]
    Engine["规则引擎 · 状态机 / PRNG / AI"]
    Shared["共享包 · 数据 / 类型 / 协议"]

    Client <-->|WebSocket JSON| Server
    Server --> Engine
    Client -->|离线或手机房主| Engine
    Client <-->|加密消息| Relay[MQTT 公共中继]
    Client --> Shared
    Server --> Shared
    Engine --> Shared
```

## 权威状态与随机数

离线模式由客户端的 `OfflineGame` 在本机维护状态。电脑服务端和互联网房主复用引擎的 `RoomManager`，根据各自的连接确定操作人。各模式通过 `settings.mapId` 使用共享包中的同一份地图定义。规则引擎的 `applyAction` 校验操作权限、回合阶段和参数。有效操作更新房间状态并广播 `state_sync`，无效操作向发起者返回 `error`。开局进入 `waiting_roll`，后续按结果进入购买、竞拍、交易或回合结束等阶段，最终结算胜负。动画速度和视角由各客户端独立控制。

创建房间时服务端给出随机种子。引擎记录 `rngState`，每次掷骰或抽取事件都推进该状态。相同初始种子、游戏数据和合法操作序列产生相同的随机结果，便于复现问题。

## 手机房主

InternetGame 用 Relay 将房主和客人接入同一组 MQTT 主题。客户端根据随机邀请码分别派生主题名和 AES-GCM 密钥，发布前加密，使用 WSS 连接公共中继。邀请码是共享密钥，持有者均属于本局信任范围。联机需要支持 Web Crypto 的安全上下文。

房主处理指令并广播快照，战报仅传最近 100 条。发送序号去除重复投递，快照版本用于补发缺失状态。客人无响应约 22 秒后，准备厅释放座位，对局中改由 AI 接管。房主在内存中保管重连凭证，客人在原界面恢复连接时自动申请重连。不存在房主迁移或云存档。

## 八人同步与重连

```mermaid
sequenceDiagram
    participant A as 1 号玩家（房主）
    participant B as 2–8 号玩家
    participant S as WebSocket 服务端
    participant E as 规则引擎

    A->>S: create_room
    S-->>A: room_joined（房间码和会话凭证）
    loop 其他真人逐一加入、准备
        B->>S: join_room（同一房间码）
        S-->>B: room_joined（各自的会话凭证）
        S-->>A: state_sync（房间快照）
        S-->>B: state_sync（房间快照）
        B->>S: set_ready
    end
    A->>S: start_game
    S->>E: 按房主身份校验并开局
    E-->>S: 新的对局状态
    S-->>A: state_sync（开局快照）
    S-->>B: state_sync（开局快照）
    loop 每次掷骰、竞拍、交易等操作
        A->>S: 提交操作
        S->>E: applyAction（当前状态和操作者）
        alt 操作有效
            E-->>S: 新状态
            S-->>A: state_sync
            S-->>B: state_sync
        else 操作无效
            E-->>S: 错误
            S-->>A: error
        end
    end
    Note over B,S: 其中一名玩家在对局中断线
    S->>S: 标记该座位离线并开启托管
    S-->>A: state_sync
    B->>S: 新建 WebSocket 后发送 reconnect（roomId 和 sessionToken）
    S->>S: 恢复原座位并退出托管
    S-->>B: room_joined
    S-->>B: state_sync（当前完整快照）
    S-->>A: state_sync
```

连接电脑服务器时，浏览器用会话存储保存房间码与会话凭证，平时以 `ping`/`pong` 检查连接，掉线后逐步延长重试间隔。收到最新完整快照后，恢复棋盘和操作面板。

开局前掉线会释放座位，玩家可用房间码重新加入仍存在的房间。对局开始后，所有真人连接均断开的房间会在 10 分钟后回收。房间和会话随服务进程的结束而消失。

## AI 与超时

调度器按当前阶段选择决策者。普通阶段等待当前玩家，竞拍等待轮到的出价人，交易等待提议的接收者。真人默认等待 60 秒，竞拍和交易分别等待 20 秒和 30 秒。AI 和托管座位的行动间隔电脑服务器默认 350 毫秒，手机房主和离线为 550 毫秒。计时跟随当前决策，普通快照刷新会沿用同一次决策的计时。

到时由 AI 生成一个动作，走与真人相同的规则校验。需要推进时，调度器选用本阶段的基本动作，例如掷骰、跳过购买、竞拍放弃、拒绝交易或结束回合。

## Canvas 2D 棋盘

`apps/client/src/canvas` 在 1000 × 1000 的逻辑坐标上绘制 40 格棋盘，再按摄像机缩放、偏移和设备像素比投影到画布。点击命中判定使用同一套格子几何。

棋子按座位号排序，再按格子分组。每行最多放 4 枚，8 枚同格时排为两行。每行各自居中，中心间距为 19 个逻辑单位，大于棋子 15 个单位的直径。移动动画结束后棋子回到该格的槽位，同格停留时仍能区分各座位。
