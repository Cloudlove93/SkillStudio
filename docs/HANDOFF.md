# EduSkill 仓库交接稿

核对日期 2026-12-11。面向接手开发的 AI 或工程师。

EduSkill 是教育 Skill 的工作台。教师把教学目标、经验、材料或已有 Skill 整理成可复用的版本，在同一工作台运行、测试、比较和优化。EduClaw Arena 是工程和部署中的旧命名，InnoSkill 指本轮自适应创建工作。

## 先确认你拿到的是哪份代码

| 位置 | 已核对状态 |
| --- | --- |
| 本次交接工作树 | `C:/Users/19118/.codex/worktrees/235b/EduSkill`，分支 `codex/innoskill-adaptive-creation`，HEAD `593351aa998d089e3ec4ddba139d384f48629b5f` |
| 当前未提交工作 | 写本稿前有 35 个已跟踪文件改动，以及两个未跟踪源码文件。共创界面融合、按当轮情况调节引导、保留教师手稿的局部更新、部署接线及验收增补都在工作树里 |
| 两个未跟踪源码文件 | [GuidedConversationFrame.tsx](../educlaw-web/src/components/skill-workspace/GuidedConversationFrame.tsx)、[adaptive-creation-harness.test.ts](../educlaw-server/src/harness/adaptive-creation-harness.test.ts) |
| 原 Arena 维护线 | [Cloudlove93/EduClaw-arena 的 feat/pi-harness-skill-run-test](https://github.com/Cloudlove93/EduClaw-arena/tree/feat/pi-harness-skill-run-test)，2026-12-11 查询远端为 `d94086d47113c8379bcdfba40d22f3699be6a296` |
| 共同基线 | 双方都包含用户此前确认的 `0f79223`。本地较早的 `6db224b` 是另一工作树 `codex/pi-core-review-fixes` 的 HEAD |
| 当前工作树的 Git 配置 | 当前 `origin` 指向 `Cloudlove93/SkillStudio`，其远端分支列表没有上述 Arena 维护分支，也没有本地五态分支。该维护分支的实际远端已通过 Arena 的 URL 单独核对 |
| 当前本地预览 | `http://127.0.0.1:8081` 是仍在运行的 `educlaw-preview`，Web 镜像为 `educlaw-web:personal-key`，API 镜像为 `educlaw-server:personal-deepseek`。这套服务早于最新五态工作树 |

同一台机器交接时，直接打开上表中的工作树。跨机器交接时，需要一起转交本地分支的提交、已跟踪文件的差异、两个未跟踪源码文件和这份交接稿。仅克隆远端只能拿到远端已有的历史。

开始接手前从工作树根目录核对以下输出。检查远端时使用仓库全名，避免把旧的远程跟踪引用当成最新维护线。

```text
git status --short --branch
git rev-parse HEAD
git log --oneline 0f79223..HEAD
git diff --stat HEAD
git ls-files --others --exclude-standard
git ls-remote --heads https://github.com/Cloudlove93/EduClaw-arena.git feat/pi-harness-skill-run-test
```

双方从 `0f79223` 后分别开发。Arena 维护线新增了 Creator 提示词及产物文件生成、转换提取、默认 Pi Bundle Creator 和生成／优化修复。按文件名比较，维护线改动与当前本地改动有 10 个重叠路径，包括 `guided-creation-service.ts`、`GuidedSkillCreationPanel.tsx`、`SkillFirstWorkspace.tsx`、`package-service.ts` 和 `docker-compose.yml`。若后续目标是交给 Arena 维护线，在单独集成工作树做三方比较并核对行为，保全当前工作树和维护端新增能力。这里记录的是同名改动，实际冲突以合流为准。

## 整个仓库怎么找

| 模块 | 入口与职责 |
| --- | --- |
| Web 工作台 | [App.tsx](../educlaw-web/src/App.tsx) 注册受登录保护的 `/skills`，主入口是 [SkillFirstWorkspace.tsx](../educlaw-web/src/pages/SkillFirstWorkspace.tsx)。`components/skill-workspace/` 负责创建、版本、运行和优化界面，`components/arena/` 提供对比和会话界面。[lite-api.ts](../educlaw-web/src/api/lite-api.ts) 封装工作台请求 |
| API 与兼容层 | [index.ts](../educlaw-server/src/index.ts) 是 Express 入口，[routes/index.ts](../educlaw-server/src/routes/index.ts) 挂载 `/api` 路由，[compat.ts](../educlaw-server/src/routes/compat.ts) 提供兼容入口及已退役路由响应。请求、鉴权和流式响应问题先对照实际路由 |
| Skill、包、版本 | [package-service.ts](../educlaw-server/src/services/package-service.ts) 管包与包版本，[skill-version-service.ts](../educlaw-server/src/services/skill-version-service.ts) 管 Skill 版本。教学规则主体是带 YAML frontmatter 的 `SKILL.md`，包还可含资源、引用文件及多个 Skill。运行、测试、优化和导出都要核对实际绑定的版本 |
| Pi Run/Test 与 Arena | [arena-service.ts](../educlaw-server/src/services/arena-service.ts)、[arena-run-service.ts](../educlaw-server/src/services/arena-run-service.ts) 与 [pi-run-coordinator.ts](../educlaw-server/src/harness/pi-run-coordinator.ts) 负责运行协调、版本绑定、事件、取消和恢复。[pi-provider-runtime.ts](../educlaw-server/src/harness/pi-provider-runtime.ts) 对接 Pi 提供方。Pi SDK 在当前工作树锁定为 `1.1.0` |
| 优化与评测 | [answer-skill-optimization-service.ts](../educlaw-server/src/services/answer-skill-optimization-service.ts) 是从已有回答进入 Skill 优化的入口。另有 [interactive-optimization-service.ts](../educlaw-server/src/services/interactive-optimization-service.ts) 和 [optimization-service.ts](../educlaw-server/src/services/optimization-service.ts)。以原回答、当时使用的版本、改动和新版本串起追溯 |
| 共享契约与运行适配 | [educlaw-shared](../educlaw-shared) 放前后端共享类型、协议和校验。类型改动后先重新构建共享包。[openagent](../openagent) 是仍被 Web 引用的工作区包，判断现行调用时从注册路由和调用处追踪 |
| 持久化与对象存储 | PostgreSQL 承载包、版本、对话、运行记录和创建草稿。以 [db-schema.ts](../educlaw-server/src/services/db-schema.ts) 与 [init-db.ts](../educlaw-server/src/scripts/init-db.ts) 为准。[DATABASE.md](DATABASE.md) 提供实体背景。对象存储使用 S3 协议，主 Compose 当前配 SeaweedFS |
| 登录与模型凭证 | [auth-service](../auth-service/README.md) 是单独的 pnpm workspace，包含 Zitadel、Kong、登录 API 和前端。Kong 验证身份后向应用传递用户头，[auth.ts](../educlaw-server/src/middleware/auth.ts) 建立请求用户上下文。个人 DeepSeek 配置从 [PersonalKeyDialog.tsx](../educlaw-web/src/components/settings/PersonalKeyDialog.tsx) 和 [personal-key.ts](../educlaw-server/src/services/personal-key.ts) 追踪 |
| PDF 与既有音视频管线 | [python/adaptive_pdf](../python/adaptive_pdf/README.md) 提供创建用 Docling 和 RapidOCR。[`python/media_worker`](../python/media_worker) 与 [媒体操作手册](2026-08-23-multimodal-skill-pack-operations-runbook.md) 对应既有音视频证据和任务管线，属于另一条产品路径 |

[平台功能地图](EDUSKILL_PLATFORM_OVERVIEW.md) 适合了解产品全景，[Pi 与历史验收](acceptance/2026-10-16-pi-core-stage1.md) 和 [可恢复运行验收](acceptance/2026-10-16-resumable-skill-runs.md) 提供原有运行链证据。活跃代码、锁文件和当前 Compose 优先于较早的项目介绍和 [部署文档](DEPLOY.md) 中的路径及版本示例。

## 当前主任务是把五态融入原对话共创

> 2026-12-11 产品决定：取消「行为态 · 实践」（不再从教师实践叙述归纳候选，也不提供行为归纳入口）；保留对话萃取、材料提炼、改编迁移、专家编写四个明确能力，候选采纳机制保留给材料/底稿来源。下文五态表保留历史，行为态一行已标注停用。

老师打开原来的创建入口，继续用自然语言说明任务、带入材料或选择底稿。系统在同一对话中判断所需处理能力，回显理解，遇到会改变交付物、底稿或执行口径的缺口时问一个具体问题。补齐后一起整理和预览，正式保存由老师确认。五态可以在一轮交互里并存。页面保留原有的对话共创、七维度和底部进度。默认视图只呈现当轮有用的追问、候选和操作。

| 输入线索 | 创建 Harness 的处理 | 老师的决定 |
| --- | --- | --- |
| 认知态 · 头脑 | 对话萃取。沿用 Guided Education V3 的七维度，保留老师原话，推断下一项需要澄清的内容 | 回答、补充、纠正或撤回 |
| 行为态 · 实践（2026-12-11 停用） | 不再从课堂观察、实践叙述归纳候选，也不提供行为归纳入口；教师明确说出的执行要求仍按 observations 记录 | — |
| 材料态 · 文档 | 文本、DOCX 和 PDF 提炼。DOCX 复用 Mammoth。PDF 复用 Docling 和 RapidOCR，保留段落、表格、数字和原文位置。长材料按需读取相关原文 | 核对材料引用及提炼出的做法 |
| 结构态 · 现有 Skill | 复用仓库版本或解析 ZIP，绑定底稿版本、文件授权和差异。改编以原文片段定位，按需进行逐文件三方合并 | 指定具体底稿、授权可修改文件、处理实际冲突、核对预览 |
| 规格态 · 明确需求或手稿 | 直接承接规格或 SKILL.md 手稿。更新明确要求时局部修订原稿，保留其余手写内容 | 核对交付规格与必要的修改，再决定保存 |

七维度是教育目标、对象与情境、输入与依据、教育策略、行动与调整、边界与责任、完成与证据。它们用于理解和呈现进度。实际会影响执行的未决问题仍由老师明确，普通缺项可以留在草稿里继续共创。

对话可从任务资料和当轮表述判断引导详略。目标尚在探索时用课堂语言、必要时给一个例子，规格齐备时简明核对。老师可以直接要求详细带领或简短推进。同一位老师可以在同一会话切换。用户已明确取消五态创建中的音视频确认环节，已有媒体任务继续走其独立路径。

实现链路如下。

1. [SkillCreationHome.tsx](../educlaw-web/src/components/skill-workspace/SkillCreationHome.tsx)、[GuidedConversationFrame.tsx](../educlaw-web/src/components/skill-workspace/GuidedConversationFrame.tsx)、[GuidedSkillCreationPanel.tsx](../educlaw-web/src/components/skill-workspace/GuidedSkillCreationPanel.tsx) 和 [AdaptiveSkillCreationEntry.tsx](../educlaw-web/src/components/skill-workspace/AdaptiveSkillCreationEntry.tsx) 共用现有工作台交互。功能开关由服务端能力响应决定。
2. 自适应动作从 `POST /api` 的 `creation.adaptive` 进入 [adaptive-creation-action.ts](../educlaw-server/src/routes/adaptive-creation-action.ts)，既有共创动作和 SSE 经过 [guided-creation-actions.ts](../educlaw-server/src/routes/guided-creation-actions.ts)。PDF 和 ZIP 上传走 [adaptive-materials.ts](../educlaw-server/src/routes/adaptive-materials.ts)。
3. [adaptive-creation-harness.ts](../educlaw-server/src/harness/adaptive-creation-harness.ts) 负责判断、取证、生成与审校。[adaptive-creation-service.ts](../educlaw-server/src/services/adaptive-creation-service.ts) 和 [guided-creation-service.ts](../educlaw-server/src/services/guided-creation-service.ts) 管草稿、老师决定、预览修订与正式保存。[adaptive-creation.ts](../educlaw-shared/src/adaptive-creation.ts) 是共享契约。
4. 保持创建 Harness 与 Pi Run/Test 的职责边界。候选来源、老师采纳、授权文件、草稿修订与预览哈希在创建侧核验。运行侧沿用固定版本、取消和恢复契约。已有 Skill 的选择行为以 [skill-auto-selection.ts](../educlaw-server/src/services/skill-auto-selection.ts) 和现行回归为准。

[五态补充设计与实样记录](research/adaptive-creation-v21-followup.md) 有逐条设计和回归证据。

## 启动与验证

本机核对的开发工具是 Node `24.14.0`、pnpm `10.33.0`。仓库 API 和 Web 镜像走各自 Dockerfile，API Dockerfile 使用 Node 22。使用锁文件安装依赖。以下命令用于新工作区或已有隔离开发配置。

```sh
pnpm install --frozen-lockfile
pnpm run build:shared
pnpm --filter educlaw-server db:init
pnpm --filter educlaw-server dev
# 新终端，从仓库根目录执行
pnpm --filter educlaw-web dev
```

运行 `db:init` 前，先将 `DATABASE_URL` 对准独立的开发数据库。配置键见 [.env.example](../.env.example)。本地 API 默认 3001，Vite 将业务 API 转到 3001、登录相关路径转到 3000；直跑 Vite 仍需正确的登录链路。整套浏览器登录环境见 [auth-service README](../auth-service/README.md)。Windows 的 [scripts/dev-docker.ps1](../scripts/dev-docker.ps1) 使用 `.env.docker`、`desktop-linux`、`docker-compose.dev.yml` 及现有认证网络。主 Compose 和开发 Compose 是不同入口，后者目前没有转发自适应创建开关。

部署时用同一源码构建 API 和 Web，先执行库初始化。主 Compose 将 `ADAPTIVE_CREATION_ENABLED` 转给 API，`EDUCLAW_SERVER_IMAGE` 同时用于 API 与数据库初始化。带 PDF 的候选镜像从该 API 镜像派生，见 [PDF 构建与模型准备](../python/adaptive_pdf/README.md)。正式环境通过已有认证网关向用户开放，API 只在可信网络接受网关注入的身份头。用 `/livez`、`/readyz` 分别确认进程与依赖就绪。真实 DeepSeek 用获授权账号的个人设置，曾粘贴到聊天的密钥视为已暴露，由持有人轮换。交接只传配置键名和脱敏结果。

下面两组命令已于 2026-12-11 在当前工作树复跑。

```sh
pnpm --filter educlaw-server exec vitest run src/harness/adaptive-creation-harness.test.ts src/harness/pi-sdk-regression.test.ts src/routes/guided-creation-actions.stream.test.ts
pnpm --filter educlaw-web exec vitest run src/components/skill-workspace/guided-creation-progress-ui.test.tsx src/pages/skill-first-workspace-navigation.test.tsx
```

后端 22 项、前端 31 项通过。合流或修改后，用 `pnpm check:types`、`pnpm test` 和 `pnpm build` 核对相关变更，`pnpm check` 还会运行 lint。Web 默认类型门禁与已审查基线比较，完整类型检查仍会报告历史诊断。自适应数据库测试仅在 `TEST_ADAPTIVE_DATABASE_URL` 指向环回地址上的独立 `innoskill_adaptive_test` 时启用。真实 PDF 用例还需要 `ADAPTIVE_PDF_TEST_FIXTURES` 及实际解析器配置。前后端单测、数据库／模型夹具、真实模型和实际部署验收分别记录。

## 验收到了哪里

| 证据层 | 已有结果和范围 |
| --- | --- |
| 2026-12-11 当前工作树 | 上述定向共 53 项通过，覆盖引导、对话导航、SSE 和 Pi SDK 回归。本次没有重跑全量或更换任何运行容器 |
| 2026-12-03 真实模型 | 真实 DeepSeek 验证了同一会话内引导详略切换。教师手稿将每句 30 字改为 20 字，保存重开后保留手写例外。五态实样还覆盖行为候选采纳后固定版 Pi 运行，以及 ZIP 底稿局部修改 |
| 2026-12-03 隔离 Linux 容器 | 同源码 API 与 Web、PostgreSQL 17、MinIO、Nginx，就绪时依赖健康。真实 OCR 保留了扫描件第 1 页 `0.75` 和原生 PDF 第 10 页表 2 第 2 行 `-0.5`。SSE 总结、保存、重开通过。关掉新创建入口时已有会话仍可访问。此层使用合成教师身份 |
| 先前回归和容量试验 | [部署验收记录](research/adaptive-creation-deployment-validation.md) 记载数据库持久化、并发保存、取消恢复以及与 Run/Test 混跑的本地结果。以记录中的代码基线、模拟流量和拓扑解读这些数据 |
| 目标环境 | 当前 8081 还是旧镜像。最新候选在目标环境的真实登录、版本切换、现网副本与负载尚待验收 |

## 接手后先做什么

1. 从当前工作树核对本地改动和未跟踪文件。涉及 Arena 维护线时，读取该线最新 Creator、优化和共创的变更，再决定集成策略。保留分支各自的验收记录。
2. 起一套与现有 8081 隔离的最新预览，用浏览器从原有「对话共创」入口真实走一遍。优先看七维度与底部进度、初次模糊描述与完整规格之间的引导变化、候选先提醒再采纳、预览确认、重开及固定版本 Pi Run。留一条接手人能打开的真实交互记录。
3. 用一份真实 PDF 和一份已有 Skill/ZIP 补看材料定位、底稿选择、文件授权、修改范围和保存版本。上线前再按实际网关、存储、模型和副本拓扑复核。自动选用的近似负例用真实教师任务补样本，容量验收用目标环境的预期流量。

给下一位 AI 的开场指令可直接使用这段文字。

> 请从 `C:/Users/19118/.codex/worktrees/235b/EduSkill` 打开工作树，先读 `docs/HANDOFF.md` 并核对 Git 状态。接续本地五态改动。保持原引导式共创、七维度与底部进度，在对话内适应材料、意图和引导详略。候选先提醒，采纳、底稿授权和正式保存由老师决定。生成调整放在创建 Harness，保持现有 Pi Run/Test 兼容。先读取 Arena 维护线的同名改动，再按本次任务决定是否合流。以浏览器可复查的实际交互和当前测试结果交付。

## 接手状态（2026-12-11 起由接手 AI 持续维护）

后续默认由接手 AI 继续负责这个仓库。每次新会话先读本节和 [走查记录](acceptance/2026-12-11-innoskill-handoff-walkthrough.md)，再动代码；本节随状态更新。

- 工作树/分支/HEAD 同上表；未提交状态：无。分支 `codex/innoskill-adaptive-creation` 已推送到 `Cloudlove93/SkillStudio`；合并提交 `475e751`（合并 `main` 的 `afb80cd`）之上继续做了扁平化与全量复核修复，HEAD 以 `git log` 为准；PR：https://github.com/Cloudlove93/SkillStudio/pull/10（目标 `main`，未合并）
- 2026-12-19 合并 main 前端更新：采用 main 的 run/test 对话输入区（PR #11：清空对话、深度思考开关、紧凑 helper 行与输入安全守卫；随 PR 带进来的免责声明随后按要求移除，见下条），并接入 main 的「我的 Agent」工作区、「工作流库」、旧 Arena 会话历史（LegacyArenaHistory）与 Skill 详情的「进入 Agent 工作区」入口；保留本线四态对话共创、引导分级与保存后进入固定版本调试页（Skill-first）的流程。确认视图文案随 main 改为「确认这位 Agent 的工作方式」。
- 合并中同时修复 main 既有问题：Agent 工作区「恢复默认」调用不存在的 draftFrom/emptyDraft（改为 inputOf/emptyInput）；PR #11 视觉契约仍断言 44px（改 36px）；Compose 默认 origin 与测试不一致（测试改随 main 的 :8080）；手工编辑测试未预期 route 新传的 requestId；Agent 面板 3 个过期文案断言；工作流测试 any 与 lint。hashSkill 改为包含 bundle 内容、忽略来源字段（保证 bundle 版本哈希与旧无 bundle 哈希兼容）。
- 合并后验收：web 485 项通过、server 1487 项通过（66 skipped）、`pnpm check:types` 新增诊断 0、`pnpm lint` 0 error（1 warning）、`pnpm build` 通过。8082 预览已用合并镜像重建：侧栏「新建 Skill / 我的 Agent / 技能库 / 工作流库」可用，运行页出现 PR #11 控件，四态创建与新手引导仍正常。
- 2026-12-19 前端逐页检查：12 条路由 + 交互 + 四态创建闭环全部通过（0 控制台错误、0 失败请求、0 横向溢出，含 390×844 移动端）；恢复 Skill 级版本对比（合并时误删导致侧栏「版本对比」失效）并把「我的 Agent」跳转改为规范路径 `/agents`（刷新不再丢失）；展示页见 `C:/Users/19118/AppData/Local/EduSkill/handoff-20261211/demo/index.html`，截图在 `browser/audit/`。
- 2026-12-19 前端扁平化（按产品反馈；其中「Agent/工作流独立页、Skill 聚焦页无侧栏」已被同日晚些的「固定左栏 + 主区切换」取代，见下条）：运行区删除「AI 生成内容请结合教学实际核实 · 请勿输入学生个人信息」及对应 CSS；「我的 Agent」改为独立页 `/agents`（AgentWorkspacePage，自带返回顶栏）、「工作流库」改为独立页 `/workflow`（新增 WorkflowPage）；Skill 概览/版本/管理设置/版本对比改为不套全局侧栏的聚焦页，调试台（debug/run/optimize）保留侧栏作为会话与草稿导航。测试与路由契约已同步，Web 485 + 契约 116 通过；逐页复核见 `browser/flat/`。
- 2026-12-19 全量复核（数据库门禁 + 真实交互）发现并修复：
  - **改编迁移到新包失败**：main 合并带来的来源校验要求成对 `originPackageId`+`originSkillId`，而新生成 Skill 的快照只有指向自身的 `originPackageId`；「从已有版本改编 → 另存为新 Skill」因此报「Skill 来源不完整，请重新选择」。修：`adaptive-creation-base.ts` 读取底稿时用当前包内该 Skill 的行 ID 补齐 `originSkillId`（仅当来源为本包）。预览实测旧底稿与新生成底稿各改编成功，新包落库 `origin_package_id=3 / origin_skill_id=5`。
  - **单 Skill 新会话被 Agent 策略拦截**：合并初 `arena.thread.create` 只放行 `optimize`，其余返回 422 `AGENT_REQUIRED`——导致保存后运行页首条消息、调试页新建对话、A/B 版本对比全部失败。本线保留 Skill-first，已放开 run/test/arena 的单 Skill 会话创建（optimize 仍标 `optimizationOnly`；旧 REST/compat 入口仍按 main 退役；Agent 工作区对话不受影响）。`actions.test.ts` 同步改为断言允许创建。
  - **老 Skill 打不开创作记录**：草稿多时首屏 100 条全是草稿，已完成记录不在列表 → 点「创作记录」只弹「暂无可用的创作记录」。修：找不到时按 `status:['completed']` 再查一次；新增导航回归测试。实测 1:1 与 3:5 均可打开（最近生成 SKILL / 继续优化 / 生成记录 / 优化记录 / 全部对话记录）。
  - **版本对比聚焦页没有返回入口**：侧栏隐藏后 `view=arena` 只能靠浏览器后退。修：加「返回 Skill 主页 / 版本管理」顶栏并补导航测试。
  - **优化保存空改动生成幽灵版本**：模型声称改了但文件只多一个换行时仍会创建 package 版本（v4），而按去空白内容哈希不产生新 Skill 版本 → 提示「已保存为 Skill v4」但版本页只有 v1–v3。修：保存前比较前后快照的实质差异（trim 后 skillMd/agentMd/rubricMd/bundle），无变化直接报「没有产生实际差异」；新增单测。真实改动实测可正常生成 v4 且版本页一致。
  - **其余门禁**：`generation-chain.postgres.test.ts` 启用即红（mock 缺 `checkDbConnection`、`getPackage` 不返回 model 却断言 `saved.model`）已修；DB 集成测试默认被跳过，需同时设 `TEST_ADAPTIVE_DATABASE_URL`/`DATABASE_URL`，另有 `GENERATION_CHAIN_POSTGRES_TESTS=1`、`HARDENING_POSTGRES_TESTS=1` 两组开关。
  - 全量结果（带上述 DB 开关）：type 新增 0、lint 0 error（1 warning）、scripts 5、server 126 files / 1549 passed / 5 skipped（Gemini 外部依赖）、web 487、契约 116、build 通过。预览实测链路：单 Skill 新会话、A/B 版本对比、Agent 新会话与回复、工作流新建/校验/试跑/重开、版本编辑/对比/回退、四态创建、两种底稿改编、优化保存 v4、创作记录、404、暗色、移动端。
  - **预览环境注意（重要）**：重建 server 必须走 `start.ps1`（或先导出 `LLM_BASE_URL/LLM_API_KEY/LLM_MODEL/LLM_BASELINE_MODEL/MEDIA_UPLOAD_TOKEN_SECRET/INTERNAL_WORKER_TOKENS` 再 compose up）。直接 `docker compose up -d --force-recreate educlaw-server` 会把 env 清空，实测症状：`RUN_FAILED`、"请先在个人设置配置 DeepSeek API Key"、个人 Key 保存 500。
  - 预览数据已整理：保留 1:1（v1，1 条原始运行会话）与 3:5（v1–v4，v4 当前，1 条运行会话）、2 个 Agent、1 条未完成草稿（可一键续写）；工作流库为空态；删除测试产生的 `验收测试工作流`、两个改编副本、幽灵 v4、其余草稿与测试会话/优化记录。清理后逐页复核（`browser/look/`，20 项全过）：草稿续写、调试/运行、版本与对比、创作记录、Agent、工作流空态、404、移动端均正常。
- 2026-12-19 前端呈现复核（按“尤其前端呈现”要求）：量测 1440/1280/1024/390 四档布局并修复——① 运行页输入区被挤出视口（根网格隐式行增高到 1049px，composer 在 y≈934 被裁、侧栏用户区也裁；加 `grid-template-rows: minmax(0, 1fr)` 后 composer 固定底部、内部滚动）；② 版本对比聚焦页残留 46px 右侧条（`is-focus-page` 隐藏 inspector，顶栏满宽）；③ 移动端导航按钮压住调试页/运行页返回按钮（媒体查询让位，390 实测无重叠）；④ 深色模式根背景仍是亮色（改 `#0e1016`，主要文字对比度 7.1–16.8）；⑤ Agent 长页顶栏改 sticky。核对脚本 `browser/probe-visual*.js`/`probe-scroll.js`/`probe-polish.js`，实拍 `browser/vis/`，验收截图已刷新 `browser/look/`。
- 2026-12-19 深夜 导航/转场再设计（按反馈：跳转生硬、左栏不能动、重做 Agent 展示布局）：**固定左栏 + 主区切换**——① 左栏在所有视图常驻（移除聚焦页隐藏侧栏；`is-focus-page` 只隐藏右侧收起条）；② `SkillWorkspaceView` 增 `agents`/`workflow`，侧栏「我的 Agent/工作流库」同页切 `?view=`，`/agents`、`/workflow` 由 `WorkspaceSectionRedirect` 重定向并保留查询；删除 `AgentWorkspacePage.tsx`/`WorkflowPage.tsx`；③ 转场：主区 `skill-view-in`（240ms 淡入上移）、标签 `skill-fade-in`（`key=activeView`）、Agent 配置/对话卡淡入、侧栏选中态过渡，`prefers-reduced-motion` 关闭；④ Agent 布局重做：去第二根侧栏 → 标题行 + 横向 Agent 卡片行 + 单列工作区（配置卡 960 居中），DOM 类名不变；清除 `agent-workspace-embedded` 死样式；⑤ 工作流库/编辑器在主区内切换；⑥ 移动端导航按钮让位（Agent 58px、工作流 52px、返回按钮 44/56px）；Agent/工作流深色画布 `#0e1016`。测试：新增 `skill-first-workspace-sections.test.tsx`（2 项）+ 视觉契约；Web 490 项通过。实拍 `browser/shell/`、`browser/look/` 已刷新，展示页 `demo/index.html` 已重写。
- 2026-12-20 正常对话化（按反馈：对话太难受、不要一层层推、左栏是会话栏右边是对话）：**左栏会话 + 右侧纯对话**——① 创作对话去掉「共创进度/5 步阶段条」与自动打开的「需求摘要」inspector；整理总结→对话内「共创要点」卡→生成预览→对话内已保存卡；保存后不再自动跳运行页；`GuidedConfirmationFrame` 从创作流程移除（非 adaptive 用 `skill-chat-card is-confirm/is-generating/is-saved`，adaptive 用 `inlineReview` + `saved` 卡）；saved 后隐藏候选采纳、输入框换提示、不暴露内部版本 id；「最近生成 Skill」/已生成会话打开创作对话（`openSession` completed → view=create；`activeSkill` 回退在 create/home 不生效）；② 「使用与调试」/调试 Skill/侧栏会话直接进对话（最近或新建），移除调试工作区列表页；旧 `.?view=debug` 映射 run 并打开最近会话；运行页返回改为「返回 Skill 主页」；③ Agent 管理/对话分离：管理页 `对话 (N)` 进对话页；对话页仅顶栏+对话（`is-chat-only`），无卡片/tab/内嵌历史列；侧栏新增「Agent 对话」列最近 8 条（点击直达并高亮）；④ URL 参数清理、Skill 会话同步跳过 agents/workflow、Agent 侧栏高亮用最新 URL 快照、`openRecentDebugSkill` 先加载再激活；⑤ 预览数据：3 Skill（含新生成 7:14）、3 Agent、1 待确认草稿（25，对话内共创要点）、创作会话 1/167/174、Skill 会话 1/18、优化 20、Agent 对话 25；清空空 Agent 会话。验证：Web 493 项、`probe-final-chat2` 13/13、`probe-chat2`（1280/390/深色）、`probe-create-flow2/4` 全流程、`capture-final` 实拍；实拍 `browser/final/`、`browser/chat/`。
- 2026-12-20 界面简化（按反馈：不要写说明、v4 之类的，界面要简洁）：① 运行页去「能力边界」长说明、通用示例任务、「本对话固定使用 vN / 保留固定版本 / 由 vN 生成」、快捷键提示；单版本不显示版本选择器，多版本新对话保留一个无标签下拉；② Skill 主页头部只留返回+名称+描述；标签改「内容/版本/记录/使用/设置」，去面包屑、当前使用 vN、更新时间；概览去重复「调试 Skill」按钮与空目录树（单文件不显示目录）；③ 版本页去「SKILL 生命周期」、回退说明与「基于 vX…」副标题；对比页去说明副标题、顶栏改「版本」；④ 技能库去标题说明与卡片「已创建/最新版本 vN」徽标，主按钮改「新建 Skill」（刷新校验用 `data-latest-version`）；⑤ Agent 去侧栏说明、「AGENT 工作区」、绑定长说明、页脚说明、重复描述、刷新版本按钮；绑定版本改「当前版本/历史版本 N」，待添加只显示「当前版本」；Agent 对话隐藏「本对话绑定…」；⑥ 工作流库去说明与 vN 徽标；侧栏改「最近生成/最近调试」；创建对话保存卡收为「打开 Skill 主页/继续优化」，「已保存」标题、去多余说明、共创要点去重、去快捷键提示。测试同步 12 处断言，Web 493 通过；probe-final-chat2 13/13、capture-final/capture-simplified 实拍。
- 2026-12-20 Agent 对话页再收一层（反馈：顶栏与「本对话绑定…」太乱）：顶栏只留「← 我的 Agent / Agent 名称 / 新建对话」；删除「本对话绑定 · … · N 个 Skills」整个折叠块（模型、版本、指令、查看 Skill 资产链接）；AgentConversation 仍解析持久化快照/旧版本用于运行（测试用 mock data-md 校验）；「查看 Skill」入口留在 Agent 配置的绑定列表；Web 494 项通过，probe-final-chat2 13/13。
- 2026-12-20 对话操作重做（反馈：输入框箭头没有、编辑太大、重新生成太丑）：发送箭头空输入也可见（浅主色底+主色箭头，有内容主色底+白箭头；深色同步），创作输入框箭头回到右下角（附件在左、整理总结与发送靠右），优化发送补 aria-label；Agent 管理通用按钮样式收口到 `:not(.is-chat-only)`（此前泄漏到对话页把「编辑」放大成 75×39、「重新生成」放大成 102×39）；「编辑」改 50×22 小字、桌面悬停/聚焦用户消息才出现、触屏常显；「重新生成/改进这条回答」统一 12px/26px 小文字按钮；「深度思考/清空对话」收成 30px 无边框；运行页顶栏两个入口统一 32px 文字按钮、版本下拉靠右；优化开场句去掉 v4；新增视觉契约，Web 495 通过。
- 2026-12-20 Agent 界面与输入框重做（反馈：太丑、提交放到下面也行、不要删除会话、仿照常见 Agent 界面）：Skill/Agent/优化/创作输入框统一 22px 圆角卡片，多行输入在上、动作栏在下（深度思考胶囊在左、38px 圆形发送箭头在右下；空输入浅主色底+主色箭头仍可见，输入后主色底白箭头）；移除「清空对话」及弹窗；删除会话/草稿的菜单与确认弹窗全部移除（`onConversationDelete`/`onDeleteDraft`/`deleteConversation`/`deleteSession`），侧栏会话菜单只剩「重命名」；当前 Skill 面板去掉重复标题、新建对话置顶；Agent 顶栏标题居中、对话列 840px、助手圆形头像 30px、用户气泡 20px、Agent 空态「你好，我是…」；保留 Skill 本身的删除/从工作区移除。Web 495 通过，type 新增 0，lint 0 error；probe-agentui/2（1440/390/深色）、probe-final-chat2 13/13；数据保留用户两条真实对话。
- 未纳入本次合并的 main 行为（本线未采用）：main 将「无对话的 run/arena 视图」改为只读预览并只允许从 Agent 工作区发起对话；本线保留教师从调试页直接选版本新建对话运行，并在合并后恢复了单 Skill 会话创建（main 的 `AGENT_REQUIRED` 拦截只保留给退役的旧 REST/compat 入口与 `optimizationOnly` 会话）。main 的「结果页恢复（resultSession）」与旧会话优先恢复的两条导航测试随之移除；Agent 结果页组件 GeneratedAgentResult 保留但本线保存后仍直接进入固定版本调试页。
- 2026-12-12 验收：`pnpm check:types` 新增诊断 0；`pnpm lint` 通过；`pnpm test`（脚本/服务端/前端/media worker）通过；`pnpm build` 通过；数据库门禁 51 项通过；引导分级评测 24 例 exact 96%、adjacent 100%、stability 92%。
- 2026-12-11 产品决定：取消行为态，保留对话萃取、材料提炼、改编迁移、专家编写四个能力；候选采纳只保留材料/底稿来源。已改 `SkillCreationHome` 方法列表、创建 Harness 候选提示词，并更新对应测试。
- 同轮决定：素材菜单移除「课堂音视频 · 进入实录蒸馏工作台」入口（该路径未做好，不再作为创建入口）；媒体面板与已有媒体任务代码保留，不影响独立媒体路径。
- 2026-12-12 修复：老师明确自述「第一次做/不熟悉」或「很熟悉/直接给结论」时，引导详略现在稳定生效（guided 给例子、concise 直接问），由共享 `explicitGuidancePreference` 决定并在服务端覆盖模型缺省；回复不再复述自谦/自夸措辞。8082 两轮实测均一致。
- 2026-12-12 分级引导（AI 判断为主）：`guidanceLevel`（beginner / intermediate / expert）由创建 Harness 每轮根据对话判断并返回，提示词给出判断维度与示例；服务端只做显式指令覆盖、强专家证据提升、低置信两轮防抖和模型缺省兜底。新增 `taskPresent` 修复「完整规格却回退通用追问」的问题。设计、信号模型、评测方案见 [自适应引导深度设计](design/adaptive-guidance-level.md)。24 例 × 2 轮实测：exact 96%、adjacent 100%、stability 92%，评测脚本 `scripts/eval-guidance-level.mjs`。
- 已验证：交接稿定向 53 项通过；数据库门禁 `adaptive-creation-service.integration.test.ts` 35 项通过（共 88 项）。`pnpm check:types` 新增诊断 0。四态改动后复跑 53 项仍通过，并新增 12 项创建方式/引导测试。
- 浏览器复核（8082）：仅描述课堂做法时不再出现候选；上传 `material.txt` 后出现 4 条候选，出处均为 `material.txt`；教师追问“要不要写进 Skill”时系统反问而不自动生成候选。
- 隔离预览仍在运行：`http://127.0.0.1:8082/skills`（合成教师身份 + 本机模型镜像，仅本机，勿对外）。走查文本与截图在 `C:/Users/19118/AppData/Local/EduSkill/handoff-20261211/browser/`，栈配置在同目录。
- 已知优先风险：`personal-key.ts` 写死 `api.deepseek.com`/`deepseek-flash` 与部署 `LLM_BASE_URL` 不一致（预览靠本地 `deepseek-mirror` 绕开）；预览重启若漏了 `start.ps1` 的环境变量会表现为模型/密钥不可用；迁移删旧唯一索引且不可回滚；预览失败被 409 掩盖且无日志；整理总结与预览的 goal 门禁不一致；候选重复；新线最终生成仍为单文件 SKILL.md（旧共创与底稿改编才是多文件 Bundle）；优化对话依赖模型给出真实文件改动，空白改动现在会被拒绝而不是生成新版本。
- 下一步顺序：① 处理模型入口硬编码；② 修迁移可逆、错误可见性和门禁一致性；③ 新线生成接入多文件 Bundle（优先复用 `buildDialogueSkillBundle` 或 Arena Pi Bundle Creator）；④ 建生成质量基准并与 InnoAgent 对比；⑤ 真实网关/目标环境验收。
- 操作边界：不要 `git clean`、不要在现工作树 reset/stash；不要动 8081 旧预览；交接只传配置键名与脱敏结果。

