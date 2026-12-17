# 技术调研与选型依据

> 文档位置：`docs/algorithm/research.md`  
> 对齐课程规范：[IntelligentSWEPractice 课件](https://bettermorn.github.io/IntelligentSWEPractice/courseware/23)（Slide 23 / 63 / 67–70 / 74 / 94）及仓库 `README.md`（候选方案对比、论文/资料整理、选型依据）  
> 关联文档：[问题定义](../requirements/problem_definition.md) · [系统架构](../software/architecture.md) · [工作流 MVP 设计](../plans/2026-11-04-workflow-mvp-design.md) · [多模态 Skill Pack 规范](../2026-08-20-multimodal-skill-pack-implementation-spec-feishu-v2.md) · [引导式教育经验来源](../research/guided-education-experience-sources.md)

---

## 1. 调研目标与方法

SkillStudio（EduSkill）面向一线教师与教研人员，致力于将分散在一次性提示词中的教学经验沉淀为**可运行、可测试、可对比、可优化、可追溯的 Skill 数字资产**，并演进为 **Skill + Agent 可视化工作流平台**。

按照课程要求，本文档以**批判性思维**完成三部分调研工作：

1. **AI Agent 技术选型 8 个核心维度分析**（对齐课件 Slide 67–70）：逐项论证编排框架、大模型、记忆管理、工具调用、RAG、部署运行时、成本性能与安全合规的取舍；
2. **核心算法与全栈工程候选方案对比**（对齐仓库 `docs/algorithm/` 与 `docs/summary.md`）：覆盖教育 Skill 表达、多模态蒸馏管线、受限 DAG 工作流引擎及前后端/存储选型；
3. **智能软件工程（AI for SE / SE for AI）文献阅读与批判性总结**（对齐课件 Slide 71–74、94）：精读 3 篇顶会代表性论文，提炼核心观点、项目启发与研究局限性。

---

## 2. AI Agent 技术选型 8 个核心维度调研

### 维度 1：编排框架（Orchestration Framework）

| 候选方案 | 核心特点 | 优势 | 局限性 | 结论 |
| --- | --- | --- | --- | --- |
| **自研业务编排 + 轻量运行时（`pi-agent-core` / `@openagent/core`）** | 围绕「包版本快照（Package-as-Agent）」自研编排，结合 `pi-agent-core@1.1.0` 运行循环与受限 DAG 工作流 | 与事务回滚、幂等（`requestId`）、CAS 冲突检测（409）和固定版本回放深度对齐；无黑盒状态漂移 | 需自建工作流校验与节点重试机制 | **采纳** |
| LangGraph / LangChain Agent | 基于状态图的有向编排生态 | 生态丰富、示例多、内置 Checkpoint | 抽象层厚、升级破坏性强；与本项目“会话锁定不可变 Skill 版本快照”的数据模型存在双状态源冲突 | 不采纳 |
| CrewAI / AutoGen | 多 Agent 角色分工协作 | 快速搭建多角色讨论原型 | 自由推理路径不可控、Token 消耗高、难以做确定性复现与审计 | 暂不采纳 |
| Dify / Coze 二次开发 | 开箱即用的可视化低代码平台 | 上手快、画布体验成熟 | 缺乏教育场景的回答级溯源、固定版本 Arena 双版本对比与 Skill 资产版本治理 | 仅借鉴画布交互 |

- **是否需要多 Agent 与图式编排？** 当前教学备课与辅导主链路采用**单 Agent + 固定 Skill 快照**即可满足高可控性需求；针对多步骤教学流程，引入**受限 DAG 可视化工作流 MVP**（显式状态机），而不盲目引入自由多 Agent 协作；后续按学科路由需求再渐进扩展 Router / Supervisor。
- **人工介入（Human-in-the-Loop）与中断恢复**：已在引导式创建确认、多模态三阶段确认（Overview / 证据与候选 / 发布）、危险操作二次确认中内置人工门禁；会话与工作流报告持久化至 PostgreSQL，刷新与断线后可按快照恢复。
- **可观测性（Tracing/Debug）**：通过 `runId`、`requestId`、`pino` 结构化日志及节点级 `WorkflowNodeTrace`（输入、输出、耗时、错误码）实现全链路排查，且日志严格脱敏不记录凭证与完整 prompt。

### 维度 2：大模型选型（LLM Provider）

| 候选方案 | 优势 | 局限性 | 结论 |
| --- | --- | --- | --- |
| **`@earendil-works/pi-ai` + OpenAI 兼容网关（默认 `DeepSeek-V4.1-Flash-1017`）** | 中文教育语境理解强、性价比高；统一适配层支持按任务阶段路由不同模型 | 需自行维护多厂商温度/thinking 参数兼容（如 Kimi 温度兼容） | **采纳** |
| 单一闭源厂商强绑定（仅 Claude / 仅 OpenAI） | 推理与 Tool Use 上限高 | 校园合规与成本受限，单一上游故障或鉴权变更会导致全站不可用 | 不采纳 |
| 仅依赖本地开源小模型 | 数据完全不出校 | 复杂教学设计与长文本蒸馏质量不足 | 仅作为后续私有化可选项 |

- **多模型路由（Model Router）**：支持后端统一默认模型，同时在多模态蒸馏管线中按环节独立配置模型（`MULTIMODAL_ADLER_MODEL`、`MULTIMODAL_CANDIDATE_MODEL`、`MULTIMODAL_VALIDATION_MODEL`、`MULTIMODAL_RIA_MODEL`、`MULTIMODAL_VISION_MODEL`），避免用高价视觉模型处理纯文本阶段。
- **上下文与 Tool Use 能力**：前端与服务端统一设置单次请求 60,000 字符上下文上限，多模态输出上限 `8192` tokens；通过 `jsonrepair` 提升结构化 JSON 解析容错；Tool Calling 先在独立 Spike（`spikes/pi-core`）验证只读 `read-skill-file` 工具回灌，再按门禁推进至正式环境。

### 维度 3：记忆与上下文管理（Memory）

- **短期与长期记忆分离**：短期对话上下文按线程持久化在 PostgreSQL 会话消息表中，并记录 `context_message_ids` 与 `agentExecution` 版本快照；长期教学经验以结构化 `SKILL.md` 版本资产存储在仓库中，而非混入非结构化聊天日志。
- **为什么当前不选用独立向量数据库（Milvus / Pinecone / Weaviate）？** 现阶段单个 Agent 挂载不超过 20 个 Skill，核心痛点是“版本一致性与事务原子性”，PostgreSQL 17 已完美满足；引入独立向量库会增加运维与跨库一致性成本。未来扩展长期记忆与校本知识库时，直接在 PostgreSQL 上启用 `pgvector`。
- **上下文控制与防污染机制**：通过 60,000 字符截断、单条工作流轨迹 32 KB / 报告 512 KB 截断控制上下文膨胀；历史会话锁定旧版本快照、停用 Skill 不参与运行、支持版本回退与废弃，防止过期规则污染当前输出。

### 维度 4：工具调用与集成（Tool / Function Calling）

- **协议标准化**：在 Skill 规范层面采用“目录化多文件 Skill（`SKILL.md` + `scripts/` + `references/` + `assets/`）”与统一 JSON Schema 工具参数定义；对外部工具生态预留 OpenAPI / MCP 兼容演进路径，当前先以受控的只读工具（`read-skill-file-tool`）在 `spikes/pi-core` 验证确定性。
- **失败重试与降级**：区分可重试错误（上游超时、503）与不可重试错误（校验失败、422 业务边界）；工作流失败不自动盲目重试，仅对 `retryable=true` 节点开放人工触发的节点级重试；多模态无音轨视频自动降级为视觉信号检测路径。
- **权限隔离与审计**：工具调用遵循默认拒绝、最小授权与同用户归属校验；正式高风险工具执行规划接入独立沙箱 Runner（Inno Harness 规范），避免在主业务进程执行不可信代码。

### 维度 5：检索增强（RAG）

| 方案 | 优点 | 缺点 | 当前取舍 |
| --- | --- | --- | --- |
| **Skill 正文直接注入（Context Injection）** | 零召回漏检、链路短、严格绑定版本快照、结果完全可复现 | 受限于上下文窗口，不适合百万字校本资料库 | **当前阶段采纳** |
| **混合检索（`pgvector` 向量 + BM25 关键词 + Rerank）** | 支持海量教材、课标、题库检索 | 存在切分边界失真与召回误差，需额外评测检索质量 | **下一阶段演进** |

- **批判性依据**：在教学规则执行场景中，若把 `SKILL.md` 拆片走 RAG，一旦漏召回关键“评价标准”或“禁止项”，就会导致教案偏离教学目标。因此**教学规则走确定性全文注入**，仅对未来的大规模参考资料库引入语义切分 + 混合检索 + 重排。

### 维度 6：部署与运行时（Deployment / Runtime）

- **流式执行（Streaming）**：对话与工作流试跑均采用 **SSE（Server-Sent Events）** 异步流式推送，配合 `15 s` 心跳（`ARENA_RUN_STREAM_HEARTBEAT_MS=15000`）与服务端持久化 `done` 确认语义，避免前端假成功。
- **容器化与状态共享**：当前采用 **Docker Compose** 编排 PostgreSQL 17、SeaweedFS、Kong、ZITADEL、`educlaw-server`、`educlaw-web` 与 Python Media Worker，满足开发演示与校园单机部署；所有会话、版本与媒体任务状态均持久化于 PostgreSQL 与对象存储，无内存孤岛状态，为后续迁移至 **Kubernetes** 多实例水平扩展做好准备。
- **沙箱隔离**：媒体处理由无状态 Python Worker 独立进程/容器执行（单测强制禁止其导入数据库模块）；未来执行 Skill 携带的自定义脚本时，通过独立隔离 Runner/Sandbox 执行并确定性清理。

### 维度 7：成本与性能（Cost / Performance）

- **成本可控设计**：默认采用高性价比模型 `DeepSeek-V4.1-Flash-1017`；多模态蒸馏先通过 `ffprobe/ffmpeg` + 本地 `faster-whisper` 提取时间线，再按**语义时间窗**筛选少量高质量关键帧送入视觉模型，较均匀抽帧显著降低视觉 Token 成本。
- **并发、超时与幂等防重**：
  - 并发配额：同线程 `RUN_BUSY` 互斥锁 + 全局并发上限 `PI_HARNESS_MAX_CONCURRENT_RUNS=4`；
  - 超时边界：Pi 运行 300 s、工作流单节点 90 s / 整体 180 s；
  - 幂等防重：对话与文档生成均通过 `requestId` + 数据库唯一索引/Advisory Lock 防止双击重复消耗 Token。
- **延迟优化**：SSE 首字流式返回改善教师感知延迟；前端结合 `@tanstack/react-virtual` 优化长列表渲染性能。

### 维度 8：安全与合规（Security / Compliance）

- **身份与权限边界**：Kong 网关统一校验 JWT、剥离外部伪造身份头并注入可信 `X-User-Id`；服务端对 Package、Skill、Session、Workflow 强制执行所有权校验，跨用户访问直接拒绝且不触发模型调用。
- **注入防护与数据合规**：
  - 工作流条件表达式采用白名单操作符（`equals`/`contains` 等），彻底禁用 `eval`；
  - 对象存储素材通过短期签名 URL（默认 TTL `300 s`）受控访问，不暴露内部对象键；
  - 支持本地 PostgreSQL + SeaweedFS + 本地 `faster-whisper` 私有化部署，满足学校教学数据不出校的合规要求；仓库不保存任何真实密钥，CI 接入 `pnpm audit` 依赖安全审计。

---

## 3. 核心算法与全栈工程候选方案对比

### 3.1 教育经验来源与 Skill 载体选型

1. **教育经验本土化调研**（详见 [guided-education-experience-sources.md](../research/guided-education-experience-sources.md)）：
   - 调研中国教育部《义务教育课程方案和课程标准（2022年版）》《基础教育课程教学改革深化行动方案（2023）》《中小学科学教育工作指南（2025）》，以及海外 [Anthropic K-12 Teacher Skills](https://github.com/anthropics/k12-teacher-skills)。
   - **选型取舍**：以中国课标与教师真实材料作为教学内容依据，仅借鉴海外 Skill“条件—行动—观察—调整—责任—证据”的可执行规则写法；所有内置经验均标为 `candidate`，须经教师确认后方可写入 Skill。
2. **Skill 载体对比**：选用 **`SKILL.md`（YAML Frontmatter + Markdown 正文 + 可选多文件目录）**，优于纯 JSON 表单（自然语言教学规则维护困难）和专有 DSL（教师学习成本高），兼顾人类可读性、Git Diff 审阅与大模型指令遵循。

### 3.2 多模态教学素材蒸馏管线与异步调度

```text
音视频上传（S3 分片，上限 1024 MB） → ffprobe/ffmpeg 探测与抽音轨 → 分片 ASR（faster-whisper，20 min/片）
→ 统一证据时间线 → Adler 四层概览（人工确认①）
→ 语义时间窗关键帧召回与质量过滤 → 五路候选提取 + V1/V2/V3 校验（人工确认②）
→ RIA++ 精炼 → 原子事务确认生成不可变版本（人工确认③）
```

- **异步任务调度对比**：对比 `Celery + Redis/RabbitMQ` 与 **`PostgreSQL 租约轮询队列 + 无状态 Python Worker`**。当前阶段并发规模可控（轮询 3 s、批大小 8、并发 2），采用 PostgreSQL 租约队列避免引入额外消息中间件，同时保证任务状态与业务版本状态同库强一致。

### 3.3 受限 DAG 工作流校验与执行算法

- **图模型与复杂度**：将工作流建模为受限单路径 DAG $G=(V,E)$，校验规则包括唯一 `start`/`end`、非 `start` 节点入度为 1、`condition` 节点恰有 `true`/`false` 两条出边、无自环/重边/环、所有节点位于 `start → end` 可达路径上。
- **算法复杂度**：基于 Kahn 拓扑排序与正反向 BFS/DFS 可达性遍历，时间复杂度 $O(|V| + |E|)$，空间复杂度 $O(|V| + |E|)$；配合规模边界 $|V| \le 30$、单模板 $\le 8\text{ KB}$，保存前校验耗时在毫秒级。

### 3.4 全栈工程技术栈批判性选型

| 层级 | 最终选型 | 对比备选 | 批判性选型依据 |
| --- | --- | --- | --- |
| **前端框架** | React 19 + Vite + TypeScript + Zustand | Vue 3 / Next.js | 平台为重交互 SPA 工作台而非 SEO 内容站，Next.js SSR 增加复杂度；React 生态在 `@xyflow/react`（工作流画布）、`@blocknote/react`（块编辑器）及 AI SDK 集成上更成熟 |
| **后端框架** | Express 5 (TypeScript) + `POST /api` 显式 Action 分发 | FastAPI / NestJS | 与前端和 `@educlaw/shared`、`@openagent/core` 共享 TypeScript 类型契约，消除跨语言数据结构漂移；显式 `actionMap` 便于集中治理鉴权、幂等与错误码 |
| **数据库** | PostgreSQL 17 | MySQL 8 / MongoDB | 强 ACID 事务支撑「Agent + Skill + 首版本」原子写入与回滚；JSONB 适配版本快照与运行报告；Advisory Lock 防并发重放；后续可直接扩展 `pgvector` |
| **对象存储** | SeaweedFS（S3 兼容） | 本地磁盘 / 商业 OSS | 通过标准 S3 SDK 解耦存储实现，兼容 MinIO 与公有云 OSS，适合单机私有化与后续平滑上云 |
| **质量与测试** | pnpm Workspace + Vitest + Pytest + ESLint + jscpd | npm / Jest | pnpm 磁盘复用高且 Workspace 约束严格；Vitest 与 Vite 同源，单测与契约测试执行速度快 |

---

## 4. 智能软件工程文献阅读与批判性分析

> 对齐课件 Slide 71–74、Slide 94（智能软件工程文献阅读）与课程考核标准（批判性思维）。以下精选 3 篇分别覆盖 **AI for SE 综述**、**Agent 化软件工程架构批判** 与 **SE for AI 评测方法论** 的顶会文献。

### 文献 1：Large Language Models for Software Engineering: Survey and Open Problems

- **出处**：Angela Fan, Beliz Gokkaya, Mark Harman, Mitya Lyubarskiy, Shubho Sengupta, Shin Yoo, Jie M. Zhang. *ICSE-FoSE 2023* (`arXiv:2310.03533`)
- **所属方向**：`AI for SE`（智能软件工程全景综述）
- **核心内容概述（2–3 分钟汇报要点）**：
  - 系统梳理了大语言模型在软件工程全生命周期（需求工程、设计、代码生成、自动程序修复、重构、测试、文档与软件分析）中的应用现状与开放难题；
  - 指出 LLM 落地软件工程的最大瓶颈并非“生成能力不足”，而是**幻觉（Hallucination）**、**输出不可预测性**以及**难以可靠验证生成结果正确性**；
  - 提出核心主张：**混合技术（Hybrid Techniques）**——必须将传统严谨的软件工程方法（静态分析、测试验证、版本控制、形式化约束）与生成式 LLM 结合，才能构建可信的智能软件系统。
- **结合 SkillStudio 获得的启发**：
  - 直接印证了 SkillStudio 的核心定位：教育场景不能只靠裸提示词对话，必须用软件工程方法治理 Skill（`SKILL.md` 规范校验、不可变版本快照、Diff 审阅、多样本试运行与质量门禁）；
  - 启发我们在文档生成、多模态蒸馏与工作流中引入“确定性前置校验 + 事务回滚 + 人工确认点”，用传统 SE 确定性兜底 LLM 的随机性。
- **批判性思考与研究局限性**：
  - 该综述发表于 2023 年底，主要聚焦单轮或传统流水线式 LLM 应用，对 2024–2026 年兴起的长上下文、推理模型（Reasoning Models）、工具调用循环及多模态 Agent 工程实践覆盖不足；
  - 论文偏重代码类任务（Coding/APR），对“非程序员领域专家（如教师）如何通过自然语言编写并维护结构化规则资产”的人机协作闭环探讨较少。

---

### 文献 2：Agentless: Demystifying LLM-based Software Engineering Agents

- **出处**：Chunqiu Steven Xia, Yinlin Deng, Soren Dunn, Lingming Zhang (UIUC). *FSE / `arXiv:2407.01489`* (2024–2025)
- **所属方向**：`AI for SE`（Agent 化软件工程） & `SE for AI`（大模型工程化架构取舍）
- **核心内容概述（2–3 分钟汇报要点）**：
  - 针对业界盲目追捧复杂自主循环 Agent（自主规划、反复调用终端工具）的趋势，提出关键质疑：**解决复杂工程任务是否真的必须使用复杂的自主 Agent 循环？**
  - 设计了极简、可解释的三阶段非 Agent 流水线 **Agentless**（分层定位 Localization → 候选补丁生成 Repair → 测试重排验证 Patch Validation）；
  - 实验表明，Agentless 在 *SWE-bench Lite* 等权威基准上以远低于复杂 Agent 的成本（约 \$0.70/题）取得了极具竞争力的解决率，并同时揭露了基准数据集中存在描述误导与测试缺陷等问题。
- **结合 SkillStudio 获得的启发**：
  - **直接支撑了本项目的“去过度复杂化”架构决策**：不盲目引入 LangGraph/CrewAI 自由多 Agent 循环，而是优先采用“单 Agent 固定快照 + 多模态分阶段确认流水线 + 受限 DAG 可视化工作流”，把不可控的自由推理转化为可控、低成本、可定位失败节点的状态机；
  - 启发我们在回答级优化功能中采用类似的“定位问题规则 → 生成 Diff 候选修改 → 多样本试运行验证”三阶段闭环。
- **批判性思考与研究局限性**：
  - Agentless 强依赖**任务结构高度已知且存在自动化单元测试预言机（Test Oracle）**的场景；但在开放式教学设计、跨学科探索或需要动态检索外部资料的任务中，固定三阶段流水线缺乏动态探索能力；
  - 论文主要评估单次独立问题修复，未充分探讨多轮人机协同、长期状态记忆以及用户中途修正目标的交互场景——这正是 SkillStudio 结合“流水线确定性”与“人机交互式工作台”所要补足的方向。

---

### 文献 3：Judging LLM-as-a-Judge with MT-Bench and Chatbot Arena

- **出处**：Lianmin Zheng, Wei-Lin Chiang, Ying Sheng, Siyuan Zhuang, Zhanghao Wu, Yonghao Zhuang, Zi Lin, Zhuohan Li, Dacheng Li, Eric P. Xing, Hao Zhang, Joseph E. Gonzalez, Ion Stoica. *NeurIPS 2023* (Datasets and Benchmarks Track)
- **所属方向**：`SE for AI`（AI/ML 系统测试与评测质量保障）
- **核心内容概述（2–3 分钟汇报要点）**：
  - 针对开放式生成任务难以用传统客观题基准（如 MMLU）衡量人类偏好的痛点，提出 **LLM-as-a-Judge** 自动评审范式，并构建了多轮基准 **MT-Bench** 与众包成对盲评平台 **Chatbot Arena**；
  - 系统揭示并量化了大模型作为裁判时的四大固有偏差：**位置偏差（Position Bias）**、**冗长偏差（Verbosity Bias）**、**自我增强偏差（Self-Enhancement Bias）**以及复杂推理评审能力不足；
  - 证明了强裁判模型（如 GPT-4）在缓解偏差后与人类偏好一致性超过 80%，但成对盲评（Arena）仍是校准人类真实偏好的黄金标准。
- **结合 SkillStudio 获得的启发**：
  - **直接指导了 SkillStudio 的 Arena 双版本对比设计**：支持同输入并排对比两个 Skill 版本（或对比“无 Skill”基线），并固定版本快照保证对比公平；
  - **直接支撑了 2026-08-26 的产品关键决策**：不将自动模型评分作为多模态 Skill 首次发布的强制硬门禁（避免模型裁判偏差阻塞教师正常使用），而是保留“确定性结构校验 + 教师人工确认”作为主流程门禁，将 Arena 作为按需使用的深度评估工具。
- **批判性思考与研究局限性**：
  - 论文验证的高一致性主要基于通用闲聊与通用问答场景；在 K-12 教育领域，回答是否符合课标学段要求、是否存在教学法误导，普通众包或通用裁判模型往往容易被“表面结构工整、篇幅冗长”的教案误导（Verbosity Bias 在教育场景尤为突出）；
  - 缺乏针对学科教学 rubric（评价量规）的细粒度多维打分稳定性研究，因此在 SkillStudio 中仍需以教师专业判断为最终裁决。

---

## 5. 团队新技术学习计划与演进路线

结合课件第 3/6 周实践要求，针对本项目选型中团队需要持续深化的核心技术，制定以下学习与演进计划：

| 技术方向 | 学习目标 | 对应项目落地里程碑 |
| --- | --- | --- |
| **Pi Core / OpenAgent 运行时与 SSE 协议** | 掌握流式事件状态机、并发限流、取消信号（Abort）与持久化 `done` 语义 | 完成真实 Provider 联调与可恢复执行（Resumable Runs）验收 |
| **`@xyflow/react` 与 DAG 图算法** | 掌握受限 DAG 环检测、可达性校验、单节点试跑与 SSE 节点状态联动 | 工作流 MVP 灰度上线并通过单元/端到端测试 |
| **PostgreSQL 事务隔离与 `pgvector`** | 掌握 Advisory Lock、CAS 并发控制与向量索引/混合检索调优 | 原子生成链路数据库实测通过；后续规划接入校本知识库检索 |
| **多模态媒体处理（`ffmpeg` / `faster-whisper`）** | 掌握无状态 Python Worker 契约、音视频分片与视觉帧质量过滤 | 稳定支持大文件分片上传、离线 ASR 与无音轨视觉降级 |
| **容器化与可观测性（Docker / K8s / Prometheus）** | 掌握多服务编排、健康检查（`/readyz`）、结构化日志与指标采集 | 从单机 Docker Compose 平滑演进至生产级部署与监控 |
