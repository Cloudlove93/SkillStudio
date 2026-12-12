# InnoSkill V2.1 部署验收

## 发布前检查

1. **部署接线。** 使用同一待发布版本的 API 和 Web 构建产物，运行仓库现有 `db:init`，设置 `ADAPTIVE_CREATION_ENABLED=true`。确认测试老师能用已配置的模型，API 已接入带所需模型的 PDF 解析器。 [PDF 部署说明](../../python/adaptive_pdf/README.md)
2. **主流程与改编。** 从真实入口上传代表性教学材料，核对出处、采纳候选、预览、保存并用 Pi Run 加载该版本。用代表性底稿核对所选版本、获准文件和保存结果。选择样本时覆盖本次启用的材料与改编入口。
3. **兼容与回退。** 复用待发布提交的自动回归证据，确认旧创建入口和固定版本 Run/Test 可用。若需暂停新入口，可关闭该开关。已创建草稿仍可继续访问。

发布时记录源码版本、目标环境、通过的用例和未通过的项目。容量验证按预期使用量安排。目标环境采用多副本时，验证该拓扑下的取消、在途重启和草稿恢复。当前功能代码已有本地回归和构建结果，目标环境尚未部署验收。

## 2026-12-03 隔离容器验收

从当前工作树构建 Linux API 和 Web 镜像。容器首启发现底稿合并所需的 `node-diff3` 已安装，但编译产物所在目录缺少依赖链接。补上链接后，基础镜像和带 OCR 的验收镜像均通过启动检查。Compose 将创建开关传给 API，并为 API 和数据库初始化选择同一个镜像。

验收使用隔离的 PostgreSQL 17、MinIO 和 Nginx。OCR 环境复用本地预置的依赖和模型，解析脚本及依赖清单的哈希与工作树一致。Web 返回入口和编译后的静态资源，API 的就绪检查同时通过数据库和对象存储。未附带测试教师身份的 PDF 请求返回 401。

| 验收项 | 结果 |
| --- | --- |
| 中文扫描 PDF | 约 16 秒。保留第 1 页第 5 段的 `0.75`。 |
| 十页原生 PDF | 约 29 秒。保留第 10 页表 2 第 2 行的 `-0.5`。 |
| 共创与持久化 | 提交教师手稿，Nginx 转发的 SSE 总结到达完成事件，确认保存后重开得到同一版本。 |
| 关闭新入口 | 另一 API 进程关闭开关后拒绝新建，仍能读取已保存的共创会话和版本。 |

本次用合成教师身份验证容器接线。真实模型回归另见 [五态共创验收](./adaptive-creation-v21-followup.md#五态共创验收)。现有 8081 预览服务仍运行此前的镜像，目标环境登录网关与实际部署拓扑待验收。

## 既有本地冒烟记录

2026-12-02 核对基线 `5fea3be0fb7be04a6a19fc2b7720e9ee599c8a5d`。以下本地数据来自隔离的 PostgreSQL、合成材料和模拟模型。

在基线的干净检出中安装锁定的依赖，构建共享包，然后运行以下命令。PostgreSQL 数据只保存在本轮容器的临时文件系统内，端口由 Docker 在环回地址上自动分配。使用 Bash 执行。

```bash
pnpm run build:shared
(
  set -eu
  validation_db=$(docker run -d --rm --tmpfs /var/lib/postgresql/data \
    -p '127.0.0.1::5432' -e POSTGRES_USER=fixture -e POSTGRES_PASSWORD=fixture \
    -e POSTGRES_DB=innoskill_adaptive_test m.daocloud.io/docker.io/library/postgres:17)
  trap 'docker stop "$validation_db" >/dev/null' EXIT
  for attempt in {1..40}; do
    if docker exec "$validation_db" pg_isready -h 127.0.0.1 -U fixture >/dev/null; then
      break
    fi
    sleep 1
  done
  docker exec "$validation_db" pg_isready -h 127.0.0.1 -U fixture
  validation_endpoint=$(docker port "$validation_db" 5432/tcp)
  TEST_ADAPTIVE_DATABASE_URL="postgres://fixture:fixture@${validation_endpoint}/innoskill_adaptive_test" \
    pnpm --filter educlaw-server exec vitest run \
      src/services/adaptive-creation-service.integration.test.ts \
      src/routes/adaptive-materials.test.ts src/harness/pi-sdk-regression.test.ts
)
```

本轮定向回归中，PostgreSQL 持久化、Pi SDK 和使用模拟解析器的上传路由共 37 项通过。可使用 [`python/adaptive_pdf/README.md`](../../python/adaptive_pdf/README.md) 生成合成扫描件、原生十页 PDF 与加密件，设置 `ADAPTIVE_PDF_TEST_FIXTURES`、解析器路径和模型目录后执行两项真实解析路由测试。基线在 Windows 原生环境的两个真实解析用例均返回 503。隔离子进程的环境不包含 Windows 用户目录，Docling 导入时无法解析 `Path.home()`。

工作树补齐 Windows 用户目录环境后，在同时运行 Linux OCR 时，用默认每请求 50 秒解析时限通过了 8 项，十页原生 PDF 返回 504。单独复跑时，设置测试专用的 `ADAPTIVE_PDF_TIMEOUT_MS=100000` 后 9 项全部通过。另用默认时限单独复跑真实解析用例并通过，多个请求合计耗时 50.26 秒。

本地 Linux PDF 扩展镜像中的 `parse_pdf.py` 与基线 Git blob 相同。使用关闭容器网络的本地镜像、基线编译产物和环回 HTTP 入口，实际路由从扫描件提取 5 条证据，保留第 1 页 `0.75 分`，耗时 11.68 秒。从十页原生 PDF 提取 24 条，保留第 10 页表 2 第 2 行 `-0.5 分` 和尾页标记，耗时 25.26 秒。匿名、坏文件、加密文件以及超出配置页数或输出量的请求返回可区分的错误。

另在基线源码与锁定依赖上运行单服务进程烟测。用真实 PostgreSQL 17.10 和本地模拟 SSE 模型，调用创建动作、创建服务和 Pi Run/Test 服务。每个批次发送四次有效 Run/Test 与一次预计被拒绝的额外请求，沿用基线配置的 Pi 并发值 4。混跑批次在提交 Run/Test 前让六次文本材料分析与六次预览请求到达模型。夹具在取得处理槽后约 120 ms 发出首个内容、约 180 ms 返回终态。p95 按成功的 Run/Test 请求计算。

| 本地负载 | 批次 | Run/Test 成功 | 预计的 `RUN_BUSY` | 分析完成 / 预览确认保存 | 首个有效内容 p95 | 终态 p95 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Run/Test 单跑 | 8 | 32 | 8 | 0 / 0 | 155.9 ms | 222.5 ms |
| 与创建混跑 | 8 | 32 | 8 | 48 / 48 | 154.3 ms | 219.8 ms |
| 同工作区多个草稿混跑 | 2 | 8 | 2 | 12 / 12 | 153.5 ms | 219.8 ms |
| 模拟供应商四个处理槽混跑 | 3 | 12 | 3 | 18 / 18 | 677.0 ms | 743.8 ms |

注入四个处理槽的批次里，Run/Test 提交时有四个创建请求在处理、八个在模拟队列里。成功 Run/Test 的模型排队 p95 为 536.7 ms。该排队由夹具模拟。模拟 503 后可重新分析并保留材料。单进程上取消预览和 Run 都观察到模型流关闭，取消或失败后的两次 Run 重试成功。并发重复确认保存只写入一个版本。短时样本的延迟只用于检验测试设计和确认隔离故障表现。

## 按部署条件补充的环境检查

- 发布清单应标识源码 SHA、API 与 Web 镜像摘要、解析器模型与依赖版本、数据库版本、网关形态、副本数及各副本的 CPU 和内存。开启创建需要 API 进程拿到 `ADAPTIVE_CREATION_ENABLED=true`。仓库默认 Compose 使用基础 API 镜像，解析器需通过 [`python/adaptive_pdf/Dockerfile`](../../python/adaptive_pdf/Dockerfile) 派生镜像或等价离线供应接入。用真实入口对每个副本分别验证创建能力和中文 OCR 页表出处。
- 逐副本核对环境值与具备权限的探测结果。核验网关请求体、JSON 请求体、上传和解析超时，以及 Pi SSE 首个内容、心跳、断线重连与流结束。单次原始 PDF 上传与把抽取证据提交给创建流程是两个请求，分别计时和归因。
- Pi 并发准入、运行记录、PDF 忙碌状态和创建分析去重由各进程维护。创建预览通过 PostgreSQL 修订和租约协调跨进程取消与恢复，执行进程负责中止模型连接。按实际副本拓扑复核取消和重启，分别观察草稿状态及上游连接。
- `deepseek-flash` 是基线使用的模型名。DeepSeek 文档列出的默认上限是每账号每模型 2,500 个 Flash 并发请求和 500 个 V4 Pro 并发请求。一次模型请求从发出到响应完成占用一个连接。同一账号的多把 Key 共用该账号额度。普通账号下各 `user_id` 也合并计数。超过并发额度会返回 429，发送过快也会触发 429。SSE 保活注释可能出现在模型正文之前。验收应由操作者确认实际账号额度、余额和账户分布，记录模型状态、推理等待、首个内容、token 和取消后的连接关闭。 [DeepSeek 并发与隔离](https://api-docs.deepseek.com/quick_start/rate_limit/) · [错误码](https://api-docs.deepseek.com/quick_start/error_codes/) · [模型](https://api-docs.deepseek.com/quick_start/pricing/)

## 按预期用量选择的负载用例

按实际教师工作流组织迭代。创建覆盖开始或续作、材料上传或复用、分析、采纳、预览、确认保存。Run 和 Test 分别覆盖提交、事件流到终态和持久化历史。上传占比、文件页数与大小、材料版本分布、长证据回读次数和老师停留时间来自代表性样本。为 `create`、`run`、`test` 设置各自的到达率，同场启动并标记流量，按创作迭代中的 PDF 路径再拆分上传指标。用预置好的测试包、会话和合成教师作答。提供固定版本和相同输入用于比较，避免把测试账户准备时间计入负载。

| 阶段 | 运行方式 | 通过所需证据 |
| --- | --- | --- |
| 烟测 | 少量固定迭代。先创建和 Run/Test 单独运行，再在同一时间段重叠 | 创建保存及教学规则完整，Run/Test 终态、消息、来源和数据库记录一致。检查监控能定位本次运行 |
| 正常与峰值 | 用 `constant-arrival-rate` 分别重放 Run/Test 单跑和同输入的创建混跑。根据实际到达率设定典型和峰值流量，保留文本、原生 PDF 与扫描件三类混合样本 | 各路径成功率和 p50、p95、p99，Run/Test 首个有效内容和终态，数据库状态。记录观察到的实际到达率、应用及模型并发、共享帐号分布和差值 |
| 突发与恢复 | 用 `ramping-arrival-rate` 探测逐步加压与突然增长，回落到基线后继续观察恢复 | 记录达到哪个负载点时出现排队、明确忙碌响应或超时，观察恢复时间、排队消退和数据库连接归还。负载生成器的 `dropped_iterations` 单独报告 |
| 持续负载 | 在实测有业务代表性的高峰保持一轮持续负载，覆盖业务高峰窗口与关键回收周期 | 观察 p95 漂移、内存、CPU 限制命中、容器重启、解析进程、数据库连接池和抽取积压。重复测试以排除偶发波动 |
| 取消、配额和多副本 | 对可控供应商夹具注入 429、503、慢响应或断开，对 OCR 施加忙碌和取消。分别在同一副本及不同副本执行请求与取消，并重复提交、断开重连、在途重启、保存后重放。真实供应商常态检验用许可的账户与预算 | 追踪同一迭代在网关、应用、解析与供应商的表现。确认迟到结果不会改写取消后的状态，重复保存只留一个版本，重启后草稿可恢复。保存、传输取消、SSE 重连和历史恢复分别出证 |

k6 的开放到达模型可以保持发起节奏，便于观察系统变慢时是否积压。固定并发用户模型适合复现老师等上一操作完成后继续操作的节奏。把两项结果与各自的负载参数一起归档。设计 `gracefulStop` 时覆盖实际在途时长，避免将负载工具截断误判为应用故障。 [k6 负载类型](https://grafana.com/docs/k6/latest/testing-guides/api-load-testing/) · [开放与封闭负载](https://grafana.com/docs/k6/latest/using-k6/scenarios/concepts/open-vs-closed/) · [丢弃迭代](https://grafana.com/docs/k6/latest/using-k6/scenarios/concepts/dropped-iterations/) · [优雅停止](https://grafana.com/docs/k6/latest/using-k6/scenarios/concepts/graceful-stop/)

验收阈值以已有服务目标、同环境 Run/Test 单跑基线及用户量预期为输入。业务不变量直接纳入失败条件，延迟、错误率、测试工具调度损失、资源和成本门槛随测试清单留档。分别统计应用 `RUN_BUSY`、`RUN_CACHE_FULL`、`ADAPTIVE_PDF_BUSY`、供应商 429、其他上游错误、客户端取消和超时。用 SSE 客户端记录首个非空正文事件与终态，同时保留 HTTP 首字节和心跳的时间点。保存去重和取消后回收使用自定义指标。 [k6 阈值](https://grafana.com/docs/k6/latest/using-k6/thresholds/) · [k6 HTTP 指标](https://grafana.com/docs/k6/latest/using-k6/metrics/reference/) · [k6 SSE 扩展](https://grafana.com/docs/k6/latest/extensions/explore/)

选用与目标拓扑和教师用量相符的场景。记录测试版本、流量配置和对照结果，出现问题时保留可定位到相应环节的去敏追踪。
