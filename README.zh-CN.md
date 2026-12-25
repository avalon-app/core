# Avalon Core

[English](./README.md) · [简体中文](./README.zh-CN.md)

一个与框架无关的 TypeScript《抵抗组织：阿瓦隆》游戏引擎。它负责发身份、组队、投票、任务、湖中仙女（经典或忠诚卡）、王者之剑、兰斯洛特变体、大盒版角色、术士、盗贼和信使模块、设伏、剧情牌，以及刺杀，判定胜负，并且只告诉每位玩家他有权知道的信息。UI 与网络层完全由你决定。

- **包名**：`@avalon-app/core`
- **许可证**：MIT
- **Node**：>= 22（发布产物为 ES2019，同样可运行在浏览器与小游戏环境中）

## 安装

```bash
npm install @avalon-app/core
# 或
pnpm add @avalon-app/core
```

## 功能特性

- **5–12 人规则预设**（带不带兰斯洛特都有，兰斯洛特 7 人起），并可校验手写规则。
- **纯函数、不可变的 reducer**：`applyAction(state, action)` 返回新状态；非法操作抛出 `AvalonError`，不改动任何状态。
- **自包含、可 JSON 序列化的状态**：对局自带一份规则副本，可直接存储、网络传输与恢复。
- **规则由引擎强制执行**：每个操作都带上执行者座位，引擎校验该座位此刻是否有权行动（队长、投票者、队员、王者之剑/湖中仙女持有者、被查验阵营的人、被问到要不要用剧情牌的人、刺客），只能出其角色允许的任务牌（`getPlayableCards`），也只能出能出的忠诚卡（`getShowableLoyalty`）。
- **按玩家投影的视图**：`getPlayerView(state, seat)` 隐藏他人身份、进行中的投票、任务牌归属、别人之间出示的忠诚卡，以及湖中仙女、王者之剑、设伏和剧情牌「伏击」的私密结果。
- **可选模块**：湖中仙女（经典，或用大盒版的忠诚卡）、王者之剑、设伏（大盒版的 trapper 模块）、剧情牌、三种兰斯洛特变体、提前刺杀。
- **大盒版角色**：可以单独加入的 7 个角色全部支持——牧师、不可信的仆人（含招揽阶段）、疯子、莽夫、揭示者、诡术师和捣蛋鬼（被查验阵营时可以 / 必须说谎）；以及术士、盗贼、信使三个模块（魔法牌；盗贼牌、监视标记和盗贼单独获胜；信件牌、第 5 个任务的信使援助和刺杀信使）。用 `withCharacters` 放进预设。
- **可注入随机源**：默认不可预测（Web Crypto），测试与回放可使用带种子的随机源。

## 快速开始

```typescript
import { applyAction, createGame, createRule, getPendingActions, getPlayerView } from "@avalon-app/core";

const rule = createRule(7, { ladyOfTheLake: true });
let game = createGame(rule); // 身份与首任队长随机

// 队长提名队伍
game = applyAction(game, { type: "proposeTeam", player: game.leader, members: [0, 1] });

// 每位玩家投票，顺序不限
for (let player = 0; player < rule.numberOfPlayers; player++) {
  game = applyAction(game, { type: "voteTeam", player, approve: true });
}

// 队员出任务牌
game = applyAction(game, { type: "playQuestCard", player: 0, card: "success" });
game = applyAction(game, { type: "playQuestCard", player: 1, card: "success" });

getPendingActions(game); // [{ type: "proposeTeam", players: [<下一任队长>] }]
getPlayerView(game, 3);  // 3 号座位有权知道的全部信息——发给他的客户端
```

## 推荐架构

完整的 `GameState` 含有秘密信息（所有人的身份、未翻开的兰斯洛特牌、进行中的投票），请把它保存在服务器（或房主设备）上，不要发给玩家。

```typescript
import { applyAction, getPlayerView, isAvalonError, GameAction } from "@avalon-app/core";

function onPlayerMove(seat: number, move: GameAction) {
  try {
    // 始终使用鉴权后的座位，不要信任客户端传来的座位
    state = applyAction(state, { ...move, player: seat });
  } catch (error) {
    if (isAvalonError(error)) return reply(seat, { error: error.code, details: error.details });
    throw error;
  }
  save(JSON.stringify(state));
  players.forEach(p => send(p.seat, getPlayerView(state, p.seat)));
  spectators.forEach(s => send(s, getPlayerView(state)));
}
```

持久化的对局带有 `state.version`。引擎读取当前的 `STATE_VERSION`（3）以及 2.0、2.1 保存的版本 2：`applyAction` 和 `getPlayerView` 会自动升级版本 2 的状态；如果你要直接读状态里的字段，可以先调用 `upgradeState(state)`。

## 游戏流程

| 阶段 | 等待的操作 | 谁来操作 |
| --- | --- | --- |
| `teamBuilding` | `proposeTeam` | 队长 |
| `plotDeal` | `givePlotCard` | 队长，开了 `rule.plotCards` 时每个任务开始时（见[剧情牌](#剧情牌)） |
| `plotWindow` | `usePlot` / `passPlot` | 被问到要不要用剧情牌的那一个人（`getPlotWindow`） |
| `teamVote` | `voteTeam` | 每位玩家各一次 |
| `watch` | `giveWatchToken` | 队长，组队通过后、有盗贼在场时（5～6 人局前两个任务不用） |
| `quest` | `playQuestCard`（以及提前的 `useExcalibur`） | 每位队员各一次（持剑人此时即可做决定） |
| `excalibur` | `useExcalibur` | 王者之剑持有者，仅当最后一张牌打出时他还没做决定 |
| `ambush` | `ambush` | 队长，开了 `rule.ambush` 时，牌出齐、王者之剑用过之后 |
| `ladyOfTheLake` | `useLadyOfTheLake` | 湖中仙女持有者 |
| `loyalty` | `showLoyalty` | 被查验阵营的人（忠诚卡模式下湖中仙女查的人，或立即生效的剧情牌要他出忠诚卡的人） |
| `recruitment` | `recruit` | 刺客（仅当不可信的仆人在场） |
| `assassination` | `assassinate` | 刺客，或被招揽后的不可信的仆人：刺梅林，或刺两个蓝方信使 |
| `ended` | — | 见 `state.result` |

```
teamBuilding ─► teamVote ─┬─ 通过 ─►（watch）─► quest ─► (excalibur) ─► (ambush) ─► 任务结算
      ▲                   │                                                            │
      └── 下一任队长 ◄─────┴─ 否决（达到组队次数上限 ─► ended，坏人胜）
                                                                                       │
      盗贼在本阵营第 3 个胜利的任务里出了第 2 张盗贼牌 ──────────────────────────────► ended，盗贼单独获胜
      失败 3 个任务 ─────────────────────────────────────────────────────────────────► ended，坏人胜
      成功 3 个任务 ─►（recruitment）─► assassination ─► ended（刺中梅林或两个信使：坏人胜 · 刺空：好人胜）
      其他情况 ─►（第 2–4 个任务后进入 ladyOfTheLake（─► loyalty））─► 下一个任务、下一任队长 ─► teamBuilding
```

开了剧情牌时，`plotDeal` 和 `plotWindow` 插在这些阶段前后，位置见[剧情牌](#剧情牌)。

`getPendingActions(state)` 会列出当前等待的操作以及可以执行的座位。

## 操作

每个操作都包含 `type` 与执行者座位 `player`。

| 操作 | 字段 | 说明 |
| --- | --- | --- |
| `proposeTeam` | `members`、`excaliburHolder?` | 座位不可重复，人数必须等于该任务的队伍人数。启用王者之剑时，队长必须把剑交给另一名队员。 |
| `voteTeam` | `approve` | 所有人投完后，严格过半数即通过。 |
| `giveWatchToken` | `target` | 队长把监视标记交给通过的队伍里的一名队员（队长在队里时也可以给自己）。见[术士和盗贼](#术士和盗贼)。 |
| `playQuestCard` | `card` | 该座位能出的一张牌（见[任务牌](#任务牌)）。2.x 的写法 `success: true / false` 照样可用，等同于 `"success"` / `"fail"`。 |
| `useExcalibur` | `target`（座位或 `null`） | 持剑人翻转另一名队员的牌，传 `null` 表示放弃。可以在 `quest` 阶段、队员出牌的同时提前决定：决定会保密，并在最后一张牌打出时生效，跳过 `excalibur` 阶段。 |
| `ambush` | `target` | 队长把一名队员（可以是自己）的牌抽出来自己看，这张不计入结果。见[信使和设伏](#信使和设伏)。 |
| `givePlotCard` | `card`、`target` | 队长把摸到的一张剧情牌（`plot.drawn`）发给别人，先发哪张随他。见[剧情牌](#剧情牌)。 |
| `usePlot` | `card`、`target?`、`targetCard?` | 被问到的人用这个窗口的牌。除 `leadToVictory`、`kingReturns` 外都要传 `target`（`getPlotTargets`）；`targetCard` 是 `restoreYourHonor` 要拿走的那张。 |
| `passPlot` | — | 被问到的人这次不用；`showYourStrength`、`showYourTrueNature` 不能不用。 |
| `useLadyOfTheLake` | `target` | 不能是持有者本人或曾经的持有者；被查验者成为下一任持有者——忠诚卡模式下在他出完忠诚卡（`showLoyalty`）之后。 |
| `showLoyalty` | `shown`（`"good"` / `"evil"`） | 被查验的人出一张忠诚卡，必须是 `getShowableLoyalty` 里的一张（见[查验阵营](#查验阵营)）。 |
| `recruit` | `target` | 刺客猜谁是不可信的仆人。猜对了，他变成坏人，并代替刺客去刺杀。 |
| `assassinate` | `target` 或 `targets` | `target`：刺中梅林则坏人胜，刺空则好人胜。有信使时刺客可以改传 `targets: [座位, 座位]`：两个蓝方信使都猜对（顺序不限）坏人胜，否则好人胜。 |

## 查询函数

| 函数 | 返回 |
| --- | --- |
| `getPendingActions(state)` | 当前等待的操作及可执行的座位。 |
| `getPlayerView(state, seat?)` | 某个座位（或观众）有权知道的信息。 |
| `getCurrentQuest(state)` / `getCurrentQuestIndex(state)` | 正在进行的任务（无则为 `undefined` / `-1`）。 |
| `getCurrentTeam(state)` | 正在投票、等监视标记或正在执行任务的队伍（包括王者之剑、设伏，以及王者归来、抓到你了、伏击这几个剧情牌窗口）。 |
| `getScore(state)` | `{ succeeded, failed }`。 |
| `getAlignment(state, seat)` | 该座位当前的阵营（兰斯洛特可能转换；被招揽的不可信的仆人算坏人）。 |
| `areLancelotsSwitched(state)` | 两位兰斯洛特当前是否处于转换状态。 |
| `getPlayableCards(state, seat)` | 该座位此刻能出的牌；不在队里或已经出过牌时为空。引擎校验 `playQuestCard` 用的是同一份结果。 |
| `getShowableLoyalty(state, seat)` | 该座位此刻能出的忠诚卡；没有被查验时为空。引擎校验 `showLoyalty` 用的是同一份结果。 |
| `getWinners(state)` | 游戏结束后赢了的座位；盗贼单独获胜时只有他一个。记战绩请直接用它，不要自己比阵营。 |
| `getRogueTokens(stateOrView)` | `{ rogueSuccess, rogueFail }`：亮出过两种盗贼牌的任务各有几个。也可以传 `PlayerView`。 |
| `getMessageTokens(stateOrView)` | `{ goodMessage, evilMessage }`：任务结果里两种信件牌各有几张。也可以传 `PlayerView`。 |
| `getLadyOfTheLakeMode(rule)` | `"classic"`、`"loyalty"`，没有湖中仙女时为 `undefined`；`true` 按 `"classic"` 算。 |
| `getPlotWindow(stateOrView)` | 正在问的剧情牌窗口：`{ card, player, next, required }`；不在 `plotWindow` 时为 `undefined`。 |
| `getUsablePlotCards(state, seat)` | 这个座位此刻能用的剧情牌：轮到他时就是窗口的那张。 |
| `getPlotTargets(state, seat, card)` | 这个座位此刻用这张剧情牌能选的座位。引擎按同一份列表校验 `usePlot`。 |
| `getPlotDeck(numberOfPlayers)` / `getPlotDrawCount(numberOfPlayers)` | 这局用的剧情牌（7 或 15 张），以及队长每个任务摸几张（1、2 或 3）。 |
| `getLegacyQuestCards(result)` | 把任务结果的牌按 2.x 的布尔值读出来（见[从 2.1 升级](#从-21-升级)）。 |
| `getSeatsOf(state, character)` / `getAssassinSeat(state)` | 座位查询。不可信的仆人被招揽后，`getAssassinSeat` 返回他的座位。 |

## 规则

`createRule(numberOfPlayers, options?)` 每次返回一个新的规则对象：

| 选项 | 默认值 | 含义 |
| --- | --- | --- |
| `lancelot` | — | `"rule1"`、`"rule2"` 或 `"rule3"`（见下文），使用兰斯洛特预设（7–12 人）。 |
| `ladyOfTheLake` | `false` | 湖中仙女，在第 2、3、4 个任务后使用，初始由首任队长右手边的玩家持有。`true` 或 `"classic"`：持有者直接得知目标的阵营。`"loyalty"`：改由目标出一张忠诚卡（见[查验阵营](#查验阵营)）；有诡术师或捣蛋鬼时必须用这个。 |
| `excalibur` | `false` | 王者之剑。 |
| `ambush` | `false` | 设伏（8 人以上）：每队多派一人，队长抽走一张牌（见[信使和设伏](#信使和设伏)）。 |
| `plotCards` | `false` | 剧情牌（5 人以上，见[剧情牌](#剧情牌)）。 |
| `allowEarlyAssassination` | `false` | 刺客可在任意时刻刺杀，而不仅限于好人完成 3 个任务之后。 |

`getSupportedPlayerCounts({ lancelot? })` 列出所有预设人数。要自定义规则，展开后修改再传给 `createGame`，它会做校验（也可单独调用 `validateRule`）：

```typescript
const rule = { ...createRule(8), teamProposalLimit: { scope: "game", max: 15 } } satisfies Rule;
```

| 规则字段 | 含义 |
| --- | --- |
| `characters` | 本局使用的角色（公开信息），由 `createGame` 发给各座位。 |
| `assassin` | 执行刺杀的坏人角色（10 人兰斯洛特预设中是莫甘娜）。 |
| `quests` | 5 个 `{ teamSize, failsRequired }`。开了 `ambush` 时，对局里的任务（`state.quests[i].teamSize`）比这里多一人。 |
| `ambush` | 可选；`true` 开启设伏。不到 8 人时 `validateRule` 拒绝（`details.reason` 为 `"ambushPlayerCount"`）。 |
| `plotCards` | 可选；`true` 开启剧情牌。不到 5 人时 `validateRule` 拒绝（`details.reason` 为 `"plotCardsPlayerCount"`）。 |
| `teamProposalLimit` | `{ scope: "quest", max: 5 }` 为经典规则：同一任务中第 5 次组队被否决则坏人胜。`scope: "game"` 按整局累计组队次数，通过的也算；加上 `count: "rejections"` 只数被否决的。 |
| `visibility` | 开局时各角色能看到谁（见下文）。 |

### 兰斯洛特变体

| 变体 | 行为 |
| --- | --- |
| `rule1` | 5 张洗混的牌（2 张转换 / 3 张不转换）。从第 3 个任务起，**每次进入组队阶段**都翻一张牌，包括组队被否决后的重新组队；5 张翻完后不再转换。 |
| `rule2` | 7 张洗混的牌（2 张转换 / 5 张不转换），取前 5 张。从第 1 个任务起，每个任务开始时翻一张。 |
| `rule3` | 兰斯洛特从不转换阵营，但开局时可以互相看到。 |

### 大盒版角色

| 角色 | 阵营 | 能力 |
| --- | --- | --- |
| `cleric` 牧师 | 好人 | 开局得知第一任队长的阵营（`PlayerView.startInfo`）。 |
| `untrustworthyServant` 不可信的仆人 | 好人 | 梅林把他看成坏人；他知道刺客是谁。好人完成 3 个任务后，刺客可以招揽他（`recruit`），猜中则他变成坏人并由他刺杀。 |
| `lunatic` 疯子 | 坏人 | 每个任务都必须出失败牌。 |
| `brute` 莽夫 | 坏人 | 只有前 3 个任务能出失败牌。 |
| `revealer` 揭示者 | 坏人 | 第 2 个任务失败后向所有人亮明身份（`PlayerView.revealer`）。 |
| `trickster` 诡术师 | 坏人 | 被查验阵营时两张忠诚卡都可以出。当第一任队长时，牧师看到的是好人。 |
| `troublemaker` 捣蛋鬼 | 好人 | 被查验阵营时必须出坏人的忠诚卡；当第一任队长时，牧师看到的也是坏人。 |
| `sorcererGood`、`sorcererEvil` 蓝方 / 红方术士 | 好人、坏人 | 能出魔法牌；红方术士不能出失败（术士模块，见下文）。 |
| `rogueGood`、`rogueEvil` 蓝方 / 红方盗贼 | 好人、坏人 | 能出自己的盗贼牌，可能单独获胜（盗贼模块，见下文）。红方盗贼谁也不认识，也没人认识他。 |
| `messengerSenior`、`messengerJunior` 资深 / 见习信使 | 好人 | 能出蓝方信件，每人整局 2 封（信使模块，见下文）。刺客可以不刺梅林，改刺他们两个。 |
| `messengerEvil` 红方信使 | 坏人 | 能出红方信件（信使模块）。和爪牙一样，梅林和红方队友都看得到他。 |

规则书建议前五个角色 7 人以上使用，诡术师、捣蛋鬼用在有查验阵营的局里；引擎都不强制。用 `withCharacters` 把它们放进预设，好人、坏人人数不变，可见性规则也会一并补上：

```typescript
withCharacters(createRule(8), { add: ["cleric", "lunatic"] });                       // 顶掉一个忠臣和爪牙
withCharacters(createRule(7), { add: ["untrustworthyServant", "lunatic"], remove: ["loyalServant", "oberon"] });
withCharacters(createRule(8, { ladyOfTheLake: "loyalty" }), { add: ["trickster", "troublemaker"] });
withCharacters(createRule(8), { add: ["sorcererGood", "sorcererEvil"], sorcererEvilHidden: true });
withCharacters(createRule(8), { add: ["sorcererGood"] });                          // 术士可以只放一个
withCharacters(createRule(8), { add: ["rogueGood", "rogueEvil"] });                // 也可以只放一个盗贼
withCharacters(createRule(8), { add: ["messengerSenior", "messengerJunior", "messengerEvil"], messengerSeniorSeesJunior: true });
```

不传 `remove` 时，坏人角色顶掉爪牙，好人角色顶掉忠臣。不可信的仆人看到的是 `rule.assassin`，如果要换刺客，请在加他之前改好 `assassin`。有诡术师或捣蛋鬼时，湖中仙女（如果开了）必须用忠诚卡：`validateRule`（以及 `withCharacters`、`createGame`）会拒绝 `ladyOfTheLake: true` 或 `"classic"`，`details.reason` 为 `"ladyOfTheLakeMode"`。

### 查验阵营

大盒版里，被查验的人拿到蓝、红两张忠诚卡，自己挑一张给查的人看。`ladyOfTheLake: "loyalty"` 时：

1. 持有者选一个目标（`useLadyOfTheLake`），对局进入 `loyalty` 阶段，`state.pendingLoyaltyCheck` 记下 `{ source: "ladyOfTheLake", viewer, target }`。
2. 目标出一张忠诚卡（`showLoyalty`）。能出哪张见 `getShowableLoyalty`（视图里是 `PlayerView.showableLoyalty`）：一般是自己当前的阵营（兰斯洛特按换过的算），捣蛋鬼是相反的阵营，诡术师两张都行。
3. 结果追加到 `state.loyaltyChecks`，记成 `{ source, viewer, target, shown }`；湖中仙女交给目标，开始下一个任务。这个模式下湖中仙女自己的记录（`ladyOfTheLake.uses`）不带 `alignment`。

谁查了谁是公开的；`shown` 只给查的人和被查的人看，游戏结束后公开。持有过湖中仙女的人仍然不能被查。

牧师开局的查验也算查验阵营：捣蛋鬼当第一任队长时，牧师看到坏人；诡术师当第一任队长时（开局没有选牌的动作），牧师看到好人。

### 术士和盗贼

**术士**（`sorcererGood`、`sorcererEvil`，可以只放一个；2.6.1 起不必两个一起放）：术士能出 `magic` 代替 `success`，红方术士不能出 `fail`。魔法牌是单数张时反转任务结果（1 失败 + 1 魔法 = 成功；1 失败 + 2 魔法 = 失败；只有 1 魔法 = 失败）。可选规则「红方术士开局不亮明身份」写成 `withCharacters(rule, { add: [...], sorcererEvilHidden: true })`：`evilSeesEvil` 里看不到他，但他仍然认识队友，梅林也仍然看得到他。

**盗贼**（`rogueGood`、`rogueEvil`，可以只放一个）：

- 蓝方盗贼除了本阵营能出的牌，还能出 `rogueSuccess`（算成功）；红方盗贼还能出 `rogueFail`（算失败）。
- **监视标记**：组队通过后进入 `watch` 阶段，队长把标记交给一名队员（`giveWatchToken`）；拿着标记的盗贼这一轮不能出盗贼牌。5～6 人局前两个任务不用。谁拿着是公开的（`team.watchTokenHolder`）。
- **盗贼标记**：亮出的牌里有盗贼牌的任务各记一个标记，`getRogueTokens` 计数。
- **单独获胜**：盗贼所在阵营赢下的第 3 个任务里有他的盗贼牌，而且他之前的任务里也出过，他立即单独获胜，不进招揽和刺杀。`result` 为 `{ winner: <他的阵营>, reason: "rogueSoloWin", soloWinner: <座位> }`，赢的只有他一个，同阵营的人也算输。
- **部分胜利**：盗贼所在阵营在第 5 个任务之后才赢、他没有单独获胜时，`result.partialWinner` 是他的座位，他仍然算赢。

`getWinners(state)` 已经把这些都算进去了。术士、盗贼可以同局，也可以和其他角色一起放。

### 信使和设伏

**信使**（`messengerSenior`、`messengerJunior`、`messengerEvil`，三个一起放；只放一两个时 `validateRule` 拒绝，`details.reason` 为 `"messengerCharacters"`；规则书建议 7 人以上，引擎不强制）：

- 蓝方信使能出 `goodMessage`（算成功）代替 `success`，直到自己有 2 封信件计入为止；`PlayerView.goodMessagesLeft` 告诉他自己还剩几封。红方信使除了 `success`、`fail`，还能出 `evilMessage`（算失败），不限次数。
- **信件标记**：任务亮出的牌里每封信件记一个标记，`getMessageTokens` 计数。
- **援助**：第 5 个任务翻牌后，整局（含这个任务）蓝方信件 ≥3 封，蓝方撤掉一张失败；红方信件 ≥2 封，红方加一张失败；两边都达成就抵消。援助改的是失败张数，在魔法反转之前算。规则书写的是这一方「可以」援助，所以援助会让结果变得对这一方不利时（魔法牌单数张时）引擎不用；没有失败牌可撤时蓝方也不用。用了援助时 `result.messengerAid` 是援助的一方，`failCount` 已经算上它。
- **刺杀**：蓝方赢了以后，刺客可以不刺梅林，改刺两个蓝方信使（`assassinate` 传 `targets`）。两个都对坏人胜（`"messengersAssassinated"`），否则好人胜（`"messengersMissed"`）。记录在 `state.messengerAssassination` `{ assassin, targets }`。被招揽的不可信的仆人也能这样选。
- **可选规则**：`withCharacters(rule, { add: [...], messengerSeniorSeesJunior: true })` 让资深信使认识见习信使（可见性规则 `messengerSeniorSeesJunior`），反过来不认识。

被王者之剑换掉、被设伏抽走的信件不记标记，也不占信使的 2 封名额。

**设伏**（`rule.ambush`，规则书的 trapper 模块，8 人以上）：每队比 `rule.quests` 多派一人。牌出齐、王者之剑用过之后进入 `ambush` 阶段，队长抽走一名队员（可以是自己）的牌（`ambush` 传 `target`）。这张牌完全不算：不进 `result.cards`，抽走的魔法牌不反转，信件、盗贼牌不记标记。抽的是谁的牌所有人都知道（`result.ambush.target`）；牌面只有这个任务的队长看得到（`result.ambush.card`，王者之剑换过的话是换过的那张）。

### 剧情牌

`rule.plotCards`（5 人以上）。剧情牌是公开的：`plot.hands` 列出每个座位手里的牌，状态和每个人的视图里都有；只有牌堆的顺序保密。每个任务开始时队长摸 `getPlotDrawCount(n)` 张——5～6 人 1 张，7～8 人 2 张，9 人以上 3 张——一张张发给别人，先后随他（`plotDeal`、`givePlotCard`）。5～6 人用 7 张，7 人起全部 15 张（`getPlotDeck`、`PLOT_CARDS`），5 个任务摸不完。

| 牌 | 张数（5～6 / 7+） | 时机 | 效果 |
| --- | --- | --- | --- |
| `areYouTheOne`（是你吗） | 0 / 2 | 拿到就结算 | 拿到的人可以查左右一个邻座，邻座给他看一张忠诚卡。 |
| `showYourStrength`（亮出实力） | 0 / 1 | 拿到就结算 | 队长必须挑一个别人，给他看一张忠诚卡。 |
| `showYourTrueNature`（显露本性） | 0 / 1 | 拿到就结算 | 拿到的人必须挑一个别人（可以是队长），给他看一张忠诚卡。 |
| `leadToVictory`（引领胜利） | 2 / 2 | 队长动作之前 | 持有人当队长。下一次投票之前不能再用第二张。 |
| `kingReturns`（王者归来） | 1 / 3 | 队伍通过之后 | 持有人否决这一车：`approved` 变成 `false`，`rejectedBy` 记持有人，算一次否决（计入否决上限）。 |
| `weFoundYou`（抓到你了） | 0 / 1 | 队员出牌之前 | 另一名队员的牌正面朝上出：一出就公开（`revealed`），王者之剑不能换。 |
| `ambush`（伏击） | 2 / 2 | 牌出齐、王者之剑用过之后 | 持有人看另一名队员扣着的牌（`seen`，只给他）；同一个任务里每张牌最多被看一次。 |
| `restoreYourHonor`（重拾荣誉） | 1 / 1 | 发完牌之后 | 持有人从别人手里拿走一张剧情牌（`targetCard`）。 |
| `charge`（冲锋） | 1 / 2 | 整局有效 | 持有人投票时先亮票。引擎只记谁持有，投票顺序由 app 负责。 |

一个队长回合依次是：引领胜利窗口；只在任务开始时，发牌（每张立即牌结算完才发下一张），然后是重拾荣誉窗口；然后 `teamBuilding`。投票通过后：王者归来窗口、`watch`、抓到你了窗口、`quest`、`excalibur`、伏击窗口、`ambush`（`rule.ambush`），然后结算。被投票否决或被王者归来否决的队伍，换下一任队长，开始新的回合，不发牌。所以开了剧情牌的局从 `plotDeal` 开始，不是 `teamBuilding`。

窗口（`plotWindow`、`getPlotWindow`）只问此刻能用这张牌的持有人，从队长开始顺时针一个一个问；每人一次，回答 `usePlot` 或 `passPlot`。`pendingActions` 只列正在问的那个人，没人能用的窗口直接跳过。立即牌为结算它的人开一个窗口；`showYourStrength`、`showYourTrueNature` 是 `required`（`passPlot` 会抛 `PLOT_CARD_REQUIRED`）。它们的查验走 `loyalty` 阶段，`source` 是牌名。引擎没有计时：玩家超时由服务端替他回答，出 `passPlot`，必须用的牌就从 `getPlotTargets` 里挑一个座位。

`plot.events` 记下每次摸牌、发牌、用牌，带任务和队伍的下标（`PlotEvent`），用来复盘。

### 任务牌

任务牌按种类记录（`QuestCardKind`），每种怎么算见 `QUEST_CARDS`：

| 牌 | 算作 | 谁能出 |
| --- | --- | --- |
| `success` | 成功 | 除疯子外所有人 |
| `fail` | 失败 | 坏人（莽夫只限第 1–3 个任务） |
| `rogueSuccess`、`rogueFail` | 成功、失败 | 蓝方盗贼、红方盗贼，拿着监视标记时不能出 |
| `magic` | 不算成败，单数张反转结果 | 术士 |
| `goodMessage`、`evilMessage` | 成功、失败 | 蓝方信使（每人整局 2 封）、红方信使 |

任务按这个顺序结算：王者之剑换牌；设伏抽走一张；数算作失败的牌，对照 `failsRequired`，第 5 个任务的信使援助在这里撤掉或加上一张失败；最后魔法牌是单数张时反转结果。`QuestResult.cards` 按 `QUEST_CARDS` 的顺序列出计入的牌，不会暴露谁出了哪张。`getLegacyQuestCards` 把信件按它算作的成功或失败读出来。

王者之剑让目标把牌换成一张算法相反的普通牌：算成功的牌（包括 `rogueSuccess`）换成 `fail`，算失败的换成 `success`，`magic` 换成 `success`（等于取消它的反转）。这样换掉的盗贼牌不记盗贼标记。`excalibur.originalCard` 仍是原来出的那张。

### 可见性规则

| `id` | 查看者 | 能看到 |
| --- | --- | --- |
| `merlinSeesEvil` | 梅林 | 莫甘娜、刺客、奥伯伦、爪牙、坏兰斯洛特（看不到莫德雷德）；经 `withCharacters` 加入的疯子、莽夫、揭示者、诡术师、红方术士、红方信使、不可信的仆人（看不到红方盗贼） |
| `percivalSeesMerlinAndMorgana` | 派西维尔 | 梅林与莫甘娜，但分不清谁是谁 |
| `evilSeesEvil` | 莫甘娜、刺客、莫德雷德、爪牙（以及疯子、莽夫、揭示者、诡术师、红方术士、红方信使） | 彼此以及坏兰斯洛特（并知道他是兰斯洛特）；看不到奥伯伦、不可信的仆人、红方盗贼，也看不到不亮明身份的红方术士（`sorcererEvilHidden`） |
| `lancelotsSeeEachOther` | 两位兰斯洛特（仅 `rule3`） | 彼此 |
| `untrustworthyServantSeesAssassin` | 不可信的仆人（由 `withCharacters` 加入） | `rule.assassin` 那个角色 |
| `messengerSeniorSeesJunior` | 资深信使（`withCharacters` 传 `messengerSeniorSeesJunior`） | 见习信使，并知道他是见习信使 |

可以用 `id` 来做提示文案的本地化。

## 玩家视图

`getPlayerView(state, seat)` 包含查看者自己的角色与当前阵营、由可见性规则得出的 `knownPlayers`，以及公开的对局信息：规则、阶段、队长、任务、已翻开的兰斯洛特牌、湖中仙女使用记录、结果和 `pendingActions`。具体来说：

- 组队投票在所有人投完后才公开；在此之前只显示 `voted`（谁已投票）。
- 任务牌永远不与玩家对应：任务进行中只显示 `playedBy`，结果中的牌不带座位。
- 王者之剑翻转前的原始牌（`originalCard`）与湖中仙女看到的阵营只对使用者本人可见；湖中仙女的结果在游戏结束后公开。
- 在 `quest` 阶段提前做出的王者之剑决定只对持剑人可见（`pendingExcaliburTarget`）；其他玩家无法得知持剑人是否已做决定。
- 游戏结束后，`players` 公开所有人的身份。
- 启用提前刺杀时，只有刺客本人会被告知可以刺杀。
- `playableCards` 在查看者还要出牌时列出他能出的牌；`startInfo` 是牧师得知的第一任队长阵营，只给牧师。
- `showableLoyalty` 在查看者被查验阵营时列出他能出的忠诚卡。`pendingLoyaltyCheck`（谁在查谁）是公开的；`loyaltyChecks` 里的 `shown` 只给这次查验的双方，游戏结束后公开。
- 揭示者（`revealer`）和刺客的招揽结果（`recruitment`）是公开的。
- 监视标记在谁手里（`teams[i].watchTokenHolder`）是公开的；任务结果里的盗贼牌也是（`getRogueTokens(view)`）。
- 盗贼单独获胜、部分胜利时，`result` 带上 `soloWinner`、`partialWinner`。
- 任务结果里的信件（`getMessageTokens(view)`）、任务的 `result.messengerAid` 和 `messengerAssassination` 是公开的；谁出了蓝方信件不公开，蓝方信使各自有 `goodMessagesLeft`。
- 设伏抽的是谁的牌（`result.ambush.target`）是公开的；牌面（`result.ambush.card`）只给这个任务的队长。
- 剧情牌（`plot`）是公开的：每个人的手牌、摸了还没发的牌、弃牌、正在问的窗口和每个事件。牌堆只给 `deckCount`；伏击看到的牌（`seen`）终局前只给用牌的人。`usablePlotCards` 列出看的人此刻能用的剧情牌；被王者归来否决的队伍带 `rejectedBy`。

不传 `seat` 即为观众视图。

## 随机性

`createGame(rule, options?)` 支持：

| 选项 | 含义 |
| --- | --- |
| `characters` | 按座位指定身份，必须是 `rule.characters` 的一个排列。 |
| `firstLeader` | 首任队长的座位。 |
| `plotDeck` | 剧情牌堆，从顶上开始（`rule.plotCards`）；必须是 `getPlotDeck(numberOfPlayers)` 的一个排列。 |
| `random` | 返回 `[0, 1)` 的 `() => number`，用于发身份、选首任队长、洗兰斯洛特牌和剧情牌。默认使用 Web Crypto（不可用时回退到 `Math.random`）。传入带种子的随机源即可复现对局。 |

## 错误处理

所有非法调用都会抛出带有稳定 `code` 与可选 `details` 的 `AvalonError`。请基于 `code` 判断，不要依赖 `message`。如果包可能被加载两份（CommonJS 与 ESM 同时存在），请用 `isAvalonError(error)` 而不是 `instanceof`。

| Code | 触发场景 |
| --- | --- |
| `INVALID_RULE` | 规则不自洽，具体原因见 `details.reason`。 |
| `UNSUPPORTED_PLAYER_COUNT` | `createRule` 没有该人数 / 兰斯洛特组合的预设。 |
| `INVALID_CHARACTERS` | `createGame` 的 `characters` 不是 `rule.characters` 的排列。 |
| `INVALID_FIRST_LEADER` | `createGame` 的 `firstLeader` 不是合法座位。 |
| `INVALID_PLOT_DECK` | `createGame` 的 `plotDeck` 不是 `getPlotDeck(numberOfPlayers)` 的排列，或者没开剧情牌却传了。 |
| `INVALID_STATE` | 状态缺失，或其版本既不是 `STATE_VERSION` 也不是 2。 |
| `UNKNOWN_ACTION` | 未知的操作 `type`。 |
| `INVALID_STAGE` | 当前阶段不允许该操作（`details.expected`、`details.actual`）。 |
| `INVALID_PLAYER` | 执行者座位（或传给查询函数的座位）不存在。 |
| `PLAYER_CANNOT_ACT` | 该座位此刻无权执行该操作（`details.allowed`）。 |
| `ALREADY_ACTED` | 该玩家已经投过票、出过牌，或已做出王者之剑决定。 |
| `INVALID_VOTE` | 投票，或用 `success` 表示的任务牌，不是布尔值。 |
| `INVALID_TEAM_SIZE` | 队伍人数与该任务要求不符。 |
| `INVALID_TEAM_MEMBER` | 某个队员不是合法座位。 |
| `DUPLICATE_TEAM_MEMBER` | 同一座位在队伍中出现两次。 |
| `GOOD_MUST_SUCCEED` | 好人试图出失败牌。 |
| `INVALID_QUEST_CARD` | `card` 不是 `QuestCardKind`，或 `card` 和 `success` 对不上。 |
| `CARD_NOT_PLAYABLE` | 该座位在这个任务上不能出这张牌（`details.playable`）。 |
| `INVALID_WATCH_TOKEN_TARGET` | 监视标记的目标不是这支队伍的队员。 |
| `EXCALIBUR_DISABLED` | 未启用王者之剑的对局中指定了持剑人，或发送了 `useExcalibur`。 |
| `EXCALIBUR_HOLDER_REQUIRED` | 启用了王者之剑，但提名时没有指定持剑人。 |
| `INVALID_EXCALIBUR_HOLDER` | 持剑人不是队员，或是队长本人。 |
| `INVALID_EXCALIBUR_TARGET` | 目标不是另一名队员，或者他因为「抓到你了」正面朝上出牌（`details.reason` 为 `"faceUp"`）。 |
| `INVALID_AMBUSH_TARGET` | 设伏的目标不是这支队伍的队员。 |
| `INVALID_PLOT_CARD` | 队长发的牌不是他摸到的，或者 `usePlot` 的牌不是这个窗口的牌（`details.reason`）。 |
| `INVALID_PLOT_TARGET` | 剧情牌发给了队长自己，或者用在 `getPlotTargets` 没列出的座位上，或者 `targetCard` 不在对方手里（`details.reason`）。 |
| `PLOT_CARD_REQUIRED` | 必须用的牌出了 `passPlot`。 |
| `INVALID_LADY_OF_THE_LAKE_TARGET` | 目标不是合法座位，或是持有者本人 / 曾经的持有者。 |
| `INVALID_LOYALTY_CARD` | `shown` 不是 `"good"` 或 `"evil"`。 |
| `LOYALTY_CARD_NOT_SHOWABLE` | 该座位不能出这张忠诚卡（`details.showable`）。 |
| `INVALID_RECRUITMENT_TARGET` | 目标不是合法座位，或是刺客本人。 |
| `INVALID_ASSASSINATION_TARGET` | 目标不是合法座位，或是刺客本人；或者 `targets` 不是刺客以外的两个不同座位、和 `target` 一起给了、局里没有信使（见 `details.reason`）。 |

## 从 2.5 升级

2.5（及更早）保存的对局和规则照常继续：`STATE_VERSION` 仍是 3，新字段都是可选的。新增的内容如下，穷举写法的代码可能要补分支：

| 位置 | 2.6 |
| --- | --- |
| `Rule`、`RuleOptions` | `plotCards?` |
| `CreateGameOptions` | `plotDeck?` |
| `Stage`、`GameAction` | 阶段 `plotDeal`、`plotWindow`；操作 `givePlotCard`、`usePlot`、`passPlot` |
| `GameState`、`PlayerView` | `plot?`（`PlotState` / `PlotView`）；`PlayerView.usablePlotCards?` |
| `Team`、`TeamView` | `rejectedBy?` |
| `LoyaltyCheckSource` | `areYouTheOne`、`showYourStrength`、`showYourTrueNature` |
| 剧情牌 | `PlotCardKind`、`PlotCardTiming`、`PLOT_CARDS`、`isPlotCardKind`、`getPlotDeck`、`getPlotDrawCount`；类型 `PlotWindow`、`PlotEvent`、`PlotUse` |
| 查询 | `getPlotWindow`、`getUsablePlotCards`、`getPlotTargets`；`getCurrentTeam` 在王者归来、抓到你了、伏击窗口里也有值 |
| 错误 | `INVALID_PLOT_DECK`、`INVALID_PLOT_CARD`、`INVALID_PLOT_TARGET`、`PLOT_CARD_REQUIRED`；`INVALID_EXCALIBUR_TARGET` 的原因 `faceUp`；`INVALID_RULE` 的原因 `plotCardsPlayerCount` |

被王者归来否决的队伍 `approved` 是 `false`，哪怕多数票是赞成。

## 从 2.4 升级

2.4（以及更早）保存的对局和规则照样能用：`STATE_VERSION` 仍是 3，新字段都是可选的。新增的东西如下，穷举的代码可能要补分支：

| 位置 | 2.5 |
| --- | --- |
| `CharacterKey` | `messengerSenior`、`messengerJunior`、`messengerEvil` |
| `Rule`、`RuleOptions` | `ambush?` |
| `Stage`、`GameAction` | 阶段 `ambush`、操作 `ambush`；`assassinate` 加 `targets?`（`target` 变成可选） |
| `QuestResult`、`QuestView` | `ambush?`、`messengerAid?` |
| `GameState`、`PlayerView` | `messengerAssassination?`；`GameState.goodMessages?`（秘密）、`PlayerView.goodMessagesLeft?` |
| `WinReason` | `messengersAssassinated`、`messengersMissed` |
| `CharacterChanges` | `messengerSeniorSeesJunior?` |
| 查询函数 | `getMessageTokens` |
| 错误 | `INVALID_AMBUSH_TARGET`；`INVALID_RULE` 的原因 `messengerCharacters`、`ambushPlayerCount` |

用了信使援助时 `QuestResult.failCount` 已经算上它；`cards` 从不包含设伏抽走的那张。

## 从 2.3 升级

2.3（以及更早）保存的对局和规则照样能用：`STATE_VERSION` 仍是 3，新字段都是可选的。新增的东西如下，穷举的代码可能要补分支：

| 位置 | 2.4 |
| --- | --- |
| `CharacterKey` | `sorcererGood`、`sorcererEvil`、`rogueGood`、`rogueEvil` |
| `Stage`、`GameAction` | 阶段 `watch`、操作 `giveWatchToken` |
| `Team`、`TeamView` | `watchTokenHolder?` |
| `WinReason`、`GameResult` | `rogueSoloWin`；`soloWinner?`、`partialWinner?` |
| `CharacterChanges` | `sorcererEvilHidden?` |
| 查询函数 | `getWinners`、`getRogueTokens` |

王者之剑现在能换所有种类的牌（见[任务牌](#任务牌)）；之前只能出 `success`、`fail` 两种。

## 从 2.2 升级

2.2（以及 2.1）保存的对局和规则照样能用；`STATE_VERSION` 仍是 3，`ladyOfTheLake: true` 仍是经典湖中仙女。有几个类型放宽了：

| 2.2 | 2.3 |
| --- | --- |
| `Rule.ladyOfTheLake: boolean` | `boolean \| "classic" \| "loyalty"`；用 `getLadyOfTheLakeMode(rule)` 读 |
| `LadyOfTheLakeUse.alignment: Alignment` | 可选：忠诚卡模式下没有，结果在 `LoyaltyCheck` 里 |
| `Stage`、`GameAction` | 新阶段 `loyalty`、新操作 `showLoyalty` |

对 `Stage` 或操作类型穷举的 `switch` 要补上新的分支。

## 从 2.1 升级

2.2 把任务牌改成按种类记录，有几处形状变了。2.1 保存的对局照样能用（见[推荐架构](#推荐架构)）。

| 2.1 | 2.2 |
| --- | --- |
| `STATE_VERSION` 为 2 | 3；版本 2 的状态照样读取，并自动升级（`upgradeState`） |
| `QuestResult.cards: boolean[]`（`QuestView` 里同样） | `QuestCardKind[]`；`getLegacyQuestCards(result)` 返回原来的 `boolean[]`，标准局结果完全一致 |
| `excalibur.originalCard: boolean` | `QuestCardKind`（`"success"` / `"fail"`） |
| `QuestCard { player, success }`（`pendingCards`） | `QuestCard { player, card }` |
| `playQuestCard { success }` | `playQuestCard { card }`；`success` 照收 |

升级前，先把读 `cards` 的代码换成 `getLegacyQuestCards`（或直接读种类）。

## 从 1.x 迁移

2.0 是一次重新设计：引擎变成了按玩家逐个操作的纯 reducer，因此接入方式的变化不止是改名。

| 1.x | 2.0 |
| --- | --- |
| `DefaultRuleForNumberOfPlayer(n, lancelot)`，再设置 `rule.hasLadyOfTheLake = true` / `rule.enableExcalibur = true` | `createRule(n, { lancelot, ladyOfTheLake, excalibur })` |
| `SupportNumberOfPlayer(hasLancelot)` | `getSupportedPlayerCounts({ lancelot })` |
| `CreateAvalon(rule, customCharacters, firstLeader)` | `createGame(rule, { characters, firstLeader, random })` |
| 函数原地修改 `game`，每次调用都要传 `rule` | `state = applyAction(state, action)`；规则保存在 `state.rule` 中 |
| `UpdateRecentTeamMember` + `SetExcalibur` | `proposeTeam`，带 `members` 与 `excaliburHolder` |
| `UpdateRecentTeamVote(game, rule, votes)` | 每位玩家一次 `voteTeam` |
| `UpdateRecentQuestVote(game, rule, votes, excaliburTarget)` | 每位队员一次 `playQuestCard`；持剑人的 `useExcalibur` 可在出牌之前或之后 |
| `SetNextLadyOfTheLake(game, rule, seat)` | 由持有者执行 `useLadyOfTheLake`，结果记录在 `state.ladyOfTheLake.uses` |
| `ChangeToAssassinate` + `Assassinate` | `assassinate`；提前刺杀需要开启 `allowEarlyAssassination` |
| `RecentTeam(game)` | `getCurrentTeam(state)` |
| `game.players[i].key` / `.alignment` | `state.characters[i]` / `getAlignment(state, i)` |
| `game.result: "goodWin" \| "evilWin"` | `state.result: { winner: "good" \| "evil", reason }` |
| 阶段 `team` / `quest` / `ladyOfTheLake` / `assassinate` / `end` | `teamBuilding` + `teamVote` / `quest` + `excalibur` / `ladyOfTheLake` / `assassination` / `ended` |
| `lancelot_good` / `lancelot_evil` | `lancelotGood` / `lancelotEvil` |
| `numberOfPlayer`、`numberOfMembers`、`needTwoFailure` | `numberOfPlayers`、`teamSize`、`failsRequired` |
| `quest.team: { mode: "each" \| "whole", maxCountOfSummonTeam }` | `teamProposalLimit: { scope: "quest" \| "game", max }` |
| `characterVisibilitiesRules[].title`（中文） | `visibility[].id` |
| `Characters`（数组）、`TAvalon`、`TRule` 等 | `CHARACTERS`（对象）、`GameState`、`Rule` 等 |

行为变化：

- 好人不能再出失败牌。
- 启用王者之剑时，队长必须把剑交给一名队员，翻牌由引擎执行；持剑人可以在队员出牌期间提前决定。
- 自定义身份必须是规则角色的一个排列。
- 任务结果中的牌不带座位；请把 `getPlayerView` 而不是完整状态发给玩家。
- 湖中仙女会记录持有者当时看到的阵营，即使之后兰斯洛特转换阵营，这一记录依然正确。

## 常用脚本

```bash
pnpm install
pnpm test       # 运行 Jest 测试
pnpm typecheck  # tsc --noEmit
pnpm build      # 使用 tsup 打包（cjs + esm + d.ts）
```

## 目录结构

```
src/
  index.ts      # 公共导出
  rule.ts       # 预设、createRule、withCharacters、validateRule、可见性规则
  character.ts  # 角色目录
  card.ts       # 任务牌种类和计数方式
  plot.ts       # 剧情牌种类、牌堆和剧情牌窗口
  game.ts       # createGame
  actions.ts    # applyAction：所有操作及其校验
  selectors.ts  # 只读查询
  view.ts       # 按玩家投影的视图
  internal.ts   # 共享的状态转换
  types.ts      # 状态与操作类型
  upgrade.ts    # upgradeState：升级旧版本保存的状态
  random.ts     # 随机源与洗牌
  error.ts      # AvalonError
tests/          # Jest 测试
```

## 许可证

[MIT](./LICENSE) © Heng Yin
