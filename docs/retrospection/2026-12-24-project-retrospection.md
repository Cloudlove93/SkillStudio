# SkillStudio 项目复盘总结

> 日期：2026-12-24
> 范围：对照课程仓库规范与项目交付物，基于现有文档、验收记录、代码质量证据、提交历史及交叉用户测试结果整理。

## 一、迭代与里程碑回顾

| 阶段 / 主题 | 时间 | 主要产出与事实依据 |
| --- | --- | --- |
| 需求、调研与架构设计 | 前期至 2026-12-17 | 完成问题定义、功能/非功能需求、用户故事（[docs/requirements/](../requirements/functional_spec.md)），技术调研与文献批判分析（[research.md](../algorithm/research.md)），以及六层技术栈、核心链路与 Coze 式工作流设计（[architecture.md](../software/architecture.md)）。 |
| 运行时与工作台验收 | 2026-10-16 ~ 2026-11-06 | 完成 `@openagent/core` 阶段一与可恢复运行验收（[2026-10-16-pi-core-stage1.md](../acceptance/2026-10-16-pi-core-stage1.md)、[2026-10-16-resumable-skill-runs.md](../acceptance/2026-10-16-resumable-skill-runs.md)）及 P2 工作区与对话真实 PostgreSQL/HTTP 验收（[2026-11-06-p2-workspace-chat.md](../acceptance/2026-11-06-p2-workspace-chat.md)）。 |
| 代码质量检查与重构 | 2026-11-25、2026-12-17 | 完成 Top 5 代码质量问题重构与评审（[code_quality.md](../software/code_quality.md)、[code_review.md](../software/code_review.md)），留存前后扫描与补丁证据（[evidence/code-quality/](../software/evidence/code-quality/refactoring.patch)），并于 2026-12-17 复扫与收敛工作流复杂度（`d27f893`）。 |
| UI 体验与自适应创建加固 | 2026-12-11 ~ 2026-12-23 | 完成交接走查（[2026-12-11-innoskill-handoff-walkthrough.md](../acceptance/2026-12-11-innoskill-handoff-walkthrough.md)）、PR #10 与 PR #11 合入，修复主干合并后的版本对比/规范路由（`fd4e23e`）、运行页视口裁剪与移动端布局（`55484c8`）、服务端 LLM 回退与多模态单测（`2fd3439`）以及自适应创建 `tool_choice` 强制重试（`bfe750f`）。 |
| 测试与交叉用户测试 | 第 11 周 ~ 2026-12-24 | 沉淀单元测试（[tests/unit/test_cases.md](../../tests/unit/test_cases.md)）与集成/端到端测试（[tests/integration/test_cases.md](../../tests/integration/test_cases.md)），并完成对 `Edu-ProMAIC` 的 33 题交叉用户测试与截图留痕（[用户测试表-学生版.md](../../tests/Edu-ProMAIC_agent_demo_user_test/用户测试表-学生版.md)）。 |

## 二、做得好的地方（Keep）

1. **先补回归测试、再做重构并留存实证**：在 [code_review.md](../software/code_review.md) 记录的 Top 5 重构中，先补充并验证基线回归测试，再实施拆解与抽象，并完整保存扫描前后 JSON、报告截图与 `refactoring.patch`（80 个相关模块用例通过，lint 错误归零）。
2. **不可变版本快照、CAS 与幂等设计清晰**：Agent 配置与 Skill 绑定固化于包版本快照，结合 `agentRequestId` 幂等与 `expectedUpdatedAt` 版本 CAS（冲突返回 409），避免历史会话漂移和并发覆盖（见 [architecture.md](../software/architecture.md)）。
3. **文档与实现双向可追踪**：需求、用户故事、架构、原型线框、代码质量与测试用例均附有对应源码模块路径与复跑方式，便于评审和后续交接。

## 三、问题与经验教训（Problem & Lessons Learned）

1. **缺少 CI 自动化门禁（风险 R09）**：[.github/workflows/README.md](../../.github/workflows/README.md) 仍为占位目录，PR 合并依赖人工执行 lint/test/build，存在遗漏回归检查或误用旧证据的风险。
2. **主干合并后仍出现 UI 与运行时回归**：从提交历史看，`fd4e23e`（合并后恢复 Skill 版本对比与规范 Agent URL）、`55484c8`（修复运行页视口裁剪与移动端布局）、`2fd3439`（修复多模态单测并补充服务端 LLM 回退）和 `bfe750f`（强制 `tool_choice` 并增加重试）均是在集成后才暴露并修复的问题，说明合并前冒烟检查与真实依赖联调需要前移。
3. **文档链接与技术栈描述出现漂移**：此前 [communication_mgmt_plan.md](../mgmt/communication_mgmt_plan.md) 与 [risk_mgmt_plan.md](../mgmt/risk_mgmt_plan.md) 中保留了本机 `/Users/...` 绝对路径（且引用了两份未入当前主干的文件），[code/backend/README.md](../../code/backend/README.md) 仍将 `educlaw-server` 误写为 FastAPI。本次复盘已一并修正。
4. **真实依赖联调与类型检查基线清理滞后**：部分验收仍区分模拟服务与真实依赖范围，且类型检查沿用增量基线，尚未做到零警告清零；后续需在关键节点安排真实认证、数据库与模型的端到端联调。

## 四、评审与交叉测试反馈汇总

### 4.1 代码评审（[code_review.md](../software/code_review.md)）

- 共记录 6 项发现（R1–R6）：R1（副作用三元表达式违反 lint）、R2（`runWorkflow` 复杂度 32 → 19）、R3（`collectRubricBlock` 复杂度 20 → 7）、R4（`skill-conversation-list.ts` 复杂度 18 → 11）、R5（引导问答选项清洗重复）、R6（既有 Rubric SQL mock 过期）。上述问题均已修复并复核通过。
- 待补充项：当前记录为改动自检，如课程要求独立同学互审，需补充审核者姓名、日期、意见和复核结果。

### 4.2 交叉用户测试启发（[用户测试表-学生版.md](../../tests/Edu-ProMAIC_agent_demo_user_test/用户测试表-学生版.md)）

本组（TanTeam）对被测作品 `Edu-ProMAIC` 完成 33 题实测（21 通过、12 部分通过、0 不通过、0 未覆盖）。其中暴露出的共性体验问题同样适合作为 SkillStudio 的设计自检项：

- **窄屏与弹层防遮挡**：抽屉底部操作与弹窗翻页按钮在半屏/窄屏下需独立滚动与高度约束（对应 I2、H8）。
- **输入校验与键盘焦点连贯**：空输入/未选选项提交需有明确行内提示，发送后保持输入框焦点（对应 H5、A8）。
- **等待反馈与中止控制**：慢响应场景需有加载状态/超时提示和中途停止入口（对应 H1、H3、A6）。
- **高风险提示分级**：医疗、金融、安全等场景应区分领域与风险等级并给出清晰行动指引（对应 A4）。

## 五、后续改进项（Action Items）

| 改进项 | 责任角色 | 优先级 | 验证标准 |
| --- | --- | --- | --- |
| 将 lint、unit test、build 接入 GitHub Actions PR 门禁，替换 `.github/workflows/` 占位目录 | 工程维护 / 协调人 | 高 | PR 自动触发检查并留下成功运行记录（关闭 R09） |
| 补充独立同学代码互审记录 | 评审同学 + 作者 | 中 | 在 `docs/software/code_review.md` 记录互审人、日期、意见与复核结论 |
| 逐步清理类型检查增量基线与 `code_quality.md` 遗留高复杂度函数 | 前后端负责人 | 中 | 类型检查诊断与重复率/复杂度扫描报告较基线下降 |
| 将交叉测试发现的 4 类共性体验项纳入 SkillStudio 验收清单（窄屏滚动、空提交提示、加载/停止控制、风险分级） | 前端负责人 / 测试 | 中 | 完成对应场景浏览器实测并保留截图或测试记录 |
| 定期检查文档相对路径与 `code/` 映射描述一致性（并核对 `problem_definition.md` 末尾 GitHub Projects / Issues 勾选状态） | 文档协调人 | 低 | 仓库内无本机绝对路径断链，文档与实际技术栈一致 |
