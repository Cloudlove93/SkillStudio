# 第 11 周集成与端到端测试用例 · Skill 仓库和版本回退

仓库分页使用同一个输入字段验证等价类和边界值。端到端用例从教师在仓库中打开 Skill 开始，经过编辑、比较和回退，最后重新打开页面核对持久化结果。配套的[单元测试用例](../unit/test_cases.md)记录了优化确认和版本操作规则。

## 环境与测试数据

按[部署说明](../../docs/software/deployment.md)启动测试工作台、API 和 PostgreSQL 17，准备已登录的教师测试账号 A、B。接口请求通过工作台使用的认证入口发送。以下场景使用固定的教学文本，执行时无需触发模型生成。

| 数据组 | 准备方法 | 用途 |
| --- | --- | --- |
| 仓库 A | 在隔离测试库为 A 准备恰好 101 个可见且来源互异的活跃 Skill，命名为“分页课例-001”至“分页课例-101”，保存其 ID 清单。B 另有“仅 B 可见”一项。翻页期间保持数据固定 | IT-01 至 IT-09 核对页长、完整性与用户归属 |
| 课堂提问 Skill | 在另一组独立数据中，A 拥有“课堂提问”且只有 v1。在有效 `SKILL.md` 的教学步骤中保留“先请学生解释理由。”，保存完整 v1 原文。每次重跑从这份基线开始 | E2E-VER-01 编辑、比较、回退与刷新 |

## 仓库分页的等价类与边界值

**关联需求**为 FR-01、FR-05、US-01、US-08 和 NFR-14。接口为 `GET /api/skills/repository`。在以下各行使用账号 A 的同一会话和“仓库 A”数据组，从首页开始请求。

`limit` 可省略，默认值为 100。有效输入为 1 至 100 的十进制整数字符串，不带前导零，代表值取 25。无效输入分为低于下限、高于上限和格式错误三类。上下界分别取相邻三值 **0、1、2** 和 **99、100、101**。[接口校验](../../educlaw-server/src/routes/skills.ts)

| 用例编号 | 用例名称 | 前置条件 | 测试步骤 | 输入数据 | 预期结果 | 优先级 |
| --- | --- | --- | --- | --- | --- | --- |
| IT-01 | 下界外一位 | 仓库 A | 请求首页，检查状态和错误码 | `?limit=0` | HTTP 422，`code=INVALID_ARGUMENT` | 高 |
| IT-02 | 下界 | 仓库 A | 请求首页并读取条目及游标 | `?limit=1` | HTTP 200，1 项，`nextCursor` 为非空字符串 | 高 |
| IT-03 | 下界内一位 | 仓库 A | 请求首页并计数 | `?limit=2` | HTTP 200，2 项，均在 A 的 ID 清单内 | 中 |
| IT-04 | 有效等价类与连续翻页 | 仓库 A | 请求首页，再将每次返回的 `nextCursor` 原值作为下页 `cursor`，保持页长直至游标为空 | `?limit=25` | 五页均为 HTTP 200，页长依次为 25、25、25、25、1，末页游标为 `null`。合并后 101 个 ID 互异且与 A 的清单完全相同 | 高 |
| IT-05 | 上界内一位 | 仓库 A | 请求首页并计数 | `?limit=99` | HTTP 200，99 项，存在下一页游标 | 中 |
| IT-06 | 上界 | 仓库 A | 请求首页，使用返回的游标请求下一页 | `?limit=100` | HTTP 200，首页 100 项，第二页仅 1 项且游标为 `null` | 高 |
| IT-07 | 上界外一位 | 仓库 A | 请求首页，检查状态和错误码 | `?limit=101` | HTTP 422，`code=INVALID_ARGUMENT` | 高 |
| IT-08 | 格式错误 | 仓库 A | 分别发送小数、字母、显式空值及带前导零的数，逐次记录响应 | `?limit=2.5`、`?limit=abc`、`?limit=`、`?limit=01` | 四次均为 HTTP 422，`code=INVALID_ARGUMENT` | 中 |
| IT-09 | 省略字段使用默认值 | 仓库 A | 分别省略字段和显式传 100，比较首页 | 无查询参数、`?limit=100` | 均为 HTTP 200，返回同样的 100 个 ID，顺序相同 | 中 |

## E2E-VER-01 教师修改提问规则后恢复原版

| 用例编号 | 用例名称 | 前置条件 | 测试步骤 | 输入数据 | 预期结果 | 优先级 |
| --- | --- | --- | --- | --- | --- | --- |
| E2E-VER-01 | 编辑、比较并回退课堂提问规则 | A 已登录，使用“课堂提问 Skill”数据组，浏览器连接真实 API 和隔离数据库 | 执行下表步骤 1 至 5，每步核对结果 | v1 原文，新增规则“再请同伴给出一个反例。” | 回退后当前是新的 v3，正文等于 v1，v2 的反例规则仍可查阅 | 高 |

该场景覆盖[功能规格 E2E-03](../../docs/requirements/functional_spec.md#5-典型端到端验收场景)中的历史版本回退环节，对应 FR-09、US-16、US-17 和 NFR-06。

| 步骤 | 教师操作 | 通过条件 |
| --- | --- | --- |
| 1 | 打开 Skill 仓库，在“课堂提问”卡片的操作菜单中选“版本管理”，预览 v1 | 列表仅有 v1 且标为当前。正文含“先请学生解释理由。”，无反例规则 |
| 2 | 在预览中选“编辑 SKILL.md”，在原教学步骤末尾新增一行“再请同伴给出一个反例。”，保留其余正文和文档头，点“保存为新版本” | 新版预览显示 v2 和新增规则。关闭预览后，v2 标为当前，v1 仍在列表中 |
| 3 | 在 v1 行点“对比”，选择 v2 为对比版本，随后返回版本列表 | 基准为 v1，目标为 v2，差异把反例规则显示为新增行。仅查看差异后仍只有两个版本 |
| 4 | 在 v1 行点“回退”，点“创建新版本并回退”。预览 v3，点“编辑 SKILL.md”，复制源码与 v1 基线逐行比对，保持原样并关闭 | 列表出现 v3 且标为当前，同时保留 v1、v2。v3 的完整源码与保存的 v1 原文一致 |
| 5 | 刷新浏览器，从仓库再次打开该 Skill 的版本管理，逐一预览 v1、v2、v3 | 列表仍恰有三个版本，当前仍是 v3。仅 v2 包含反例规则，v1、v3 内容一致。保存版本列表与对比截图作为证据 |

## 执行记录

2026-12-03 在代码基线 `974b628` 运行了下列自动化回归。接口测试使用替身返回仓库数据，组件测试使用替身处理版本请求。当次环境中 Docker 引擎已停止，也没有运行中的本地 PostgreSQL，IT-01 至 IT-09 的完整数据库场景和 E2E-VER-01 的浏览器流程均为**未执行**。

| 关联场景 | 已运行的测试 | 结果 |
| --- | --- | --- |
| IT-01 至 IT-09、版本读写 | [Skill 接口](../../educlaw-server/src/routes/skills.test.ts)、[仓库查询](../../educlaw-server/src/services/skill-version-service.repository.test.ts)、[版本服务](../../educlaw-server/src/services/skill-version-service.test.ts) | 3 个文件，35 项通过 |
| E2E-VER-01 的前端步骤 | [版本列表规则](../../educlaw-web/src/components/skill-workspace/skill-version-state.test.ts)、[版本管理组件](../../educlaw-web/src/components/skill-workspace/version-management.test.tsx) | 2 个文件，15 项通过，与单元文档中的前端回归为同一次运行 |

在仓库根目录复跑对应测试。

```sh
pnpm --filter educlaw-server exec vitest run src/routes/skills.test.ts src/services/skill-version-service.repository.test.ts src/services/skill-version-service.test.ts
pnpm --filter educlaw-web exec vitest run src/components/skill-workspace/skill-version-state.test.ts src/components/skill-workspace/version-management.test.tsx
```

## 2026-12-24 补测

代码基线为 `f5e205c`。本次在 Windows 使用 Node.js 24.22.1、PostgreSQL 17.12 和 Chrome 159。临时测试服务仅监听本机，注入测试身份，使用实际业务路由、独立数据库和本次构建的前端。外部统一登录不在验证范围内。

| 场景 | 结果 | 证据 |
| --- | --- | --- |
| IT-01 至 IT-09 | 9 项通过。页长 25 得到 25、25、25、25、1，页长 100 得到 100、1。101 个 ID 与预置清单一致，未混入 B 的记录。6 种非法参数均返回 422。 | [逐项响应检查](../../docs/acceptance/evidence/retest-20261224/pagination.json) |
| E2E-VER-01 | 通过。在当前界面从技能库进入主页，打开“版本”，预览 v1、编辑保存 v2、对比并回退。刷新后重新进入仓库，当前为 v3，v1 与 v3 逐字一致，只有 v2 含新增规则。 | [浏览器读取的三份源码](../../docs/acceptance/evidence/retest-20261224/browser.json) · [版本差异](../../docs/acceptance/evidence/retest-20261224/03-compare.png) · [刷新后列表](../../docs/acceptance/evidence/retest-20261224/04-after-refresh.png) |
| 原有自动化回归 | 以上命令涉及的后端 3 个文件 36 项通过，前端 2 个文件 18 项通过。 | [后端](../../docs/acceptance/evidence/retest-20261224/server.txt) · [前端](../../docs/acceptance/evidence/retest-20261224/web.txt) |

首次准备的 v1 正文过短且缺少必需章节，保存时正确返回 422。按用例前置条件补齐有效的 SKILL.md 后，使用新的隔离数据库从头执行。版本正文另与数据库中的三条快照逐一核对。
