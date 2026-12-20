# 2026-12-11 五态创建接手走查记录

接手人按 [HANDOFF.md](../HANDOFF.md) 第 2 步搭了一套与 8081 隔离的最新预览，并用真实浏览器从「对话共创」入口走通主路径。本记录只描述本次实际执行过的动作和看到的界面文字，便于后续接手人复查。

## 环境

| 项 | 值 |
| --- | --- |
| 源码 | 工作树 `C:/Users/19118/.codex/worktrees/235b/EduSkill`，分支 `codex/innoskill-adaptive-creation`，HEAD `593351aa998d089e3ec4ddba139d384f48629b5f` + 未提交改动 |
| 镜像 | 由该工作树构建：`educlaw-server:handoff-20261211`、`educlaw-web:handoff-20261211`（内容与 2026-12-04 构建的同源码镜像一致，BuildKit 命中全部缓存） |
| 栈 | Docker Compose 项目 `educlaw-handoff`：PostgreSQL 17（127.0.0.1:55433）、SeaweedFS、API、Nginx Web（127.0.0.1:8082）、模型镜像服务 |
| 数据 | 独立库 `innoskill_handoff` 与独立卷，不读写 8081 预览的库 |
| 身份 | 合成教师 `handoff-teacher`：本地 Nginx 向 `/api` 注入 `X-User-Id`，`/auth/me` 返回固定用户；未接入 Kong/Zitadel |
| 模型 | 复用 8081 栈已配置的 ECNU 网关凭据（`chat.ecnu.edu.cn/open/api/v1`，模型 `ecnu-max`），通过仅本机使用的 TLS 镜像服务把代码里硬编码的 `https://api.deepseek.com` + `deepseek-flash` 映射到该网关 |

与生产链路的差异只有身份和模型入口两处，页面、API、SSE、数据库、对象存储、Pi 运行均为当前源码镜像。镜像服务和合成身份脚本都在 `C:/Users/19118/AppData/Local/EduSkill/handoff-20261211/`，不属于仓库产物。

## 走查结果

| 步骤 | 界面可核对内容 | 截图 |
| --- | --- | --- |
| 打开创建入口 | 首页保留「新建 Skill / 我的 Skill」、原对话输入框与素材入口，未出现五态按钮墙 | `flow2-00-home.png`、`walk-01-home.png` |
| 模糊目标首轮 | 只输入「我想做一个帮助初二学生整理错题、安排复习的 Skill。」；系统回显目标与对象，追问一个具体问题「错题整理以哪些科目或哪些错题为主？复习安排想覆盖多长的时间范围？」，共创进度 1/5，当前环节「经验与依据」 | `flow2-01-turn1.png`、`walk-02-turn1-vague-goal.png` |
| 教师实践归纳 | 教师描述课堂做法后，系统提示「我整理了几条可能用得上的做法。你可以先看它们的出处，再决定采纳哪一条。」，列出 2 条候选，每条带「出处 · 老师输入」与「采纳 / 搁置 / 其他决定」 | `flow4-02-teacher-practice.png` |
| 候选采纳 | 点「采纳」后该条进入「已处理的做法」，教育策略维度出现该条原文，进度更新为 2/5 | `flow4-03-candidate-adopted.png` |
| 引导详略切换 | 教师说「接下来请简短一点，一次只问最关键的问题。」后，输入框占位文案从「可以先讲一个课堂例子，或添加参考材料…」变为「补充要求、例外或参考材料…」；会话详情 `guidanceStyle` 为 `concise` | `flow4-04-guidance-concise.png` |
| 整理总结 | 点「整理总结」进入确认视图，显示「已整理需求。请检查教学目标、材料和已采纳的做法。」，列出共创要点与待确认候选，并提示「还有 2 条做法待你核对。可以先采纳，也可以按现有内容生成预览。」 | `flow4-05-summary-confirmation.png` |
| 生成预览 | 第一次点「生成预览」只提示「还有候选做法待你决定。继续生成会使用已采纳的做法。」，第二次点「继续生成预览」才生成；生成完成得到 `初二数学错题整理与复习`，可查看全文 | `flow4-06-preview-generated.png`、`flow6-01-preview-panel.png` |
| 保存版本 | 在预览侧栏点「保存为正式版本」，跳转到 Skill 调试页，显示当前版本 v1、版本来源「首次生成」、创建时间 2026-12-11 11:18 | `flow6-02-saved.png` |
| 重开与仓库 | 重新打开草稿仍是已保存态；`我的 Skill` 仓库显示「已创建 1 / 未完成草稿 2」，卡片为 `初二数学错题整理与复习`、最新版本 v1、含自动生成的描述 | `flow7-01-draft-after-save.png`、`flow7-02-repository.png`、`flow7-03-saved-skill.png` |
| 固定版本 Pi Run | 从 Skill 主页点「调试 Skill」，运行页显示「本对话固定使用 v1」；提交任务后模型按 v1 的 Workflow 指出「只给数量、没给题目内容」并要求补充，回复标注「由 v1 生成」 | `flow9-01-debug-view.png`、`flow9-02-run-result.png` |

预览的 SKILL.md 结构与教师输入对应：Instructions 写明适用与跳过条件、采纳规则，Workflow 7 步，Output Format 4 段，Examples 两例，Common Issues 4 条；「每类重做 3 道」「一周后抽查」固定口径写入规则。

走查中的界面全文（逐步骤 innerText）和截图都在 `C:/Users/19118/AppData/Local/EduSkill/handoff-20261211/browser/`，文件名前缀与上表一致（`flow*.txt` / `flow*.png`）。自动化脚本为同目录 `flow4.js`、`flow6.js`、`flow7.js`、`flow9.js`，用 Playwright 驱动本机 Edge，不写入仓库。

## 2026-12-11 四态调整（取消行为态）

产品决定：不再保留「行为态 · 实践」。做法：

- 移除创建首页的「行为归纳」方式卡及其操作提示，创建方式由五种变为四种：对话萃取、材料提炼、改编迁移、专家编写；相关入口判断从数组下标改为按方式名判断，避免再次调整顺序时错位。
- 创建 Harness 提示词改为：只有材料或课堂案例中的可复用做法才列为候选；教师叙述自己平时怎么做时不再归纳成候选。
- 候选采纳机制保留给材料/底稿来源；已有草稿中的历史候选仍可打开和决定。
- 素材菜单移除「课堂音视频 · 进入实录蒸馏工作台，提炼真实行为经验」入口（该路径未做好）。媒体面板与已有媒体任务代码保留，创建首页不再出现该入口，拖入音视频也不再跳转实录蒸馏。

验证（同一 8082 预览，重建镜像后）：

| 场景 | 结果 | 截图/文本 |
| --- | --- | --- |
| 仅描述课堂做法（未上传材料） | 不出现「待你确认的做法」 | `flow10-03-practice-no-candidates.txt` |
| 上传 `material.txt`（校本错题整理材料）并请提炼 | 出现 4 条候选，出处均为 `material.txt` | `flow11-01-material-derived-candidates.txt` |
| 材料候选已列出后再补一句课堂做法 | 不新增候选，只追问「这个做法这次要写进 Skill 里吗？」 | `flow11-02-practice-no-new-candidates.txt` |

同一轮复跑交接稿 53 项定向测试通过，`pnpm check:types` 新增诊断 0；创建方式/引导相关测试 12 项通过。

## 2026-12-12 引导详略按老师自述调整

接手人实测发现：同一会话先说「你好」、再说「我是傻子」或「我是高手」，助手回复几乎一致，引导详略没有区别。

原因与修复：

- 创建 Harness 提示词原先只按任务信息、探索状态和明确偏好调整 `guidanceStyle`，没有把「第一次做/不熟悉」「很熟悉/直接给结论」这类自述当作线索。
- 提示词补充：自述不熟悉时用 guided 并在问题里给可照说的短例子；自述熟悉时用 concise、问题从简且不举例；不评价老师水平，也不复述「傻子」「高手」这类措辞。
- 共享契约新增 `explicitGuidancePreference(texts)`，服务端在分析结果里优先于模型缺省值，避免模型偶发不返回 `guidanceStyle`。新增 6 项单测覆盖新手/老手措辞。

8082 预览实测两轮（同一 API、真实模型）：

| 老师输入 | guidanceStyle | 助手问题 |
| --- | --- | --- |
| 我是傻子 | guided | 「请说说这次想完成的教学任务，比如『帮我把这节古诗词课备成一份含导入、朗读和讨论环节的教案』。」 |
| 我是高手 | concise | 「这次想完成什么教学任务？请说一句想做的内容和交付物。」 |

两轮结果一致；输入框占位文案也随之在「可以先讲一个课堂例子…」与「补充要求、例外或参考材料…」之间切换。

## 2026-12-12 按老师经验分级引导

需求：和熟手交流时可以带技术和专业口径，和不熟悉的老师交流时尽量不用专业名词、给简单可照做的操作。难点是判断经验水平，不能只靠一句自称。

判断规则（共享 `inferGuidanceLevel`，服务端每轮重算并持久化到会话）：

1. 老师明确自述优先：「不太会/第一次做/一步一步/别用术语」→ beginner；「很熟悉/老手/进阶/专业一点」→ expert。后出现的自述覆盖先前判断。
2. 没有自述时看老师自己使用的教育术语：出现 ≥2 个不同术语（如逆向设计、形成性评价、量规、分层任务）→ expert；1 个 → intermediate。
3. 拿不准时用 intermediate：日常语言为主，必要时给术语并解释；不追问老师水平，也不在回复里给老师贴标签。

不同级别的表现：beginner 一次只推进一步、动作具体到可照做、问题里带例子；expert 直接用设计术语和框架，把问题指向关键取舍（预期结果、量规维度、分层依据）。

8082 实测（真实模型，各两轮）：

| 级别 | 老师输入 | 助手回复要点 |
| --- | --- | --- |
| beginner | 「我不太会用这些…一次函数…一步一步告诉我怎么弄」；「就一份复习教案吧，简单点」 | 「一节课 40 分钟，包含知识梳理、两道例题和课末小测」——无专业术语，给可照做的具体安排 |
| expert | 「基于逆向设计…形成性评价量规和分层任务…SKILL.md」；「高一物理，电磁感应单元」 | 「先定预期结果，量规和分层任务才好对齐」，追问是否覆盖自感、涡流等拓展内容——使用设计口径与学科术语 |

输入框占位文案也会按级别切换（beginner：「用日常的话说说课堂情况就行，我来一步步问…」；expert：「直接说任务、约束和想要的方案，我按进阶口径跟进…」）。

## 2026-12-12 经验分级：AI 判断为主，规则只做护栏

设计说明见 [自适应引导深度设计](../design/adaptive-guidance-level.md)。要点：

- 创建 Harness 每轮输出 `guidanceLevel`（附 confidence、taskPresent），提示词给出判断维度与示例。
- 服务端只做护栏：显式指令覆盖；强专家证据（≥2 术语、SOLO/UbD 等强术语、经验表述）提升；低置信切换连续两轮防抖；模型缺省时规则兜底。
- `taskPresent` 修复完整规格被回退成通用追问的问题。

评测（`scripts/eval-guidance-level.mjs`，24 例 × 2 轮，真实模型）：

| 指标 | 结果 |
| --- | --- |
| exactAccuracy | 96% |
| adjacentAccuracy | 100% |
| stability | 92% |
| novice / expert / intermediate / adversarial | 6/6、8/8、5/6、4/4 |

任务识别复测：输入“给初二学生做一份一次函数复习教案，40 分钟……”后记录目标并追问“两道例题怎么安排”，不再出现“你想完成什么教学任务”。

已知偏差：`intermediate-3`（“帮我做一个能批改作文的 Skill”）偏 beginner；一例两轮级别不一致。下一步：扩到 50+ 用例、记录切换指标。引导保持隐式，不加入口或级别展示；老师用自然语言（“简单点/直接上术语”）即可调整。

## 2026-12-19 合并 main 前端更新

按产品要求把 `main` 的最新前端整理进本分支：合并提交 `475e751`（父提交 `3201836` + `afb80cd`），已推送并更新 PR #10。

合并内容：

- **对话输入区（PR #11）**：run/test 输入区采用 main 版本，含清空对话、深度思考开关、紧凑 helper 行与输入安全守卫；免责声明随 PR 带入后按产品要求移除（见下文「前端扁平化与文案调整」）。
- **Agent 工作区与工作流库**：侧栏新增「我的 Agent」「工作流库」，`/agents` 与 `/workflow` 路由可用；Agent 工作区可绑定本仓库 Skill 并发起运行/测试对话；Skill 详情运行页新增「进入 Agent 工作区」。
- **旧 Arena 会话**：选中单侧旧会话时显示 LegacyArenaHistory，不再误报版本绑定失败。
- **保留本线**：四态对话共创（对话/材料/改编/规格）、引导分级、候选采纳、预览保存后进入固定版本调试页（Skill-first）；确认视图文案随 main 改为「确认这位 Agent 的工作方式」。
- **未采用 main 的行为**：main 把无对话的 run/arena 视图改为只读预览、只允许从 Agent 工作区发起对话；本线保留教师从调试页选版本直接新建对话运行。main 的 `resultSession` 结果页恢复与旧会话优先恢复两条导航测试随之移除。

合并中修复的 main 既有问题：Agent 工作区「恢复默认」调用不存在的 `draftFrom`/`emptyDraft`；PR #11 视觉契约仍断言 44px（实际 36px）；Compose 默认 origin 与测试不一致；手工编辑测试未预期 route 新传的 `requestId`；Agent 面板 3 处过期文案；工作流测试 `any` 与 lint。`hashSkill` 取双方语义：包含 bundle 内容、忽略来源字段。

验证（合并工作树）：

| 项 | 结果 |
| --- | --- |
| `pnpm --filter educlaw-web test` | 75 个文件、485 项通过 |
| `pnpm --filter educlaw-server test` | 122 个文件、1487 项通过（66 skipped） |
| `pnpm check:types` | 新增诊断 0 |
| `pnpm lint` | 0 error（1 warning：WorkflowLibrary hook 依赖） |
| `pnpm build` | 通过 |

8082 预览用合并后源码镜像重建并实测（`merge-*.txt/png`）：

- 侧栏显示「新建 Skill / 我的 Agent / 技能库 / 工作流库」，添加素材菜单仍无「课堂音视频」；
- 调试 Skill 运行页出现「返回调试会话」「进入 Agent 工作区」「本对话固定使用 v1」，输入区含深度思考、清空对话、Enter 发送提示（免责声明随后按要求移除）；
- `/agents` 正常打开，已绑定 Skill 并可新建运行/测试对话；
- 四态创建与新手引导仍正常（「用日常的话说说课堂情况就行…」，回答带具体例子，不产生候选）。

### 2026-12-19 前端逐页检查（合并后）

用 Playwright 驱动本机 Edge 对合并后的 8082 预览做了两轮检查（脚本与截图在 `browser/audit/`，展示页 `browser/../demo/index.html`）：

- **12 条路由**：首页、技能库、Skill 主页、版本管理、调试、运行、版本对比、优化、管理设置、我的 Agent、工作流、移动端首页 —— 全部 0 pageerror、0 console error、0 失败请求、0 横向溢出；390×844 无溢出，导航抽屉可开。
- **交互**：添加素材菜单（无课堂音视频）；「我的 Agent」进入 `/agents?agentId=1`，刷新仍在 Agent 工作区；工作流库空态与新建进入画布；版本 Tab、预览对话框（Esc 可关）、对比按钮在仅 1 个版本时禁用并提示「至少需要两个版本才能对比」；调试页「新建对话」进入未绑定会话的运行页（可选版本、可直接运行）；深度思考关→开、清空对话确认框（可取消）、手机号输入安全提示、导出对话框、暗色模式、移动端抽屉进技能库。
- **四态创建闭环**：上传材料 → 4 条候选（出处 material.txt）→ 全部采纳 → 整理总结 → 两步生成预览 → 查看预览 → 保存 → 进入新 Skill `2:2` 的固定版本运行页；全程无控制台错误。
- **修复的回归**：合并时按 main 去掉 `SkillArenaWorkspace` 会导致侧栏「版本对比」失效，已恢复 Skill 级版本对比并改回对应测试断言；侧栏「我的 Agent」改为跳转规范路径 `/agents`，刷新不再丢失 Agent 工作区。
- 说明：仅 1 个版本的 Skill「对比」按钮禁用属预期；技能菜单「版本对比/重命名/从工作区移除」通过侧栏技能项右键菜单打开，非调试页首个「更多操作」（后者是会话菜单：重命名/删除）。

### 2026-12-19 前端扁平化与文案调整（按产品反馈）

产品反馈：① 运行输入区的「AI 生成内容请结合教学实际核实 · 请勿输入学生个人信息」不要再带；② 前端层级太多、层层嵌套，宁可打开新页面。

- **移除免责声明**：删除 run/test 输入区底部的免责声明文案与对应 CSS（输入安全提示与自动脱敏仍保留，但不再常驻提示语）。相关测试改为断言不再出现「请勿输入学生个人信息 / AI 生成内容」。
- **我的 Agent 独立页面**（已被 2026-12-19 深夜「固定左栏 + 主区切换」取代，见下节）：`/agents` 直接渲染 `AgentWorkspacePage`（自带「返回 SkillStudio」顶栏），不再嵌在 Skill 工作台里；侧栏「我的 Agent」是普通跳转，Agent 页面没有全局侧栏，只有 Agent 列表 + 工作区两栏。
- **工作流库独立页面**（已被 2026-12-19 深夜「固定左栏 + 主区切换」取代，见下节）：新增 `WorkflowPage`（`/workflow`）：顶栏「返回 SkillStudio」+ 工作流库列表；新建/继续编辑进入画布，画布内「工作流库」返回列表。侧栏「工作流库」直接跳转 `/workflow`，不再在工作台里嵌库/画布。
- **Skill 页面独立呈现**：技能概览、版本管理、管理设置、版本对比（`view=overview|versions|settings|arena`）不再套全局侧栏，整页只有「返回 Skill 仓库 + Skill 标题/标签页 + 内容」；调试台（`debug|run|optimize`）保留侧栏作为会话与未完成草稿的上下文导航。侧栏隐藏后，版本页返回仓库改用页头「返回 Skill 仓库」。
- 同步更新：`app-routes.test.ts` 路由契约（`/workflow` → `WorkflowPage`、`/agents` → `AgentWorkspacePage`）；两条版本页测试改用「返回 Skill 仓库」回仓库。
- 验证：Web 485 项 + 契约 116 项通过；类型门禁新增 0；lint 0 error；build 通过；8082 合并镜像重建后逐页复核（`browser/flat/`）：首页/技能库/调试台保留侧栏，Agent 与工作流为独立页，Skill 概览/版本/对比为聚焦页，运行页已无免责声明且保留深度思考、清空对话、发送提示；390×844 五个页面均无横向溢出；0 控制台错误、0 失败请求。

### 2026-12-19 全量复核（数据库门禁 + 真实交互）

在扁平化之后把所有能开的门禁与真实链路重跑一遍，发现并修掉以下问题（均已在 8082 预览复核）：

**数据库 / 服务端**

- 打开 `TEST_ADAPTIVE_DATABASE_URL`/`DATABASE_URL`（`innoskill_adaptive_test`）并加 `GENERATION_CHAIN_POSTGRES_TESTS=1`、`HARDENING_POSTGRES_TESTS=1` 后，原先默认跳过的 DB 门禁全部运行。
- **改编迁移到新包失败（真问题）**：新生成 Skill 的快照只有 `originPackageId`（指向自身）、没有 `originSkillId`；合并进来的来源校验要求跨包来源成对出现，导致「从已有版本改编 → 另存为新 Skill」报「Skill 来源不完整，请重新选择」。修：`adaptive-creation-base.ts` 读取底稿时，若 `originPackageId` 是本包且缺 `originSkillId`，用当前包内该 Skill 的行 ID 补齐。预览实测：旧底稿（12-11 无来源字段）与新生成底稿（pkg 3）各改编成功，新包落库 `origin_package_id=3 / origin_skill_id=5`。
- `generation-chain.postgres.test.ts` 启用即红：mock 缺 `checkDbConnection`；`getPackage` 不返回 model 却断言 `saved.model`。已补 mock 并改为核对 `agent_packages.model`。
- 结果：server 126 files passed / 1 skipped（Gemini 外部依赖），1549 passed / 5 skipped。

**真实交互（8082）**

- **单 Skill 新会话被 Agent 策略拦截（真问题）**：main 把 `arena.thread.create` 限制为只允许 `optimize`，run/test/arena 返回 422 `AGENT_REQUIRED`（「请从“我的 Agent”进入对话…」）。合并后导致：保存后运行页发第一条消息失败、调试页「新建对话」失败、A/B「运行版本对比」失败。本线保留 Skill-first，已恢复 run/test/arena 的单 Skill 会话创建；optimize 仍标 `optimizationOnly`；旧 REST/compat 入口仍按 main 退役；Agent 工作区对话照常。`actions.test.ts` 同步改为断言允许创建。
- **老 Skill 创作记录打不开**：草稿多时首屏 100 条全是草稿，已完成记录不在 `sessions` 中 → 点「创作记录」只弹「暂无可用的创作记录」。修：找不到时按 `status:['completed']` 再查一次；新增导航回归测试。1:1 与 3:5 实测都能打开（最近生成 SKILL / 继续优化 / 生成记录 / 优化记录 / 全部对话记录）。
- **版本对比聚焦页没有返回入口**：侧栏隐藏后 `view=arena` 只能靠浏览器后退。修：arena 聚焦页加「返回 Skill 主页 / 版本管理」顶栏；新增导航测试；实测返回 overview 正常。
- **优化保存空改动生成幽灵版本**：模型声称改了但文件只多一个换行时，仍创建 package v4 而 Skill 版本按去空白哈希不变 → 提示「已保存为 Skill v4」但版本页只有 v1–v3。修：`interactive-optimization-service` 保存前比较前后快照的实质差异（trim 后 skillMd/agentMd/rubricMd/bundle），无变化直接报「没有产生实际差异」；新增单测。随后用真实改动复测：生成 v4，版本页 4 行一致。
- **预览环境踩坑（记录）**：重建 server 必须走 `start.ps1` 或先导出模型/密钥环境变量；直接 `docker compose up -d --force-recreate educlaw-server` 会把 env 清空，症状是 `RUN_FAILED`、「请先在个人设置配置 DeepSeek API Key」、个人 Key 保存 500。已在 HANDOFF 风险节记录。
- 其余实测通过：单 Skill 新建对话并回复（自动带 conversation、侧栏最近调试与技能菜单出现）；侧栏技能菜单 → 版本对比 A/B 各自回答；Agent 新建运行对话并回复、刷新保持；工作流新建→校验→整体试跑→回库→重开；版本预览→编辑→保存为新版本→内容对比→回退→仓库卡片；四态创建闭环；两种底稿改编；优化保存；管理设置、导出、删除确认、404、`/legacy` 重定向、暗色（Agent/工作流/Skill 聚焦页）、移动端 390×844 五个页面无横向溢出。
- 预览数据整理：保留 1:1（v1，1 条原始运行会话）与 3:5（v1–v4，v4 当前，1 条运行会话）、2 个 Agent、1 条未完成草稿；工作流库空态；删除测试产生的 `验收测试工作流`、两个改编副本、幽灵 v4、其余草稿与测试会话。清理后逐页复核（`browser/look/`，20 项全过）：草稿一键续写（`view=create&draft=25`）、调试/运行、版本与对比、创作记录、Agent、工作流空态、404、移动端 390×844 均正常，0 控制台错误、0 失败请求、0 横向溢出。

**最终门禁**：`pnpm check`（带 DB 开关）通过 —— type 新增 0、lint 0 error（1 warning：WorkflowLibrary hook 依赖）、scripts 5、server 1549、web 487、契约 116、build 通过；0 控制台错误、0 失败请求。

### 2026-12-19 前端呈现复核（布局 / 深色 / 移动端 / 对比度）

按“尤其前端呈现”的要求，用脚本量测各页面在 1440×900、1280×720、1024×768、390×844 下的实际几何与对比度（脚本 `browser/probe-visual*.js`、`probe-scroll.js`、`probe-bottom.js`、`probe-polish.js`，实拍在 `browser/vis/`）。发现并修复：

- **运行页输入区被挤出视口（最严重）**：`.skill-workspace-root` 的网格隐式行随内容增高到 1049px，而根容器固定 900px 且 `overflow: hidden` —— 运行页 composer 位于 y≈934–1017 被裁掉（桌面端看不到输入框）、侧栏底部用户区同样被裁；调试页也是 1049px 被裁 149px。修：根网格加 `grid-template-rows: minmax(0, 1fr)`，页面高度恒等于视口，运行页 composer 固定底部、消息区内部滚动。实测 1440×900 / 1280×720 / 1024×768 / 390×844 下 composer 底边 868 / 688 / 736 / 812 均在视口内，侧栏用户区可见，运行页内部滚动正常（390 下消息区 652/835 可滚）。
- **版本对比聚焦页残留右侧 46px 收起条**：`.workspace-inspector` 自带 46px 宽，导致顶部返回栏只到 1394px。修：`is-focus-page` 同样隐藏 inspector 并置 `--skill-context-current: 0`；现在顶栏满宽 1440、无右轨，与概览/版本一致，返回主页/版本管理正常。
- **移动端固定导航按钮压住返回按钮**：390 下测到「返回 Skill 仓库」（x18–133）与「返回调试会话」（x20–113）和导航按钮（x10–48）重叠。修：媒体查询给调试页返回按钮右移 44px、运行页工具栏加 56px 左内边距（允许换行）。实测无重叠（返回按钮 x=62 / x=56），运行页工具栏高 85px、composer 仍在视口内（812 ≤ 844）。
- **深色模式根背景仍是亮色**：内容层已是深色，但 `.skill-workspace-root` 背景保持 `#f6f6fb`。修：深色覆盖为 `#0e1016`；实测首页/概览/运行/对比/Agent/工作流各层深色一致，主要文字对比度 7.1–16.8；亮色 5.0–19.3（用近邻背景合成计算，均 ≥ 4.5）。
- **Agent 长页顶栏不吸顶**：Agent 页高约 1267px，滚动后「返回 SkillStudio」与主题切换消失。修：顶栏 sticky + 毛玻璃；滚动 367px 后仍在 top=0 可见。
- 其它呈现核对：浅色/深色均无横向溢出；390 首页/技能库/Skill 页/运行页/Agent/工作流均无横向溢出，首页与技能库导航按钮不与内容重叠；Skill 标签栏在 390 可横向滚动（`overflow-x: auto`，354/470）；Agent 列表、草稿等长标题带省略号；Agent/Workflow 独立页与 Skill 页面统一主色 `#584cff` 与字体栈；预览截图已刷新（`browser/look/`）。

### 2026-12-19 深夜 导航/转场再设计（固定左栏 + 主区切换 + Agent 展示布局）

反馈：「跳转有点太生硬了，不丝滑」「重做 Agent 之类的展示布局」「左侧栏不能动」。据此推翻扁平化阶段的独立页/无侧栏做法，改为**固定左栏 + 主区页面切换**（本节取代上文「独立页面 / 聚焦页无侧栏」相关描述）：

- **左栏固定常驻**：移除 `isSkillFocusPage ? null : 侧栏` 的隐藏逻辑，所有视图（首页/技能库/Skill 概览·版本·设置·调试·运行·对比/Agent/工作流）都在 `/skills` 工作台内切换，左栏 DOM 不重建；`is-focus-page` 只保留隐藏右侧 46px 收起条的作用（不再改单列网格）。
- **同页切换替代整页跳转**：`SkillWorkspaceView` 增加 `agents`、`workflow`；侧栏「我的 Agent / 工作流库」改为 `dispatchWorkspace + replaceSearch(?view=…)`，pathname 不变。`/agents`、`/workflow` 旧地址由 `WorkspaceSectionRedirect` 重定向到 `/skills?view=agents|workflow` 并保留查询参数（`skillId`、`autochat` 等）；刷新 `?view=agents&agentId=…&conversation=…` 仍停在当前 Agent 与对话。`AgentWorkspacePage.tsx`、`WorkflowPage.tsx` 删除。
- **转场**：主区视图切换 `skill-view-in`（240ms 淡入 + 上移 8px）；Skill 标签面板 `skill-fade-in`（200ms，`key={activeView}`）；运行/对比/优化页与 Agent 配置/对话卡淡入；侧栏选中态 160ms 过渡；`prefers-reduced-motion: reduce` 下全部关闭。动效只作用于动画期间，不保留 transform，避免影响主区内的 fixed 弹窗定位。
- **Agent 展示布局重做**：去掉「全局左栏 + Agent 侧栏」套娃。`.agent-workspace-page` 内：`.agent-workspace-panel` 改单列居中（min(1180px,100%)）；`.agent-sidebar` 变顶部标题行（我的 Agent · 数量 · 说明 · 新建 Agent）；`.agent-list` 变横向卡片行（每张 210–300px、选中态主色描边、横向滚动）；`.agent-main` 下置单列，配置卡 960px 居中；DOM/ARIA 类名不变，原 16 项 Agent 测试零改动通过。同时清除上一轮遗留的 `.agent-workspace-embedded` 死样式。
- **工作流**：`WorkflowLibrary` / `WorkflowDemo`（embedded）直接渲染在主区（`skill-main-stage.is-workflow` 内部滚动），库 ↔ 编辑器通过主区 key 切换淡入；画布 566×558、页面高度 900。
- **Agent 入口联动**：运行页「进入 Agent 工作区」改为同页跳到 `?view=agents&skillId=…&autochat=1`（自动建会话，实测 conversation=21）；Agent 卡片「打开 Skill」回同一工作台 Skill 概览。
- **移动端/深色适配**：导航按钮在所有页面显示，调试/运行/概览/对比/Agent（标题让位 58px）/工作流（让位 52px）均不重叠；Agent 卡片 390 下 230px 横滑；Agent/工作流深色画布统一 `#0e1016`。
- **验证**：`probe-shell.js` 20 项（左栏标记全程保留、URL、Agent 布局、打开 Skill、进入 Agent、刷新、重定向）全过；`probe-shell2.js` 1280/390/深色全过；`audit-look.js` 20 项全过；新增 `skill-first-workspace-sections.test.tsx`（2 项：左栏常驻切换、深链进入）与视觉契约（固定左栏/主区动画/Agent 卡片行/旧地址重定向）；实拍 `browser/shell/`、`browser/look/` 已重拍。

### 2026-12-20 正常对话化（左侧会话栏 + 右侧对话）

反馈：「这样对话太难受了，你直接跟别的一样正常的对话形式不行吗，非得一层层推吗，我们本身首页左侧栏就是会话栏设计好，右边是对话不就好了吗，好好打磨好」。据此把三类对话都收敛为「左栏会话 + 右侧纯对话」：

- **创作对话（新建 Skill / 草稿 / 最近生成）**：
  - 去掉「共创进度 / 已完成 x/5 / 当前环节」与 5 步阶段条（`skill-guided-progress`、`skill-interview-steps`），AI 按原有四态/引导逻辑自然追问；右侧不再自动弹出「需求摘要」inspector（创作对话隐藏右侧收起条，`is-creation-chat`）。
  - 「整理总结」不再整页切确认页（创作流程移除 `GuidedConfirmationFrame`）：adaptive 路径在对话内显示「共创要点」卡（`adaptive-conversation-result`）→「生成预览」→ 对话内预览卡 + 预览对话框（有待核对做法时按钮变为「继续生成预览」）→「保存为正式版本」→ 对话内「已保存为正式版本」卡；非 adaptive 的 guided 确认/生成/已保存改为对话内卡片（`skill-chat-card is-confirm / is-generating / is-saved`）。
  - 保存后**不再自动跳运行页**：`applyAdaptiveGuidedDetail` 完成时留在创作对话并刷新仓库；已保存卡提供 打开 Skill 主页 / 继续优化 / 打开 Skill 库 / 创建另一个 Skill；saved 后隐藏候选采纳工具，输入框提示「想再改一改，或直接说下一个想创建的 Skill…」；保存卡不再暴露内部版本 id。
  - 侧栏「最近生成 Skill」与已生成会话改为打开**创作对话**（`openSession` → `view=create`；`activeSkill` 的 completed 回退在 create/home 不生效）；「创作记录」tab 仍保留为记录页；保存卡的「继续优化」进入优化对话（`view=optimize`）。
  - 全流程实测（会话 174 → 新 Skill `7:14 初二错题整理与重做`）：4 轮自然追问 → 整理总结（对话内「共创要点」）→ 生成预览 → 保存（对话内「已保存为正式版本」）→ 打开 Skill 主页；全程同一对话、无整页跳转；`browser/chat/flow2-*`、`flow4-*`。
- **Skill 对话（使用与调试 / 调试 Skill / 侧栏调试会话）**：直接进入对话——有会话开最近一条，无会话直接开新对话；不再经过「调试工作区」列表页。旧 `?view=debug&skill=…` 地址映射为 `view=run` 并自动打开最近一条会话；运行页左上由「返回调试会话」改为「返回 Skill 主页」。`SkillDebugWorkspace` 不再被路由使用（组件暂留）。
- **Agent 对话**：管理页（卡片 + 配置）与对话页分离——管理页 `对话 (N)` 直接进入对话（有会话开最近一条，没有则新建）；对话页只有顶栏（`Agent 配置` / `Agent 对话 · 名称` / `新建对话`）+ 对话与输入区，无卡片、无 tab、无内嵌对话历史列。侧栏新增「Agent 对话」列最近 8 条 Agent 会话（标题 + Agent 名），点击直达对话并高亮；`我的 Agent` 回管理、`Agent 配置` 回配置；对话页 `:has(.is-chat-only)` 固定视口高度内部滚动。
- **侧栏 = 会话栏**：最近生成 Skill（→创作对话）、未完成草稿、最近调试 Skill（当前 Skill 的会话）、Agent 对话；管理入口（新建 Skill / 我的 Agent / 技能库 / 工作流库）保留在上方。
- **URL/状态修复**：离开 Agent/Skill 对话清理另一类参数（`agentId`/`skillId`/`autochat`；非 `run` 清 `conversation`）；Skill 会话参数同步跳过 agents/workflow 视图；Agent 页 `replaceState` 切换会话后侧栏高亮优先用最新 URL 快照（修复新建对话后高亮滞后）；`openRecentDebugSkill` 先加载会话再激活 Skill（避免激活触发 expanded key 同步中断加载）；加载失败回退到该 Skill 主页。
- **预览数据整理**：3 个 Skill（`1:1`、`3:5`、今日新生成 `7:14 初二错题整理与重做` v1）、3 个 Agent（新 Skill 自动带 1 个 Agent）、1 条待确认草稿（`25`，打开即见对话内「共创要点」）、3 条创作会话（`1`/`167`/`174`）、Skill 会话 `1`/`18`、优化会话 `20`、Agent 对话 `25`（已用真实问答生成）；清空探测中产生的空 Agent 会话（21–24、26–28）。
- **测试与验证**：Web **493** 项（新增 Agent chat-only 测试、侧栏 Agent 会话测试、chat-first 视觉契约；更新 debug/历史/进度 UI 相关测试）；`probe-final-chat2.js` 13 项全过；`probe-chat2.js`（1280/390/深色）全过；`probe-create-flow2/4.js` 全流程通过；`capture-final.js` 移动端/深色实拍通过；0 控制台错误、0 失败请求。实拍：`browser/final/`、`browser/chat/`。

### 2026-12-20 界面简化补记：Agent 对话页只留「我的 Agent / 名称 / 新建对话」

反馈原话：「Agent 配置 / Agent 对话 / 初二数学错题整理与复习 / 新建对话 / 本对话绑定 · 初二数学错题整理与复习 · 1 个 Skills 这种地方都太乱了，不简洁，需要一些内容，但是不要这么弄」。据此把 Agent 对话页顶栏与绑定详情彻底收干净：

- 顶栏只留三样：**← 我的 Agent**（回管理页，配置与绑定都在那里）、**Agent 名称**、**新建对话**；去掉「Agent 配置」「Agent 对话」两个重复标签与 eyebrow。
- 删除「本对话绑定 · 名称 · N 个 Skills」整个折叠块（含模型说明、每个 Skill 的固定版本、Agent 指令、查看 Skill 资产链接）；Agent 对话页只显示对话与输入框。Skill 快照/历史固定版本仍参与运行（`AgentConversation` 继续解析 `agentExecution` 或拉取旧版本），只是不再展示；「查看 Skill」入口保留在 Agent 配置页的绑定列表里。
- 测试同步：`agent-workspace-panel.test.tsx` 改为断言顶栏只有三样、无绑定块，并用运行区 mock 的 `data-md` 校验持久化 Skill 快照/旧版本内容仍传入；新增「从配置绑定列表打开原 Skill」测试；Web **494** 项通过。
- 实拍：`browser/final/08-agent-chat.png`、`09-agent-chat-from-sidebar.png`、`simp-agent-chat.png`；`probe-final-chat2` 13/13。

### 2026-12-20 对话操作重做（发送箭头 / 编辑 / 重新生成）

反馈：「输入框的箭头也没有，而且，你这个编辑啥的在对话里也太大了吧，这去哪搞得啊，太丑了设计的，以及这个重新生成，好好设计好，全部解决好这类的问题好好仔细检查」。逐项查了运行页、Agent 对话、创建对话、优化页的按钮与输入框：

- **发送箭头（根因两条）**：① 运行/Agent/优化输入框在空输入时把发送按钮画成「浅灰底 + 灰箭头 + Agent 页再叠 0.48 透明度」，几乎看不见；现在空输入也保持「浅主色底 + 主色箭头、opacity 1」，有内容时是「主色底 + 白箭头」。② 创作对话去掉快捷键提示后，发送箭头掉到了纸夹旁边（x≈490）；现在附件固定左侧，整理总结与发送箭头靠右（x≈1193）。优化输入框补了 `aria-label/title="发送优化要求"`。深色下同样是深色底 + 亮主色箭头。
- **编辑（根因）**：Agent 管理页的通用按钮样式 `.agent-workspace-panel button`（白底、边框、`padding: 8px 14px`、13px）漏进了 Agent 对话页内的 Skill 对话组件，把「编辑」放大成 75×39 的白按钮，也把「重新生成」放大成 102×39。现在通用样式全部收口到 `.agent-workspace-panel:not(.is-chat-only)`，对话页沿用 Skill 对话自己的紧凑样式；同时把「编辑」做成 50×22、11.5px 的小字按钮，桌面端悬停/聚焦用户消息才淡入，触屏常显。
- **重新生成 / 改进这条回答**：Run 与 Agent 统一为 26px 高的小号文字按钮（12px + 13px 图标、透明底、圆角 7px，悬停浅底/深字），不再是大白按钮；Agent 对话里只保留它支持的「重新生成」。
- **同类问题一并检查**：① 运行页顶栏「返回 Skill 主页 / 进入 Agent 工作区」统一为 32px 同款文字按钮（之前后者没类名、显示为 127×24 的裸按钮），版本下拉 30px 靠右；② 「深度思考 / 清空对话」从 36px 描边盒收成 30px 无边框小按钮；③ 创作「整理总结」改浅主色 chip；④ Agent 对话错误态「重试」按钮、加载态内边距补齐；⑤ 删除已失效的绑定详情 CSS；⑥ 优化页开场句「我已读取当前 v4」改「我已读取当前 Skill」。
- **防回退**：`workspace-visual-contract.test.ts` 新增「chat actions compact & send arrow visible」契约（空态箭头配色、创作箭头靠右、编辑 hover 显示、答案按钮 12px/26px、Agent 通用样式隔离、顶栏按钮规格），Web **495** 项通过。
- **验证**：`probe-actions2` 与 `probe-layout3`/`probe-toolbar`/`probe-dark4`（1440/390/深色实测坐标与配色）；`capture-actions`（含悬停编辑与已输入状态）；`probe-final-chat2` 13/13；0 控制台错误、0 失败请求。

### 2026-12-20 Agent 界面与输入框重做（提交在底部、去掉删除会话）

反馈：「太丑了你这记得，这个至少提交在下面也行啊，而且不要什么删除会话，好好仿照人家被人的 agent 界面高啊，这么多人做这些东西，这个输入框打磨好」。据此重做对话输入区与 Agent 页面，并删掉所有“删除会话/清空对话”入口：

- **输入框（Skill 对话、Agent 对话、优化、创作四处统一）**：改成 22px 圆角卡片 + 柔和阴影/聚焦环；多行输入在上（14px、自动长高 `field-sizing: content`、48px 起）；动作栏在下——左侧「深度思考」小胶囊，右侧 **38px 圆形发送箭头**（有内容：主色底白箭头+主色投影；空输入：浅主色底+主色箭头、opacity 1，仍然清楚可见；生成中换成同尺寸圆形停止键）。提交按钮就在输入框右下角，不再挤在文本行中间。创作输入框同样是 22px 圆角卡片：附件圆形按钮在左，「整理总结」胶囊与圆形发送在右；优化输入框同款（发送按钮 `aria-label="发送优化要求"`）。
- **Agent 对话页**：顶栏标题居中（`← 我的 Agent` 幽灵按钮 / Agent 名称 / 浅主色「新建对话」）；对话列收窄到 840px 居中；助手头像改 30px 圆形浅主色底、用户气泡 20px/6px 圆角、正文 15px/1.75；空对话显示「你好，我是 {Agent 名称}」+「直接说说你的教学任务，我来帮你完成。」；「编辑 / 重新生成」保持小号（50×22 / 81×26）。
- **不再有“删除会话/清空对话”**：删除运行页的「清空对话」按钮与确认弹窗（含 `clearConversation`/`Trash2` 相关状态）；删除 `SkillConversationList` 的「删除」菜单项与「删除这条对话？」弹窗；删除侧栏草稿的「删除」菜单项与删除确认；移除 `onConversationDelete`/`onDeleteDraft` 属性与 `deleteConversation`/`deleteSession` 流程；侧栏会话菜单只剩「重命名」。**保留** Skill 本身的删除/从工作区移除（管理设置、技能库批量管理），这不属于会话。
- **侧栏会话区**：当前 Skill 面板去掉重复的「当前 Skill」标题与名称，直接显示会话列表；「新建对话」移到列表顶部，更像常见 Agent 侧栏；草稿/会话菜单只留「重命名」。
- **测试同步**：更新空态/视觉契约/侧栏契约测试（新增“无删除会话、无清空对话”断言、输入框布局与圆形发送规格、Agent 空态与居中顶栏、用户气泡/头像），Web **495** 项通过；type 新增 0；lint 0 error；build 通过。
- **验证**：`probe-agentui` / `probe-agentui2`（1440、390、深色实测：Agent 顶栏 57px、标题居中；输入框 776×108、圆角 22、发送 38px 圆形位于右下角 x=1179,y=825；空态/输入态配色；390 无横向溢出；深色输入框为深色卡片）；`probe-final-chat2` 13/13；`capture-*` 重拍；0 控制台错误、0 失败请求。预览数据保留用户两条真实对话（1:1 与 7:14），清掉了探测产生的空“优化”会话。

### 2026-12-20 界面简化（去掉说明与 v4 之类的噪音）

反馈：「目前好很多了，再好好调整一下，不要让写说明 v4 之类的这些，该简洁的要简洁起来界面，不要太乱太复杂，处理好，好好认真的打磨好」。据此做了一轮减法和文案收敛（标签与按钮名称有调整，取代上节中的旧称）：

- **运行 / Skill 对话**：去掉「能力边界：仅围绕当前教学能力与已提供材料辅助生成…」长说明、空态里的通用示例任务（与多数 Skill 不匹配）、「本对话固定使用 vN」「本对话保留创建时的固定版本」「由 vN 生成」、输入框「Enter 发送 · Shift + Enter 换行」提示；版本选择器只在可用版本多于 1 个的新对话里出现（去掉「调试版本」标签，改用 `aria-label`）；空态只留「开始使用这个 Skill / 输入一个教学任务，看看它如何完成。」（测试态同样一句话）。
- **Skill 主页头部**：只留返回 + 名称 + 描述 + 标签页；去掉「我的 Skill /」面包屑、「当前使用 vN」、「最近更新于 …」；标签页由「Skill 内容 / 版本管理 / 创作记录 / 使用与调试 / 管理设置」简化为 **内容 / 版本 / 记录 / 使用 / 设置**。
- **概览（内容）**：去掉与「使用」重复的「调试 Skill」按钮（`onDebug` 仍保留在 props 以兼容）；没有额外文件时不再渲染目录树（空占位目录 references/、assets/、scripts/ 不再出现）；多文件时仍显示目录与文件。
- **版本管理**：去掉「SKILL 生命周期」小标题、说明句「回退会创建新版本，已有内容和历史记录都不会被覆盖。」、每行的「基于 vX … / 最新创建」副标题；每行保留 vN、来源短标签（对话优化/版本回退/手动编辑/首次生成）、当前使用、日期、预览/对比/回退/废弃。
- **版本对比**：去掉说明副标题「输入同一个任务，直观比较两个版本的回答效果」；顶栏「版本管理」改为「版本」。
- **技能库**：去掉「管理你的教学 Skill」「Skill 是 Agent 的能力来源…」、卡片上的「已创建」「最新版本 vN」徽标与卡的默认占位描述；主按钮由「创建 Agent」改为「新建 Skill」（卡片保留名称、描述、更新日期、进入主页；刷新校验改用卡片 `data-latest-version`，不新增可见信息）。
- **我的 Agent**：去掉侧栏说明「把可复用的 Skill 组合成专属教学助手」、「AGENT 工作区」小标题、绑定版本长说明「每个 Skill 固定到明确版本…」、页脚说明「新对话固定当前指令、模型与 Skill 版本。」、已绑定 Skill 的重复描述与「刷新版本」按钮、空列表说明；绑定版本下拉由 vN 改为「当前版本 / 历史版本 N」；待添加列表只显示「当前版本」；「打开 Skill ↗」改为「查看 Skill」；Agent 对话隐藏「本对话绑定…」详情块（CSS）。
- **工作流库**：去掉说明句、空态说明句、卡片上的 vN 徽标；空态只留标题 + 新建按钮。
- **左栏**：「最近生成 Skill / 最近调试 Skill」缩短为「最近生成 / 最近调试」。
- **创建对话**：保存卡收为两个入口（打开 Skill 主页 / 继续优化），已保存标题改「已保存」；去掉确认/生成/已保存卡里的多余说明句与「开始对话」按钮；「共创要点」中内容相同的条目只显示一次（草稿 25 只显示一条「教育目标」）；引导语改为「可以继续补充；整理好后点「整理总结」。」；空态去掉说明段与「精选教学场景」标签；创建 composer 同样去掉快捷键提示。
- **测试同步**：更新受文案/标签影响的 12 处断言（标签页、版本徽标、说明句、调试按钮等），卡片刷新校验改用 `data-latest-version`；新增/保留 chat-first 契约测试。Web **493** 项通过；type 新增 0；lint 0 error；build 通过。
- **验证**：`probe-final-chat2.js` 13/13；`capture-final.js`（390/深色）与 `capture-simplified.js`（简化后的概览/版本/对比/运行/Agent）实拍；0 控制台错误、0 失败请求。预览数据：3 Skill、3 Agent、1 条待确认草稿、2 条 Agent 对话（含用户自测「你好」会话）、1 条优化对话。

## 同步核对

- 交接稿两组定向测试复跑通过：后端 22 项、前端 31 项，合计 53 项，与交接稿一致。
- 另用本次预览的 PostgreSQL 17 建独立库 `innoskill_adaptive_test`，跑通了默认跳过的数据库门禁套件 `adaptive-creation-service.integration.test.ts`：35 项全部通过。实测需要同时设置 `TEST_ADAPTIVE_DATABASE_URL` 与 `DATABASE_URL`（同值），只设前者会在 `initDbSchema` 阶段连到默认 5432 失败；交接稿里只写了前者，后续按此补全环境变量。
- `pnpm check:types` 接手时为**红**：新增 1 条诊断 `GuidedSkillCreationPanel.tsx(2339): Property 'hasPreview' does not exist`。原因是 panel 的 `adaptive` 属性类型漏了 `hasPreview`，而调用方也未传。已补 `hasPreview?: boolean` 并在 `AdaptiveSkillCreationEntry` 传入 `Boolean(preview)`；复跑后 `addedDiagnostics: 0`，相关前端单测（4 个文件 71 项）仍通过。这是本次对源码的唯一改动（2 行）。
- 未跑全量 `pnpm test`、`pnpm build`、lint，也未在真实网关/正式环境复核。

## 需要后续处理的差异

1. **模型入口硬编码**：`educlaw-server/src/services/personal-key.ts` 把 `providerBaseUrl`/`providerModel` 固定为 `https://api.deepseek.com` 与 `deepseek-flash`，而部署环境用 `LLM_BASE_URL`/`LLM_MODEL` 指向 ECNU 网关。个人 Key 流程在该部署下会 401。本次用本地 TLS 镜像服务绕过，生产需决定是改配置读取还是要求 DeepSeek 官方 Key。
2. **重复候选**：同一教师做法在后续分析中被再次提出（「如果同一知识点错两次，就再加练一组」与「同一知识点错两次时，追加一组同类练习」），需要教师二次决定，候选去重值得补。
3. **两段式预览**：点一次「生成预览」只提示候选未核对，需再点「继续生成预览」；符合「先提醒再采纳」的设计，但按钮文案切换依赖候选状态，验收时要区分这两种点击。
4. **未跟踪源码仍是构建硬依赖**：`GuidedConversationFrame.tsx` 未纳入 git，只转交 `git diff` 会得到不可编译的工作树。

## 打开与停止

- 预览地址：<http://127.0.0.1:8082/skills>（仅本机，合成教师身份，勿对外暴露）。
- 启动：`& C:\Users\19118\AppData\Local\EduSkill\handoff-20261211\start.ps1`（会从 8081 栈读取模型与内部 token 到进程环境，不落盘）。
- 停止：`docker compose -p educlaw-handoff -f C:\Users\19118\AppData\Local\EduSkill\handoff-20261211\compose.yml down`。
- 注意：API 容器重建后需 `docker restart educlaw-handoff-educlaw-web-1`，Nginx 在启动时解析上游地址。
