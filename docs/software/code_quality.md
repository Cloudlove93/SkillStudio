# 代码质量与质量门禁

> 依据课件第三部分 126–171 页的工程质量要求，结合当前仓库实际整理。
> 关联文档：[architecture.md](./architecture.md)、[development-process.md](./development-process.md)、[code_review.md](./code_review.md)。

## 1. 目标

- 任何进入 `main` 的变更都应可构建、可测试、可评审、可回滚。
- 质量指标用于发现改进点，不用于简单评价个人绩效。
- 质量门禁优先保证「不把失败代码合入主干」，再逐步提高覆盖率和自动化程度。

## 2. 当前基线（2026-11-18）

| 项目 | 现状 |
| --- | --- |
| 前端单元测试 | 439 项通过 |
| 前端契约测试 | 117 项通过 |
| 后端测试 | 1328 项通过，21 项跳过（数据库集成测试默认关闭） |
| 静态检查 | Prettier、ESLint（web/server）、TypeScript 类型检查通过 |
| 构建 | `educlaw-web`、`educlaw-server` 生产构建通过 |
| CI | 已新增 `.github/workflows/ci.yml`，覆盖 web/server 与依赖审计 |
| 依赖审计 | 0 个已知漏洞（2026-11-18 修复） |
| 覆盖率（web） | Statements 27.34%、Branches 28.06%、Functions 22.45%、Lines 29.06% |
| 覆盖率（server） | Statements 74.66%、Branches 66.80%、Functions 81.43%、Lines 75.87% |
| 关键链路冒烟 | 已新增 `pnpm smoke:preview`，覆盖首页、健康检查、课例索引、仓库 Skill、Agent、预置包 |
| 浏览器 E2E | Playwright 4 条用例通过（登录、首页、推荐、仓库、工作流） |
| Python Worker 测试 | 268 项通过、3 项跳过，已纳入 CI |

依赖审计已清零，详见第 7.1 节；当前主要质量缺口是前端覆盖率偏低，详见第 5.3 节；浏览器 E2E 已建立，详见第 5.4 节。

## 3. 质量门禁

### 3.1 提交前（开发者自检）

```bash
pnpm lint
pnpm check:types
pnpm --filter educlaw-web run test:coverage
pnpm --filter educlaw-server run test:coverage
pnpm run test:worker
pnpm secret:check
pnpm build
```

要求：

- 不提交密钥、Token、用户隐私或本地预览配置。
- 不提交无关格式修改、生成文件和临时脚本。
- 新增行为有测试；缺陷修复有回归测试。

### 3.2 Pull Request

- 至少 1 人完成代码评审。
- PR 描述包含：变更目的、影响范围、验证方式、风险与回滚方案。
- 关联对应 Issue。
- 尽量保持小 PR；超过约 400 行 diff 时说明原因。
- CI 通过后才能合并。

### 3.3 CI 门禁

| Job | 内容 | 是否阻断 |
| --- | --- | --- |
| `web` | 格式检查、类型检查、lint、单测 + 覆盖率、契约测试、生产构建 | 是 |
| `server` | lint、后端测试 + 覆盖率、生产构建 | 是 |
| `e2e` | Playwright 浏览器流程（需配置 `E2E_ENABLED`） | 条件执行 |
| `worker` | Python Worker pytest | 是 |
| `secret-scan` | 已跟踪文件密钥扫描 | 是 |
| `dependency-audit` | `pnpm audit --prod` | 是 |

web/server job 会上传 `web-coverage`、`server-coverage` 报告；覆盖率暂不作为阈值门禁，先积累基线。

### 3.4 合并与发布

- 合并前：CI 通过、评审完成、无冲突、变更说明完整。
- 发布前：Docker 镜像构建成功，核心链路冒烟通过。
- 发布后：保留镜像 tag 与变更记录，出现异常可回滚。

## 4. 静态分析

### 4.1 已接入

- **Prettier**：`pnpm run format:check`，CI 中阻断；全仓库代码已统一格式化。
- **ESLint**：`educlaw-web` 与 `educlaw-server`。
- **TypeScript**：`tsc` / `pnpm run check:types`。
- **轻量密钥扫描**：`scripts/check-secrets.mjs`，扫描已跟踪文件中的常见密钥模式。

### 4.2 待接入

| 工具 | 用途 | 优先级 |
| --- | --- | --- |
| `pnpm audit` | 依赖漏洞 | P0（已接入并阻断） |
| 轻量密钥扫描 | 常见密钥模式 | P0（已接入并阻断） |
| Semgrep / CodeQL | SAST，发现注入、越权、敏感信息等问题 | P1 |
| Trivy | 容器镜像漏洞 | P1 |
| gitleaks | 全历史、规则更完整的密钥扫描 | P1 |

### 4.3 静态分析原则

- 先保证「新增问题不增加」，再逐步清理历史问题。
- 阻断级规则只保留高置信度问题，避免大量误报导致团队绕过门禁。
- 所有豁免必须写明原因、责任人和到期时间。

## 5. 测试策略

### 5.1 分层

| 层次 | 目标 | 当前状态 |
| --- | --- | --- |
| 单元测试 | 独立函数/模块，快速定位 | 前端 439 项、后端覆盖主要 service/route |
| 契约测试 | API 输入输出与前端调用约定 | 117 项通过 |
| 集成测试 | 数据库、对象存储、跨模块协作 | 已有，部分需显式开启 |
| Worker 测试 | Python 媒体 Worker 契约与适配器 | 268 项通过、3 项跳过，已纳入 CI |
| 关键链路冒烟 | 预览环境数据与 API 关键路径 | `smoke:preview`，23 项通过 |
| 浏览器 E2E | 登录、首页入口、推荐、仓库、工作流 Skill 节点 | Playwright 4 条用例通过，见 `e2e.md` |

### 5.2 必测场景

- 正常路径。
- 参数缺失、格式错误、越权访问。
- 重复请求与幂等。
- 版本冲突（409）与重新读取合并。
- 数据库/对象存储异常。
- 日志中不出现敏感信息。

### 5.3 覆盖率

当前基线（2026-11-18，`pnpm --filter <workspace> run test:coverage`）：

| 范围 | Statements | Branches | Functions | Lines |
| --- | --- | --- | --- | --- |
| `educlaw-web` | 27.34% | 28.06% | 22.45% | 29.06% |
| `educlaw-server` | 74.66% | 66.80% | 81.43% | 75.87% |

解读：

- server 覆盖率尚可，但仍需关注 Agent 版本、工作流、鉴权等核心分支。
- web 覆盖率偏低，主要因为页面、store 和交互组件缺少测试；这是下一阶段的主要补测方向。
- 覆盖率是辅助指标，不等于质量；不以「为覆盖率写测试」为目标，重点覆盖行为、边界和失败场景。
- 下一步目标：先把核心模块（Agent、Skill 版本、工作流、鉴权）提升到 60% 以上，再讨论全仓库阈值。

### 5.4 关键链路冒烟

已新增 `pnpm smoke:preview`（默认指向本地预览 `127.0.0.1:8081` / `127.0.0.1:18081`），检查：

- 首页可访问。
- `/livez`、`/readyz` 正常。
- `/lessons/index.json` 为 1404 节。
- 仓库 Skill 52 个、课例包 36 个、分析 Skill 14 个，课例包均为当前版本。
- 9 个学科教研 Agent + 3 个跨场景 Agent + 4 个方法 Agent 存在。
- 4 个预置包存在，课例容器版本已递增。

运行方式：

```bash
EDUCLAW_WEB_BASE=http://127.0.0.1:8081 \
EDUCLAW_API_BASE=http://127.0.0.1:18081 \
pnpm smoke:preview
```

2026-11-18 预览环境实测：23 项检查全部 PASS。

浏览器级 E2E 已建立：Playwright 覆盖登录、首页入口、推荐、仓库和工作流 Skill 节点，4 条用例通过；详见 `docs/software/e2e.md`。

## 6. 技术债务

| 文件 | 行数 | 主要问题 | 优先级 |
| --- | --- | --- | --- |
| `educlaw-server/src/services/package-service.ts` | 约 3590 | 包生成、rubric 抽取、导入导出、版本对比混在一起 | P1 |
| `educlaw-server/src/services/skill-version-service.ts` | 约 2057 | 仓库查询、版本分配、导出逻辑可继续分层 | P1 |
| `educlaw-web/src/pages/SkillFirstWorkspace.tsx` | 约 2417 | 页面编排与业务状态较多 | P2 |
| `educlaw-web/src/pages/WorkflowDemo.tsx` | 约 934 | 画布、节点库、配置面板可拆组件 | P2 |
| `educlaw-web/src/lib/studio-presets.ts` | 约 900 | 预置资产数据与推荐匹配可拆模块 | P2 |

重构原则：

1. 先补测试保护。
2. 小步修改，每次运行测试。
3. 重构不与大规模功能变更混在同一个 PR。
4. 在本文档记录债务、影响和计划。

## 7. 已知风险

### 7.1 依赖漏洞（已修复）

2026-11-18 修复前：`pnpm audit --prod` 报告 27 个漏洞（1 critical、15 high、9 moderate、2 low）。

修复后结果：

```text
No known vulnerabilities found
```

处理方式：

- **直接升级**：`adm-zip` 0.6.0 → 0.6.1、`compression` 1.8.0 → 1.8.2、`katex` 0.16.45 → 0.18.2。
- **传递依赖**：在 `pnpm-workspace.yaml` 的 `overrides` 中锁定 `qs` 6.16.1、`@xmldom/xmldom` 0.8.15、`@ai-sdk/provider-utils` 4.0.33、`proxy-addr` 2.0.8、`body-parser` 2.4.0、`postcss-selector-parser` 6.1.5、`zod` 4.6.6、`katex` 0.18.2。
- **验证**：web 439 项单测、117 项契约测试、server 1328 项测试、lint、类型检查、生产构建、`pnpm install --frozen-lockfile` 全部通过。
- **门禁**：CI 的 `dependency-audit` 已从 informational 改为阻断。

后续要求：

- 每次依赖升级后重新运行 `pnpm security:audit`。
- 关注 `express`、`@earendil-works/pi-ai` 等上游依赖的安全公告，避免 override 长期滞后。
- 上游发布兼容修复版本后，优先升级并清理不再需要的 override。

### 7.2 其他风险

- web 覆盖率基线 27.34%，核心模块仍需补测。
- 浏览器 E2E 依赖测试账号与预览环境，CI 中默认跳过；配置 `E2E_ENABLED`、`E2E_BASE_URL` 和账号凭据后启用。
- 已做常见密钥模式的历史扫描，未发现明显密钥；完整 gitleaks/Semgrep 仍未接入。
- 大文件重构尚未开始，修改成本会随功能增加而上升。

## 8. 工程度量

每周记录一次，先建立基线，不设虚假目标：

| 维度 | 指标 |
| --- | --- |
| 交付效率 | 任务完成周期、PR 周期、构建耗时、评审等待时间 |
| 代码质量 | 缺陷密度、核心模块覆盖率、静态分析问题数、重复代码比例、复杂度、技术债务 |
| 流程稳定性 | 构建失败率、测试失败率、变更失败率、缺陷逃逸率、回滚次数 |

度量结果用于调整流程和补测试，不作为个人绩效依据。

## 9. 责任分工

| 角色 | 职责 |
| --- | --- |
| Tech Lead | 门禁定义、依赖升级决策、风险优先级 |
| 模块负责人 | 本模块测试、静态检查、技术债记录 |
| Reviewer | 按 `code_review.md` 完成评审 |
| CI 维护人 | 维护 `ci.yml`、缓存、失败通知与门禁调整 |
| 全体成员 | 提交前自检、不提交密钥、不绕过门禁 |
---

## 10. 附录：代码质量检查与重构报告（2026-11-25）

日期：2026-11-25。分支：`codex/agent-skill-phase1`。重构前基线：`57d8705542850cd6d259a5ae560b218920c5f702`；重构后为本次工作区代码。

### 10.1 工具与扫描范围

项目已经配置前后端 ESLint。本次采用 **ESLint 10.5.0 + jscpd 4.0.5**，不需要部署 SonarQube。

- ESLint 使用各子项目现有配置，附加 `complexity: [warn, 15]`、`max-depth: [warn, 4]`。
- 范围为 `educlaw-server/src`、`educlaw-web/src`，排除 `*.test.*`。前后均为 315 个 ESLint 源文件；没有缩小扫描范围或关闭原有规则来改善指标。
- jscpd 检查同一范围内 TypeScript/TSX，最小重复块 5 行、70 tokens，排除测试、依赖、构建产物。其 sources 统计包含内嵌语言片段，不等于 ESLint 文件数。
- 本轮未扫描 Python、认证子项目、shared、openagent；结论仅适用于上述范围。

### 指标定义

老师允许使用 ESLint，而它没有 SonarQube 的 Bug / Code Smell 分类。本报告保留原始 JSON，并明确使用以下口径：

- **Bug 指标**：ESLint 规则元信息 `meta.type=problem` 的诊断数，属于潜在缺陷信号，不是已证实的业务 Bug 数。0 不代表系统不存在 Bug。
- **Code Smell 指标**：其余规则诊断数，包括复杂度、嵌套深度和可维护性问题。
- **lint 错误数**：severity=2 的诊断数，与上面的分类可能重叠，不能相加。例如本轮 `no-unused-expressions` 属于 suggestion 类型，同时以 error 级别报告。
- **圈复杂度**：ESLint `complexity` 默认算法。总体记录超过 15 的函数数，另列出本次修改的函数具体数值；新提取的函数仍参与全量扫描。
- **重复率**：jscpd `statistics.total.percentage`（重复行占比）；小于阈值的重复不会计入。

### 10.2 重构前后扫描结果

| 指标 | 重构前 | 重构后 |
| --- | ---: | ---: |
| Bug 指标 | 0 | 0 |
| Code Smell 指标 | 199 | 196 |
| lint 错误 | 1 | 0 |
| 圈复杂度 > 15 的函数 | 188 | 186 |
| 嵌套深度 > 4 的位置 | 8 | 8 |
| 重复代码块 | 37 | 37 |
| 重复行数 | 822 | 822 |
| 重复率 | 1.19% | 1.19% |

减少了 1 个 lint 错误和 2 个复杂度超标函数。重复率未变化；本次选项清洗去重规模低于 jscpd 检测阈值，不声称重复率下降。

### 扫描报告截图

以下是浏览器对实际扫描 JSON 汇总页的截图，并非 SonarQube 界面。汇总页由 `scripts/render-code-quality-report.mjs` 生成，指标均可追溯到同目录原始报告。

**重构前：**

![重构前 ESLint 与 jscpd 扫描报告](evidence/code-quality/before/scan.png)

**重构后：**

![重构后 ESLint 与 jscpd 扫描报告](evidence/code-quality/after/scan.png)

- [重构前汇总与报告入口](evidence/code-quality/before/report.html)、[原始指标](evidence/code-quality/before/summary.json)
- [重构后汇总与报告入口](evidence/code-quality/after/report.html)、[原始指标](evidence/code-quality/after/summary.json)
- 各目录同时保存后端/前端 `*-eslint.json`、`jscpd-report.json`；summary 保存生产源文件 SHA-256，便于核对版本。before 的哈希由原始基线提交补录，after 的哈希在扫描时读取。

### 10.3 本轮 Top 5 问题与重构对比

按阻断现有检查、业务影响和本次可安全完成的范围选择五项，属于本轮修复优先级，不宣称是全仓库复杂度最高的五个函数。为保持基本任务规模，本次没有拆分整个前端页面或重写对话系统。

### Q1：工作流试跑反馈使用副作用三元表达式

- 位置：`educlaw-web/src/pages/WorkflowDemo.tsx` 的 `execute`。
- 问题：成功/失败提示通过裸三元表达式执行，触发 `@typescript-eslint/no-unused-expressions`，导致现有 lint 不通过。
- 先补测试：`workflow-demo.test.tsx` 从真实页面输入任务并点击“整体试跑”，检查成功、业务失败、缺失错误信息的回退提示、网络异常后解除 busy 状态；只模拟画布和 API，不用源码字符串断言。
- 重构前：`report.status === 'succeeded' ? toast.success(...) : toast.error(...)`。
- 重构后：明确使用 `if / else`；模型请求、报告更新、错误提示与 `finally` 清理保持原有行为。
- 结果：该 lint 错误 1 → 0；函数复杂度 9 → 9。本项改善可读性和规则符合性，不虚报复杂度下降。

### Q2：工作流运行函数混合节点执行与运行生命周期

- 位置：`educlaw-server/src/services/workflow-service.ts` 的 `runWorkflow`。
- 问题：节点类型判断、循环模型调用、Skill 提示组装与报告持久化集中在一个函数内，复杂度 32。
- 先补测试：`workflow-service.test.ts` 验证开始/结束、LLM、固定版本 Skill、循环上下文传递、真假条件分支、模型异常脱敏、幂等重放，共 8 个用例。调用公开服务入口，数据库和模型使用 mock。
- 重构前：`runWorkflow` 内嵌一长段 `if / else` 执行全部节点。
- 重构后：提取 `executeWorkflowNode` 和 `executeLoopNode`；`runWorkflow` 保留鉴权后的版本读取、幂等查询、流转、trace 状态和最终入库。
- 结果：`runWorkflow` 复杂度 **32 → 19**；仍高于 15，后续可继续拆分报告状态处理，本轮不扩展范围。

### Q3：Rubric 内容截取的边界判断嵌套过多

- 位置：`educlaw-server/src/services/package-service.ts` 的 `collectRubricBlock`。
- 问题：遍历与 Markdown/编号标题的边界判断交织，复杂度 20。
- 先补测试：`package-service.rubric-cleanup.test.ts` 增加 3 个参数化用例，验证 Markdown/编号标题下保留 h4 细则、保留维度内容、停止收集后续章节。
- 重构前：循环中多层 `if` 判断标题级别、正文标识和编号章节。
- 重构后：提取 `isRubricBlockBoundary`；循环只负责收集和计数，保留“编号标题下 h4+ 仍属于正文”等原有规则。
- 结果：`collectRubricBlock` 复杂度 **20 → 7**。

### Q4：Skill 会话归属条件难以维护

- 位置：`educlaw-web/src/components/skill-workspace/skill-conversation-list.ts` 的 `isSkillConversationThread`。
- 问题：左右侧是否存在、是否属于当前 Skill、版本是否一致通过较长布尔表达式组合，复杂度 18。
- 先补测试：在既有单边历史用例基础上，增加拒绝 Agent 执行、缺失配置、混合版本，以及对比会话只需一侧命中的边界测试。
- 重构前：`!!(left || right) && (!left || ...) && (!right || ...) && (!left || !right || ...)`。
- 重构后：先取得有效绑定，再验证非空且每个绑定属于同一 Skill 和版本；保留 arena 分支的单侧命中逻辑。
- 结果：`isSkillConversationThread` 复杂度 **18 → 11**。

### Q5：三版引导问答重复清洗模型选项

- 位置：`educlaw-server/src/services/guided-creation-service.ts` 的 `parsePhrasing`、`parseStagePhrasing`、`parseEducationPhrasing`。
- 问题：三处重复数组判断、字符串过滤、去空格、去空项和最多四项的逻辑，后续修改容易不一致。
- 先补测试：增加 V2/V3 公共会话入口用例，输入空项、非字符串、首尾空格和超过四项的模型选项，检查清洗后完全一致。既有用例继续覆盖回退提问和默认选项。
- 重构前：三份独立清洗实现。
- 重构后：统一调用 `normalizeSuggestedOptions(value: unknown)`，各版本仍保留自己的问题校验和默认选项。
- 结果：清洗实现 **3 份 → 1 份**；两个相关函数复杂度分别 **27 → 26**、**30 → 29**。此重复低于 jscpd 阈值，全局重复率仍为 1.19%。

完整生产代码前后差异：[refactoring.patch](evidence/code-quality/refactoring.patch)。

### 10.4 测试顺序和验证证据

先新增测试并在原始生产代码上执行，再修改生产代码。初次运行遇到拉取新代码后 shared 构建过期和依赖未补齐，完成安装及 shared 构建后保存正式的通过日志。

| 验证 | 结果 | 证据 |
| --- | --- | --- |
| 重构前，3 个后端相关测试文件 | 53 / 53 通过 | [server-tests.txt](evidence/code-quality/before/server-tests.txt) |
| 重构前，2 个前端相关测试文件 | 10 / 10 通过 | [web-tests.txt](evidence/code-quality/before/web-tests.txt) |
| 重构后，7 个后端相关测试文件 | 70 / 70 通过 | [server-tests.txt](evidence/code-quality/after/server-tests.txt) |
| 重构后，2 个前端相关测试文件 | 10 / 10 通过 | [web-tests.txt](evidence/code-quality/after/web-tests.txt) |
| `pnpm lint` | 0 错误，2 个已有 Hooks 警告 | [lint.txt](evidence/code-quality/after/lint.txt) |
| `pnpm check:types` | 相对项目已存基线无新增错误；仍有 249 条历史诊断 | [typecheck.txt](evidence/code-quality/after/typecheck.txt) |
| `pnpm build` | shared、openagent、server、web 构建通过；前端有 chunk 大小提示 | [build.txt](evidence/code-quality/after/build.txt) |

本次新增 17 个回归用例。扩大验证时，发现 `package-service.rubric-actions.test.ts`、`package-service.repair.test.ts` 的 SQL mock 尚未适配已有的 `model` 列。用原始基线 `package-service.ts` 复现相同失败后，更新 mock 的 SQL 和参数位置，未修改数据库业务逻辑。[原始基线复现日志](evidence/code-quality/before/existing-rubric-test-failures.txt)。

这里的测试是本次相关模块测试；没有运行全部仓库测试、真实数据库集成测试或真实模型调用，不把局部验证描述为全项目测试通过。

### 10.5 复现方式

依赖安装后，在仓库根目录运行：

```sh
pnpm install --frozen-lockfile
pnpm build:shared
pnpm quality:test
pnpm lint
pnpm check:types
pnpm build
pnpm quality:scan after
pnpm quality:report
```

首次建立新基线、尚未重构时使用 `pnpm quality:scan before`。脚本会拒绝覆盖已有 before 基线，以防把重构后的数据误写成重构前。`quality:report` 需要 before/after 两份 summary。

截图是已提交目录中的 PNG；重新扫描或更改汇总页之后，需重新用浏览器打开对应 `report.html` 截图。原始报告、截图和文档应保持同一版本。

### 10.6 遗留项

当前仍有 186 个复杂度超标函数、8 处深层嵌套、2 个 Hooks 依赖警告及历史类型诊断。本次完成基本任务所选的 5 项，不通过关规则、隐藏文件或降低阈值消除历史问题。评审记录见 [code_review.md](code_review.md)。
