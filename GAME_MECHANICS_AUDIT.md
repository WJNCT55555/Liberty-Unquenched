# CNT-FAI 游戏机制与历史一致性检查

检查日期为 2026-12-16。以下复现记录对应修复前的工作区版本 `1beb1aa` 及当时已有的本地文档。

> **机制修复进度**　已修复 05、07–11、13，见[政治机制回归测试](scripts/test-political-transitions.ts)。沿用胜利地图复查，1937 年 1 月至 1940 年 4 月始终保留胜利结果，政变进度为 0。已解散的五个组织在读档及次月均未恢复，被禁政党掌握的部委从五个降为零。

> **人物线修复进度**　已处理 01–03、04 中萨莫拉死后继续履职和被点名解散议会的问题，以及 H1 的两处剧本状态。04 中总统与总理兼任和提前启动总统选举的问题仍待单独处理。见[人物回归测试](scripts/test-character-continuity.ts)。旧档会根据已记录的死亡状态和事件历史修正人物、顾问及尚未完成的剧情，保留已结算的地图结果。下文的旧版回放数据用于对照。

**结论**　已复现死亡被覆盖、死者再次主持事件、总统与总理长期重合、选举次序颠倒，以及胜利存档重新开战。所查分支中没有发现已死亡的人物本人当选总统。总统候选人拉蒙·佛朗哥与暗杀名单中的弗朗西斯科·佛朗哥是两人，[西班牙国防部人物档案](https://bibliotecavirtual.defensa.gob.es/BVMDefensa/es/consulta_aut/registro.do?id=328530)记载了二人的兄弟关系。

| 建议顺序 | 编号 | 优先处理的原因 |
| --- | --- | --- |
| P0 | 07 | 共和国已获胜，旧的内战开局仍可覆盖胜利状态 |
| P1 | 01–05、08–09、11–12 | 改写角色生死或职务、绕过换届条件、破坏战后选择、卡牌或成就无法正常使用 |
| P2 | 06、10、13–14 | 选举循环、跨局残留、顾问资格和事件时序矛盾 |
| 历史核对 | H1–H3 | 分开处理开局就存在的错误、允许架空的资格和写死的日期 |

## 如何复查

在仓库根目录运行 [scripts/audit-game-mechanics.ts](scripts/audit-game-mechanics.ts)。脚本只在内存里创建游戏，不读取或改写玩家存档。

```powershell
node --import tsx scripts/audit-game-mechanics.ts
```

- **流程复现**使用固定随机种子、真实开局、抽牌、事件、月结和存档函数。脚本以首个可用选项为主，部分分支明确指定选项。日期属于该次回放。脚本直接调用游戏逻辑，未操作浏览器。
- **条件复现**有两处额外设置。02 单独插入一名顾问测试选项资格。07–09 共用一份人为构造的胜利地图，以便进入战后结算。其余月份按游戏规则推进。
- **静态核对**追踪剧本初值、事件条件、写入点和界面读数。未穷举所有卡牌顺序、随机结果或结局。脚本断言用于保证回放路径有效，诊断输出展示实际状态，退出码为零不代表没有缺陷。
- 下文源码路径默认相对于 `src/game/`，行号对应检查时版本。优先级按对本局和存档的影响评估。

## 一、人物生死与职务

从 1931 年历史难度出发，在同一份 7 月状态分出四局，分别结算 `deed_success_queipo`、`deed_success_sanjurjo`、`deed_success_franco` 和 `deed_success_zamora`。四条线立即存读档都仍为 `dead`。下列问题出现在后续剧情。对照检查中，`durruti_death` 于 1936 年 11 月后正常移除杜鲁蒂，`reducers/eventReducer.ts:131` 也阻止重新任命。

### 01 · P1　凯波·德·利亚诺死后恢复为国民军将领【流程复现】

1935 年 9 月进入沉浸式开局 `cw_step1_sevilla_trick` 时，`queipoStatus` 仍是 `dead`。选第一个可用选项后变为 `nationalist`。这也会破坏“无人生还”的死亡计数，并可能重新满足拉蒙顾问行动的阵营条件。

- [死亡写入](src/game/action_affairs/propaganda_by_deed.ts#L144)和 `reducers/postReducer.ts:171–177` 已保护死亡状态。[沉浸式开局](src/game/events/civil_war/civil_war_setup.ts#L326)前三个选项在 338、366、391 行写回阵营，只有第四项检查死亡。第 268 行的快速开局已保留死亡。相关读取见 `advisors/ramon_franco.ts:26` 和 `achievementConditions.ts:73–81`。
- **建议**　在进入该节点前判断人物是否在世，改走替代叙事并保留至少一个可选分支。两种开局结束、读档和后续阵营变更都应保持 `dead`。

### 02 · P1　桑胡尔霍死后两度登场，还能被改回在世【流程复现＋条件复现】

1931 年 7 月死亡后，1932 年 8 月 `la_sanjurjada` 仍称他亲自领导事件。1935 年 8 月 `cw_step25_sanjurjo` 又让他出发，默认分支再次死亡。单独在该节点放入顾问拉蒙·佛朗哥后，第二选项可选并写回 `alive`。本局没有自然解锁拉蒙，最后一步仅证明该判断能覆盖死亡。

- [桑胡尔霍事件](src/game/events/la_sanjurjada.ts#L23)第 23–34、54 行还负责启用政变系统。[内战节点](src/game/events/civil_war/civil_war_setup.ts#L1478)第 1482–1509 行只校验顾问，第 1526–1552 行继续叙述结果。`events/civil_war/nationalist_integration.ts:33` 的 `nationalist_franco_alignment` 也固定说他可以指挥，即使快速路线已将其标为死亡。
- **建议**　将危机系统的启用与具体领袖分开。本人不在世时使用继任者或集体称谓，跳过个人命运选择并衔接下一节点。直接删除 1932 年事件会影响后续危机进度。

### 03 · P1　弗朗西斯科·佛朗哥死后仍亲自掌权【流程复现】

1935 年 9 月仍进入 `cw_step27_franco_africa` 和 `cw_step28_franco_result`。文本让死者亲自行动，结算同时得到 `francoStatus = dead` 和 `francoAfricaControl = true`。快速开局也直接写入后一个标志。此处未观察到他重新成为总统或国民军统一领袖。

- [身份和死亡写入](src/game/action_affairs/propaganda_by_deed.ts#L82)第 82–99 行。[内战开局](src/game/events/civil_war/civil_war_setup.ts#L1562)第 270–271、1552–1577、1621、1781 行。`rules/nationalistIntegration.ts:24` 仍正确检查本人阵营。总统链 `events/presidential_election_chain.ts:110–115、642` 用的是拉蒙。
- **建议**　把地区控制权与具体人物任职分开记录，让两种开局共用人物有效性判断。历史叙述可以提及死者，当前行动必须由在世人物或机构承担。

### 04 · P1　萨莫拉死后仍解散议会，阿萨尼亚长期兼任两职【流程复现】

1931 年 7 月死亡后，临时总统正确换成马丁内斯·巴里奥。8 月已弹出 `presidential_election_decision`，早于本局 12 月的 `constitution_1931`。选择弃权后，12 月制宪事件和 1933 年 11 月 `elections_1933` 开头都读到总统和总理同为曼努埃尔·阿萨尼亚。后一个事件依旧点名已故的萨莫拉解散议会。这里关注制宪后长期兼任，1931 年初临时政府的双重头衔另作处理。

- [死亡后继任](src/game/action_affairs/propaganda_by_deed.ts#L329)第 329–343 行将职位空缺复用为弹劾成功。[总统链](src/game/events/presidential_election_chain.ts#L30)第 30–40、579–596、617–626 行只更换总统。[组阁](src/game/events/general_election.tsx#L169)第 169–181、222–228 行按联盟指定总理。`events/elections_1933.ts:55–56` 写死萨莫拉的名字。两职在 `src/components/SidePanel.tsx:534、544` 分别展示。
- **建议**　区分制宪前临时继任、总统缺位和议会弹劾。选举结果与新内阁安装时都校验两职，补入代理总理或重组内阁。解散议会时记录签署者，后续事件读取当时的签署人。历史上阿萨尼亚的[总理任期记录](https://www.congreso.es/es/historico-diputados?_historicodiputados_mvcRenderCommandName=mostrarDetalle&_historicodiputados_nume=56272&p_p_id=historicodiputados&p_p_lifecycle=0&p_p_mode=view&p_p_state=normal)与[总统宣誓记录](https://www.congreso.es/en/web/guest/notas-de-prensa?_notasprensa_mvcPath=detalle&_notasprensa_notaId=37929&p_p_id=notasprensa&p_p_lifecycle=0&p_p_mode=view&p_p_state=normal)可作交接参考。

## 二、议会与总统选举

### 05 · P1　旧议会解散后可以立即罢免总统【流程复现】

1933 年历史开局，`presidential_dissolution_of_cortes` 在 1935 年 12 月第二次解散议会。此时上次大选是 1933 年 11 月，下次排在 1936 年 2 月，`earlyElectionInProgress = true`。当月依然抽到并打出 `impeach_president`，`impeach_president_event` 声称新议会已开会。实测能完成第二轮，总统换成吉尔-罗伯斯，得票 347，另两方为 239、232。

[解散事件](src/game/events/presidential_dissolution.ts#L25)第 25–32 行同时设置提前大选与可弹劾。[卡牌](src/game/government_affairs/impeach_president.ts#L10)第 10–16、23–25 行明确要求新议会，条件却没有核对换届。[《1931 年宪法》第 81 条](https://www.congreso.es/constitucion/ficheros/historicas/cons_1931.pdf#page=19)将第二次解散的必要性审查交给新议会。

**修复**　只有第二次解散后的新议会完成组阁，且萨莫拉仍在任时，才可审查解散令。看守内阁和重新选举期间均不可表决。旧档中未表决的提前弹劾会被清理，已经进入总统选举的存档保留当前步骤，等待组阁完成再继续。

### 06 · P2　不存在的人民阵线与连续重选【流程复现，循环属于设计风险】

从 1933 年开局，按脚本走到 1936 年 2 月。`elections_1936` 宣称两大阵线对决，“特赦优先”承诺提高人民阵线投票率，回放中已成立联盟却只有 `national_front`。第一次最大联盟仅 93/473 席。没有额外行动干预时，`hung_parliament_formation` 中只能再选。历史难度连续 5 个月，普通难度连续 13 个月，分别到 1936 年 7 月和 1937 年 3 月才被内战打断。玩家仍有行动阶段，未证明必然卡死。

**修复前的普通难度对照回放**　两次从 1933 年 11 月开始，随机种子均为 42。按默认选项推进且不额外使用顾问行动，到 1936 年 2 月与 PSOE 的关系为 50，UHP 尚未完成。国民阵线首轮 93 席，此后最高 102 席，连续 13 个月未达 158 席的少数政府门槛。这里包括 1936 年 2 月第一次投票和随后 12 次重选。对照组在 1933 年 11 月和 1934 年 5 月各使用一次马里亚诺的「务实妥协」，1934 年 6 月关系达到 70，选择组建人民阵线。1936 年 2 月人民阵线获 248 席，超过 237 席的多数门槛，当月组阁。

**两条组盟路线已实装**　沿用随机种子 42 和相同竞选选择，普通、历史难度未完成 UHP 的回放均在 1936 年 1 月由各党签约，2 月人民阵线获得 242 席、国民阵线获得 93 席。主动完成 UHP 并促成组盟的普通难度回放中，人民阵线获得 246 席。两组均在首轮完成组阁。见[回放脚本](scripts/audit-game-mechanics.ts)和[两条路线的回归测试](scripts/test-popular-front.ts)。

- [1936 大选](src/game/events/elections_1936.ts#L14)第 14–20、37–43 行写死两大阵线。`crossroads_uprising_alliance` 的组盟路径见 `events/crossroads_uprising_alliance.ts:21–23、59`。[计票](src/game/utils/election.ts#L174)第 174–204 行只承认实际组建的联盟等合格候选。单纯让人民阵线自动参选会抹去玩家此前的组盟选择。
- [少数政府选项](src/game/events/general_election.tsx#L401)第 401–425 行要求严格超过总席位三分之一，禁用提示却固定说“至少 157 席”。473 席实际至少需要 **158 席**。这一处是确定的数字错误。
- **仍可改进**　其他架空路线仍可能反复出现悬峙议会。若要限制重选次数，可以另行设计组阁协商选项。

## 三、战争结束、读档与新游戏

**07–09 共用的测试条件**　1933 年历史开局，1936 年 7 月按历史时间触发内战，快速开局，选择战时外部支持。到 1936 年 12 月，仅在内存中将国民军控制省份转给共和国并移除国民军单位。随后正常月结，进入 `nationalist_surrender` 和战后事件链，选择工人议会共和国、混合经济、只保留无产阶级政党。1937 年 1 月已是 `won` 并完成战后整编。这里验证胜利后的规则，未验证玩家能否自然在该月份取胜。

### 07 · P0　同一场内战在胜利后重新开始【条件复现】

胜利时 `coupProgress = 73.71`，`coupTriggered100 = false`。1937 年 10 月进度到 100，再次弹出 `spanish_civil_war`。确认快速开局后 `civilWarStatus` 从 `won` 回到 `ongoing`，而 `civilWarSetupCompletedAt` 仍为 1936 年 7 月，`postwarSettlement.completedAt` 仍为 1937 年 1 月。旧战后结算与新开局同时存在。

- [历史时间触发](src/game/rules/phaseOrchestrator.ts#L100)第 100–109 行可在进度未满时开战。`rules/republicCrisis.ts:17–23` 和 `rules/policy.ts:115–121` 在和平恢复后继续累计进度。[进度达到 100 的处理](src/game/reducers/postReducer.ts#L200)只校验阈值及一次性标志，未校验这场战争是否已经结束。
- **修复**　按[设计文档第 11.1 节](docs/游戏设计文档.md#L763)，西班牙内战爆发即永久停用政变系统。读取已结束内战的存档时清理残留的开局事件。1936 剧本保留首次开局选择。

### 08 · P1　读档或过一个月，战后解散的组织重新出现【条件复现】

`postwar_veterans_return` 结算后立即做一次内存存读档。另从尚未读档的同一状态直接过一个月。两条路径产生完全相同的异常。

| 组织 | 刚整编 | 立即读档 | 直接跨月 |
| --- | --- | --- | --- |
| PSOE_MILITIA、FIFTH_REGIMENT、POUM_MILITIA | 已解散 | 活动中 | 活动中 |
| MAOC | 已解散 | 已整编 | 已整编 |
| DC（对照） | 已解散 | 已解散 | 已解散 |

[战后事件](src/game/events/postwar_settlement.ts#L187)第 187–225 行明确解散组织。[战时组织激活函数](src/game/organizations.ts#L822)只排除 1936 年以前及尚未开战的状态。`won` 仍能进入，父组织成立即可重写子组织状态。`rules/phaseOrchestrator.ts:131–134` 和 `saveGame.ts:372–376` 都调用该函数。这里已确认组织状态变化，未据此推断兵员也重复增加。

**建议**　仅在战争进行中执行战时成立规则，明确区分“从未成立”和“已经解散”。用同一份状态对照即时读档、次月和连续两次读档，检查组织与对应人员池状态。

### 09 · P1　战后被排除的政党仍控制五个部委【条件复现】

`postwar_party_fates` 的“只保留无产阶级政党”将 ERC、IR 设为 `excluded`。完成全部战后事件后，ERC 仍占劳工、卫生、教育，IR 仍占司法、公共工程。五个是这份内阁的实测数量，其他内阁可能不同。

[选项](src/game/events/postwar_settlement.ts#L175)调用 [excludeParties](src/game/rules/postwarPolitics.ts#L40)。第 43–64 行更新党派状态、组织、联盟，未同步 `ministers`。`rules/cabinet.ts:215–216` 和 `src/components/DomesticPoliticsModal.tsx:110` 仍读取旧任命。

**建议**　党派退出时同步腾空相关席位或指定合格看守人选，再刷新部委权限。若设计允许短暂留任，应显式标明看守身份与期限，并限制政治权限。

### 10 · P2　切换剧本会改写旧局，1931 新局残留战争记录【流程复现】

保留一个 1931 年状态对象，另开 1936，完成开局，返回菜单再开 1931。旧对象的 `wars.spanish_civil_war` 从 `not_started` 变为 `ongoing`。新局也显示 `ongoing`，但 `civilWarStatus = not_started` 且 `activeWar = null`。已确认三个字段矛盾，未观察到仅凭这一点就打开战争界面。它与 07 的复发机制分开计算。

[基础状态](src/game/scenarios/base.ts#L231)经第 435 行、`scenarios/index.ts:179–181` 浅拷贝后共用 `wars`。[结算器](src/game/reducers/postReducer.ts#L46)第 52–60 行原地修改其子字段。**修复**　每局独立创建战争记录，结算时只替换本局记录。五种难度均已验证从 1936 开局事件前、快速开局完成后返回菜单再开 1931，旧局及初始模板均不受影响。

## 四、冷却、成就、顾问与事件前置

### 11 · P1　“军备获取”用一次后一直处于 6 个月冷却【流程复现】

1933 年历史开局，1935 年 10 月使用 `arms_acquisition`，倒计时为 6。到 1936 年 4 月仍为 6，资源为 59，卡牌条件仍为假。

[卡牌](src/game/military_affairs/arms_acquisition.ts#L68)第 68–70 行写入并检查 `arms_acquisition_timer`。`advisors/francisco_ascaso.ts:33` 和 `advisors/jose_peirats.ts:83` 也写该计时器。[月结](src/game/rules/phaseOrchestrator.ts#L255)第 255–287 行遗漏此字段，`saveMigrations.ts:456` 仅读取并规范化。**建议**　加入月结递减，最低为零。为卡牌及两个顾问入口各测试连续六个月，并插入一次读档检查剩余月数。

### 12 · P1　三项成就缺少通往目标等级的正常路径【静态核对】

| 成就 | 必要条件 | 剧本与当前可见的升级入口 |
| --- | --- | --- |
| 自由妇女 `A_MUJERES`、雅典娜热 `A_CULTURAL_REV` | 女性权利达到 4 级 | 1931、1933、1936 分别从 0、2、2 开始。制宪和离婚法升至 2，`health_reform_event` 只允许 2 → 3。未找到 3 → 4 |
| 世界语 `A_ESPERANTO` | 语言政策达到 4 级 | 三剧本分别从 0、1、1 开始。只找到一次性的 `catalonia_autonomy_1932` 增加 1 级，即使后期剧本再次触发也不够 |

[成就条件](src/game/achievementConditions.ts#L58)第 58–67、94 行和[法律等级](src/game/rules/policyDefinitions.ts#L151)第 151–156、176–181 行。入口见 `events/constitution_1931.ts:20、29`、`events/divorce_law_1932.ts:33、48`、`government_affairs/health_reform.ts:70、93`、`events/catalonia_autonomy_1932.ts:15、35`。`scripts/test-health-reform.ts:219` 也注记了 3 级以上的缺口。此结论限于正常剧情，未将外部修改的存档算作可达路径。

**建议**　若目标仍是全面性别平等和世界语，补足相应政治决策与代价。若属于后续版本，先在成就界面标注未开放。回归测试至少用一条从真实剧本出发的合法路径达成，避免只向条件函数传入满级状态。

### 13 · P2　佩斯塔尼亚已离开，仍能花行动点筹备日志判定失败的政党【流程复现＋静态核对】

从 1931 年 `manifesto_of_the_thirty` 选择驱逐会移除佩斯塔尼亚。1933、1936 两个剧本都设置 `treintistasLeft = true`，却沿用包含他的基础顾问池。1936 年已经有工团党，仍能任命他并执行 `prepare_the_party`。本次实测行动点 2 → 1，PRRevS 建党进度 0 → 1。未验证后续能否满足所有门槛并实际建党。

- [驱逐事件](src/game/events/manifesto_thirty.ts#L75)第 75–84 行，`scenarios/base.ts:342`、`scenarios/1933.ts:132`、`scenarios/1936.ts:113、120`。
- [顾问行动](src/game/advisors/angel_pestana.ts#L68)和 `events/formation_of_prrevs.ts:17–31` 没有统一检查离开状态。`journal/prrevs.ts:57、118` 却把本路线进度归零并判定失败，`action_affairs/prrevs_campaigning.ts:58` 也要求未离开。
- **修复**　[顾问资格](src/game/rules/characterAvailability.ts)与[建党路线](src/game/rules/prrevs.ts)现已覆盖开局、任命、读档、筹备、建党与竞选。离开后不可再任用。永久放弃建党只关闭建党路线，暂缓三个月仍可重新讨论。

### 14 · P2　没有举办前提，次年仍出现“留下来的运动员”【流程复现】

1933 年普通难度回放中，1937 年 3 月才开战，4 月出现 `olimpiada_popular_stranded`，称原定 7 月 19 日的赛事因战事中断。事件记录中没有 `olimpiada_popular`。历史难度也在 1936 年 8 月直接出现后续事件。

[主事件](src/game/events/olimpiada_popular.ts#L12)第 12–14、28–41 行要求人民阵线执政、加泰罗尼亚自治、和平且处于 1936 年夏季。[后续事件](src/game/events/olimpiada_popular.ts#L151)第 151–168 行只检查战时状态、已到 1936 年 8 月、开战时间不早于 1936 年 3 月或未知。缺少赛事是否实际筹备、代表团是否已到达及开战最晚时间。

**建议**　记录赛事是否筹备、举行或中断。1936 直接开局可以预置历史上的中断状态，避免简单要求前置事件已播放而漏掉该剧本。`A_OLIMPIADA` 目前以主事件已解决为准，见 `achievementConditions.ts:95`。若成就文案保留“举行”，应区分赛事举行与 CNT 选择是否参加。

## 五、历史核对与合理简化

### H1　1936 剧本开始前已经去世的人物仍在场

- **奥罗本·费尔南德斯**于 1936 年 6 月 28 日去世，见[人物资料](https://orobon.net/valeriano-orobon-fernandez/)及[曼努埃尔·佩雷斯回忆录注 64](https://www.solidaridadobrera.org/ateneo_nacho/libros/Manuel%20Perez%20-%2030%20a%C3%B1os%20de%20lucha.pdf#page=121)。7 月历史剧本仍可任命他并执行 `improve_ugt_relations`，行动点从 2 降为 1。见 `scenarios/base.ts:342`、[顾问定义](src/game/advisors/orobon_fernandez.ts#L5)第 5–26 行。
- **卡尔沃·索特洛**于 1936 年 7 月 13 日遇害，见[西班牙众议院议员档案](https://www.congreso.es/en/historico-diputados?_historicodiputados_mvcRenderCommandName=mostrarDetalle&_historicodiputados_nume=56328&p_p_id=historicodiputados&p_p_lifecycle=0&p_p_mode=view&p_p_state=normal)。[1936 剧本](src/game/scenarios/1936.ts#L14)第 14–16 行已经处于内战中，却继承 `scenarios/base.ts:267` 的 `calvoSoteloStatus = alive`。快速开局后实测依然如此，影响“无人生还”的判定。未看到他在本回放里实际就职。
- **建议**　给直接开局补齐此前已发生的人物变化。对从 1931、1933 延续的分歧路线，保留玩家已改写的结果。像[阿斯卡索在 7 月 20 日去世](https://historia-hispanica.rah.es/biografias/4000-francisco-ascaso-abadia)这类发生在内战开局过程中的事件，应根据玩家是否能改变相关事件另行处理。

### H2　总统候选资格缺少历史限制，计票规则已有简化依据

05 的回放中，1935 年 12 月当选的吉尔-罗伯斯[出生于 1898 年 11 月 22 日](https://www.congreso.es/es/historico-diputados?_historicodiputados_mvcRenderCommandName=mostrarDetalle&_historicodiputados_nume=55226&p_p_id=historicodiputados&p_p_lifecycle=0&p_p_mode=view&p_p_state=normal)，当时 37 岁。[《1931 年宪法》第 69、70 条](https://www.congreso.es/constitucion/ficheros/historicas/cons_1931.pdf#page=19)规定总统年龄须超过 40 岁，并限制军人资格。拉蒙在 1936 年仍有[军事任职记录](https://pares.cultura.gob.es/ParesBusquedas20/catalogo/autoridad/143319)。`events/presidential_election_chain.ts:110–115、481–487、519–526` 没有对应资格筛选。建议将架空候选保留为明确的例外路线，说明资格如何改变，历史路径则按当时有效条件筛选。

[1932 年总统选举法第 16 条](https://www.boe.es/gazeta/dias/1932/07/03/pdfs/GMD-1932-185.pdf#page=3)采用绝对多数及后续复选程序。[游戏设计文档第 9.6 节](docs/游戏设计文档.md#L658)明确采用首轮 627、次轮最高票以及游说额外加权。**这些差异按玩法简化处理，不列作程序错误。** 建议把 940 标为基准票权。`events/presidential_election_chain.ts:39–40` 称现任议员固定 470 人，`utils/election.ts:269–274` 却读取实际议席，本次大选共 473 席，容易产生误解。

### H3　两处可直接改正的时间与措辞

- `src/components/SuperEvent.tsx:71` 写“阿方索十三世退位”。1931 年 4 月他[离开西班牙时没有正式退位](https://elpais.com/diario/1980/01/20/espana/317170812_850215.html)。建议沿用 `events/proclamation_of_the_second_republic.ts:16–17` 的“流亡”。
- `events/postwar_settlement.ts:44–45` 的 `postwar_cabinet_prologue` 固定为“1939 年春”。在 07 的测试中胜利实际发生于 1937 年 1 月。改为使用结算年月，或用“停战后的马德里”。这类文案应随本局日期和在任者变化。

## 六、检查范围和验证结果

| 检查 | 结果 |
| --- | --- |
| 注册表 | 88 个调度入口，209 个可恢复事件，380 个常规选项，38 张卡牌，19 名顾问。调度入口与可恢复事件有重叠，不能相加 |
| 事件结构 | 政治 96、战争 59、CNT 35、新闻 19。独立事件 90、链首 20、中间节点 61、终点 38。37 个系列、17 类标签。未见重复注册 ID。两个零常规选项事件使用自定义交互 |
| 卡牌与动态事件 | 行动 15、政府 17、军事 6。另抽查 79 个动态节点，结构检查不代表每个分支都可从开局到达 |
| 诊断回放 | `node --import tsx scripts/audit-game-mechanics.ts` 完成。包含三剧本、历史与普通难度的指定路线、读档和跨局对照 |
| 类型及联盟检查 | `npm.cmd run lint` 通过。联盟检查覆盖 297 个源文件 |
| 生产构建 | 通过，Vite 提示主包体积超过建议值 |
| 既有测试 | 40 个 `scripts/test-*.ts*` 脚本中 39 个通过，1 个失败 |

唯一失败点为 [scripts/test-health-reform.ts:215](scripts/test-health-reform.ts#L215)。它期待女性权利已达 2 级时离婚法事件条件仍为真，依靠历史记录防重。[当前事件](src/game/events/divorce_law_1932.ts#L30)第 30–34 行明确要求低于 2 级，以避免在 1933、1936 开局重复播放。建议更新断言并保留晚期开局防重测试。这个失败与 12 的满级入口缺失是两个独立问题。

**建议先补的回归检查**　同一人物死亡后经过快速、沉浸两种开局及读档均保持死亡。第二次解散到新议会成立之间禁止审查。胜利结算后的即时读档、下一月以及政变进度达到 100 时均保留战后结果。每项检查同时覆盖状态、可选操作和事件文字。
