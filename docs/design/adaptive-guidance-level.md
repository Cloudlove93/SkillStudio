# 自适应引导深度设计（guidanceLevel）

状态：2026-12-12 第一版落地并完成离线评测。适用范围：自适应 Skill 创建的对话阶段。

## 1. 目标与非目标

目标：

- 熟手老师对话时可以用设计术语与框架，问题直指设计取舍，不解释基础概念。
- 不熟悉的老师得到日常语言、一次一个可照做的动作、具体例子，尽量不出现专业名词。
- 判断不依赖老师给自己贴标签；回复中不评价老师水平。
- 判断可解释、可评测、可在多轮中稳定，不因一句话来回跳。

非目标：

- 不构建长期用户画像，不跨会话记忆老师水平。
- 不用学历、地区、学校类型等敏感属性推断。
- 不改变候选采纳、底稿授权、保存确认这些既有流程。

## 2. 为什么不能只靠规则

- 同义表达无穷：术语表永远漏；自述可能口语化或自谦（“我是傻子”）。
- 上下文相关：同一个词在材料引用与老师本人表达里含义不同。
- 自述可能矛盾：先自称新手、后要求专业术语。
- 规则适合做护栏与兜底，不适合当主判据。

因此采用：**模型判断为主，规则只做护栏，显式指令最高优先**。

## 3. 信号模型

| 层级 | 信号 | 例子 | 用法 |
| --- | --- | --- | --- |
| S1 明确意图 | 自述、要求 | “第一次做”“别用术语”“我是老手”“直接给进阶方案” | 直接决定级别，最高优先 |
| S2 能力证据 | 设计语言、经验证据 | 逆向设计、量规、分层任务、教学评一致性、同课异构、课题、公开课、教龄 | 模型判断依据；强证据可纠正模型低判 |
| S3 交互行为 | 提问方式 | 问怎么开始、要例子、反复确认基础概念 | 模型判断依据 |
| S4 任务特征 | 学科、年级、规格完整度 | 完整输出格式、字数、例外 | 弱信号，只作背景，不单独定级 |

明确排除：说话长短、礼貌程度、上传文件数量、身份标签。

## 4. 决策架构

```
teacher turns ──► Harness：判断 level + confidence + taskPresent（结构化输出）
                         │
                         ▼
             resolveGuidanceLevel（服务端，纯函数）
  1. S1 显式指令 → 直接采用
  2. S2 强证据（≥2 术语 / SOLO、UbD 等强术语 / 经验表述）→ expert
  3. 模型级别：
       - 与当前一致或尚无级别 → 采用
       - confidence ≥ 0.65 → 采用
       - 否则连续两轮一致才切换（防抖），否则保留当前级别
  4. 模型缺省 → 规则兜底
                         │
                         ▼
         guidanceLevel 持久化在会话 draft（JSONB，无需迁移）
```

- **防抖**：低置信切换需要连续两轮；显式指令与强证据立即生效；老师可自由改口。
- **任务识别**：模型返回 `taskPresent`。true 时不再注入“想完成什么教学任务”这类通用追问，改为记录目标并追问具体设计点；false 时才用通用追问。
- **透明性**：级别只影响措辞与建议深度，不显示“你是新手/专家”。

## 5. 表达策略

| 级别 | 语言 | 动作粒度 | 问题 | 禁止 |
| --- | --- | --- | --- | --- |
| beginner | 日常课堂语言，无术语；必要的词一句话解释 | 一次一个可照做动作，具体到写什么、点哪里 | 带可直接照说的例子 | 框架名、评分模型、英文缩写 |
| intermediate | 日常语言为主，术语出现时解释 | 一到两个动作 | 指向关键缺项，可给一个例子 | 堆术语、长篇理论 |
| expert | 可直接用设计术语与框架 | 指向设计取舍：预期结果、量规维度、分层依据、认知负荷、迁移设计 | 直接问取舍，不解释基础概念 | 复述基础定义、给入门例子 |

## 6. 评测设计

用例集：`scripts/guidance-level-cases.json`，24 条，分四组：

- novice 6：自述新手、要求说人话、问怎么开始。
- expert 8：术语型、经验型（同课异构/教龄/教研组长）、框架型（UbD/SOLO）。
- intermediate 6：中性任务、完整规格、日常请求。
- adversarial 4：新手要专业、老手要说人话、别当专家但要术语、资深要进阶。

指标：

- **exactAccuracy**：首轮级别落在期望集合内的比例。
- **adjacentAccuracy**：与最近期望级别相差不超过一档的比例。
- **stability**：多次运行级别一致的比例。
- 分组通过率，用于定位偏差来源。

运行方式（本地预览已启动时）：

```bash
node scripts/eval-guidance-level.mjs --runs=2
node scripts/eval-guidance-level.mjs --runs=2 --group=expert
# CI 阈值示例
node scripts/eval-guidance-level.mjs --runs=1 --min-exact=85
```

阈值建议：上线门槛 exact ≥ 85%、adjacent ≥ 95%、stability ≥ 85%；提示词或模型变更后必须重跑。

### 2026-12-12 实测（24 例 × 2 轮，真实模型）

| 指标 | 结果 |
| --- | --- |
| exactAccuracy | 96% |
| adjacentAccuracy | 100% |
| stability | 92% |
| novice | 6/6 |
| expert | 8/8 |
| intermediate | 5/6 |
| adversarial | 4/4 |

已知偏差：`intermediate-3`（“帮我做一个能批改作文的 Skill”）被判 beginner——模型把日常请求读成不熟悉；属可接受邻档误差，后续可通过提示词示例修正。另有一例两轮级别不一致，说明模型仍有波动，防抖只能缓解。

任务识别验证：输入“给初二学生做一份一次函数复习教案，40 分钟……”现在会记录目标并追问“两道例题怎么安排”，不再回退成“想完成什么教学任务”。

## 7. 已知问题与下一步

1. **低置信切换仍依赖模型自报 confidence**：模型可能高报。可加入第二判据（例如连续两轮证据变化）或让模型给出判断依据短句，服务端做一致性校验。
2. **样例集偏小**：24 条只覆盖典型表达，需要扩到 50+ 并加入真实教师会话（脱敏）。
3. **没有用户显式开关**：下一步在创建页加“引导：自动 / 基础 / 进阶”，显式选择直接作为 S1 信号并持久化。
4. **可观测性**：记录级别切换次数、显式覆盖率、评测回归结果；不记录原始对话内容。
5. **跨会话画像**：当前不做；若将来做，需要用户同意与可清除机制。

## 8. 相关代码

- 共享契约与判断：`educlaw-shared/src/adaptive-creation.ts`（`inferGuidanceLevel`、`explicitGuidanceLevel`、`summarizeGuidanceSignals`、`resolveGuidanceLevel`）
- Harness 提示与 schema：`educlaw-server/src/harness/adaptive-creation-harness.ts`
- 服务端决策与持久化：`educlaw-server/src/services/adaptive-creation-service.ts`
- 前端占位文案：`educlaw-web/src/components/skill-workspace/AdaptiveSkillCreationEntry.tsx`
- 评测：`scripts/eval-guidance-level.mjs`、`scripts/guidance-level-cases.json`
- 单测：`educlaw-server/src/services/adaptive-guidance-preference.test.ts`
