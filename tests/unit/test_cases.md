# 第 11 周单元测试用例 · Skill 优化与版本管理

教师根据一条教学回答调整 Skill 时，哪一版草稿可以保存？保存请求重试会产生几个版本？以下用例检查这两条业务规则，以及版本管理界面应允许哪些操作。分页输入的等价类、边界值和浏览器端到端场景见[集成与端到端测试用例](../integration/test_cases.md)。

课程依据为[第 198 页实践任务](https://bettermorn.github.io/IntelligentSWEPractice/courseware/198)和[课件中的用例模板](https://github.com/bettermorn/IntelligentSWEPractice/blob/main/courseware/pages/part4test.md#编写测试用例文档规范模板)。需求编号沿用[功能规格](../../docs/requirements/functional_spec.md)和[用户故事](../../docs/requirements/user_stories.md)。

## 测试环境与数据

从仓库根目录安装锁文件指定的依赖后运行 Vitest。确认策略使用固定的模型试运行结果，确认服务使用可注入写入故障的内存事务替身。版本列表规则使用三个内存对象。每条用例从独立的初始状态开始。

- **优化草稿**：目标为 `skill-one`，修订号为 2，草稿校验通过，状态为 `test_ready`。默认试运行使用原回答上下文（`recorded_context`）且选中目标 Skill。
- **保存操作**：测试 Package 的当前版本 ID 为 10，版本号为 v1，已有一个版本。有效确认可产生 ID 为 11 的 v2。版本 ID 与版本号分别核对。
- **版本列表**：v3 为当前版本，v2 为正常历史版本，v1 已废弃。传给界面的初始顺序为 v2、v1、v3。

## 核心逻辑用例

UT-01 至 UT-08 对应 FR-08、US-14/15，检查试运行证据和确认保存。UT-09 至 UT-10 对应 FR-09、US-16/17/18，检查历史版本展示和操作资格。

| 用例编号 | 用例名称 | 前置条件 | 测试步骤 | 输入数据 | 预期结果 | 优先级 |
| --- | --- | --- | --- | --- | --- | --- |
| UT-01 | 评分偏低时仍可人工确认 | 当前修订已完成有效试运行 | 将质量评价设为有改进项，调用确认策略 | 三个样本仅一个通过，`qualityGate.passed=false` | `getAnswerSkillConfirmIssue` 返回 `null`，允许进入确认流程 | 高 |
| UT-02 | 缺少试运行时拦截确认 | 草稿内容有效 | 清空试运行结果，调用确认策略 | `testResult=null` | 返回 `kind=draft`，提示缺少已测试草稿 | 高 |
| UT-03 | 旧试运行不能证明新修订有效 | 已测试修订 2 | 将当前修订推进到 3，再用旧结果确认 | `revision=3`，`testedRevision=2` | 返回 `kind=draft`，提示当前修订需要重新试运行 | 高 |
| UT-04 | 未选中目标 Skill 时拦截确认 | 原回答使用自动选择，无固定版本 | 用另一个 Skill 的选择结果调用确认策略 | 目标 `skill-one`，实际选中 `skill-two` | 返回 `kind=draft`，原因指向未选中目标 Skill | 高 |
| UT-05 | 采纳修改后清除旧试运行 | 修订 2 已试运行 | 传入已采纳的草稿与修改历史，计算下一状态 | `currentRevision=2`，新 Diff 的正文为 `new draft` | 修订为 3，状态为 `draft_ready`，新 Diff 保留，`testResult` 与 `testFailure` 均为 `null` | 高 |
| UT-06 | 相同确认重试只生成一个版本 | 当前为 v1，修订 2 可确认 | 连续提交两次同一确认，比较返回值和版本数 | 相同幂等键、修订及版本说明 | 两次返回相同，当前版本 ID 为 11，共两个版本 | 高 |
| UT-07 | 同键改写版本说明触发冲突 | 第一次确认已生成 v2 | 保留幂等键，更改说明后再次确认 | 第二次说明为 `A different note.` | 抛出 `AnswerSkillOptimizationConflictError`，版本数仍为 2 | 高 |
| UT-08 | 确认中途写入失败可回滚 | 当前为 v1，每次独立重置事务替身 | 分别在三个写入点注入故障，每次发起一次确认 | 新版本插入、Package 当前指针更新、优化记录更新 | 三次均报错。每次仅余 v1，当前 ID 仍为 10，优化状态为 `test_ready`，最终版本 ID 为空 | 高 |
| UT-09 | 按版本号展示可见历史 | 使用三个版本的列表 | 分别关闭、开启“含已废弃版本”的筛选参数并读取列表 | `includeDiscarded=false`、`true` | 返回顺序分别是 [v3, v2] 和 [v3, v2, v1] | 中 |
| UT-10 | 保护当前及已废弃版本 | 使用同一列表，当前 ID 为 v3 | 逐个检查能否回退、能否废弃 | v3 当前、v2 正常历史、v1 废弃 | 两项操作对 v3 均为假，对 v2 均为真，对 v1 均为假 | 高 |

## 执行与核对

UT-01 至 UT-05 使用[确认策略测试](../../educlaw-server/src/services/answer-skill-optimization-policy.test.ts)，UT-06 至 UT-08 使用[确认事务测试](../../educlaw-server/src/services/answer-skill-optimization-confirm.test.ts)，UT-09 至 UT-10 使用[版本列表规则测试](../../educlaw-web/src/components/skill-workspace/skill-version-state.test.ts)。一个参数化测试可检查多个输入，一条自动化测试也可能包含多个文档断言。

在仓库根目录运行以下命令。

```sh
pnpm --filter educlaw-server exec vitest run src/services/answer-skill-optimization-policy.test.ts src/services/answer-skill-optimization-confirm.test.ts
pnpm --filter educlaw-web exec vitest run src/components/skill-workspace/skill-version-state.test.ts src/components/skill-workspace/version-management.test.tsx
```

**本次结果（2026-12-03，代码基线 `974b628`）**：后端策略和确认事务两个文件分别通过 7 项和 14 项测试。前端两个文件共通过 15 项，其中版本列表规则 4 项、版本管理组件 11 项。

## 核心规则覆盖率

本次把两个直接作出业务判定的文件列为统计范围。课程的 60% 目标按**每个文件的行覆盖率**判定，同时列出分支以便复核。确认服务的数据库写入、其余业务模块和整仓覆盖率另行统计。

| 被测源码 | 已覆盖行 / 可执行行 | 已覆盖分支 / 总分支 | 行覆盖率是否达到 60% |
| --- | --- | --- | --- |
| [回答优化确认与修订策略](../../educlaw-server/src/services/answer-skill-optimization-policy.ts) | 25 / 30（83.33%） | 37 / 42（88.09%） | 达到 |
| [版本列表与操作资格](../../educlaw-web/src/components/skill-workspace/skill-version-state.ts) | 5 / 5（100%） | 6 / 6（100%） | 达到 |

覆盖率在基线源码的临时副本中采集。环境为 Windows x64、Node.js 24.22.1、Vite 7.3.2、Vitest 与 V8 覆盖率插件 4.1.7。后端仍有 5 行未命中，例如优化已有关联的最终版本时的拒绝分支。

复测时，在独立工作副本中安装与 Vitest 同版的覆盖率插件，然后在根目录运行下列命令。每次运行分别生成该模块的 `coverage/coverage-summary.json`，按表中源码文件核对分子和分母。

```sh
pnpm --filter educlaw-server --filter educlaw-web add -D -E @vitest/coverage-v8@4.1.7
pnpm --filter educlaw-server exec vitest run src/services/answer-skill-optimization-policy.test.ts src/services/answer-skill-optimization-confirm.test.ts --coverage.enabled --coverage.provider=v8 --coverage.include=src/services/answer-skill-optimization-policy.ts --coverage.reporter=json-summary
pnpm --filter educlaw-web exec vitest run src/components/skill-workspace/skill-version-state.test.ts --coverage.enabled --coverage.provider=v8 --coverage.include=src/components/skill-workspace/skill-version-state.ts --coverage.reporter=json-summary
```
