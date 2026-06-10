# AgentOS PRD

## 1. 产品定位

AgentOS 是一个本地优先的 AI 产品工厂。用户在 Web 页面里描述一个产品想法后，系统先让 PM/架构 Agent 与用户多轮确认意图，再生成 Brain 四件套，拆分可执行任务批次，调用 Codex CLI 执行任务，自动运行 Eval 和 review，失败时进入自修复循环，最后把每一批可审查结果发布为 GitHub draft PR。

AgentOS 的目标不是做一个简单任务列表，而是把“我想做一个产品”推进到“我可以打开、检查、运行、review、合并的真实项目”。用户应能随时监督每个项目的 Agent 是否在跑、运行多久、当前任务、日志、Eval、GitHub 发布计划和 token 花费。

## 2. 核心问题

- 用户的需求描述、技术栈设想和架构判断不一定合理，PM/架构 Agent 必须主动追问、反驳、收窄和推荐。
- AgentOS 不能只生成静态页面或薄 MVP，必须能推动真实项目，包括前端、后端、数据、并发、机器学习、Rust、Go、Docker Compose 等方向。
- Agent 执行可能失败、超时、卡住或只改一半，系统必须先自动诊断和自修复，再决定是否阻塞用户。
- 多个项目可能同时运行，项目列表和项目详情必须清晰显示运行状态，而不是让用户刷新页面猜。
- GitHub 发布必须可控：不允许无脑 `git add --all`，不允许自动合主分支，必须按批次创建可 review 的 draft PR。
- UI 质量必须稳定，所有由 AgentOS 生成或修改的前端项目都要遵守 taste-skill 和 impeccable 约束。

## 3. 目标

- 支持从 Web 创建项目：项目名、slug、默认父目录 `F:\`、本地文件夹、公开 GitHub 仓库、git 初始化。
- 创建项目时填写的描述自动进入 PM 对话，不要求用户重复输入。
- PM/架构 Agent 必须多轮确认需求；首次不能直接生成 PRD，必须提出与需求相关的追问。
- PM 必须对需求做压力测试：指出不合理范围、过早技术选型、第一版风险、验收边界和必要取舍。
- PM 必须推荐技术栈和架构，不得用“后续再定”“架构保密”等话术回避。
- 新项目生成完整 Brain 四件套；已有项目采用语义合并，保留原产品理解和结构体系。
- 首批支持项目类型：静态 HTML、Vite/React、Next.js、Node 服务、Python/FastAPI、Rust、Go、Docker Compose。
- AgentOS 能生成任务批次，并按顺序执行当前批次；批次内失败时先自动自修复，再重试原任务。
- 每批任务对应一个分支和一个 GitHub draft PR，不自动合并到主分支。
- 项目列表显示每个项目 Agent 是否运行、运行时长、当前任务、累计 token，并自动局部刷新。
- 项目详情提供一键启动、停止、打开项目 URL 的运行器。
- Agent、Tools 日志自动局部刷新，不刷新整个页面。
- 普通 Agent 工作流和 Startup 批次都要支持自动修复尝试，最多 3 次，超过后明确阻塞。
- Eval 和 review 发现问题时必须视为真实问题，进入修复循环，而不是忽略。
- 每次任务执行后记录命令、日志、diff summary、完整 diff、耗时、token 估算或真实 token。
- GitHub 发布只 stage 预览中已审查的可发布文件，排除 `.agent/`、`.env`、IDE 文件、依赖目录等本地私有文件。
- 删除 Web 项目时清理本地项目记录、相关 PM 对话/启动状态，并在可授权时删除对应 GitHub 仓库。

## 4. 非目标

- 当前不做多人 SaaS、权限系统、云端任务队列或团队协作。
- 当前不自动 merge PR；合并仍由用户在 GitHub review 后决定。
- 当前不承诺所有外部依赖服务都可用；不可用时必须给出清晰阻塞原因和自修复建议。
- 当前不把 GitHub token 存入数据库，只从本地环境变量读取。

## 5. 关键用户故事

- 作为用户，我能在 Web 首页创建一个项目，只输入名称和产品描述，AgentOS 自动创建本地文件夹和公开 GitHub 仓库。
- 作为用户，我能看到 PM/架构 Agent 不只是照抄我，而是指出需求问题、推荐技术栈，并持续追问直到 PRD 足够明确。
- 作为用户，我能查看 Brain 四件套，确认 PRD、Architecture、Roadmap、Backlog 都是根据我的需求写出的。
- 作为用户，我能让 AgentOS 自动生成第一批任务，并只执行当前批次；后续批次等当前批次无误后再继续。
- 作为用户，我能在项目列表看到哪个项目的 Agent 正在跑、跑了多久、当前任务是什么、累计 token 多少。
- 作为用户，我能在项目详情点击启动项目，AgentOS 自动识别技术栈并打开本地 URL 供我 review。
- 作为用户，当 Agent 执行失败、Eval 不通过或 Review 不通过时，系统会先自动创建修复任务、运行修复、复测，再决定是否阻塞我。
- 作为用户，我能在 Tools 和 Agent 页面看到 GitHub 发布计划，确认它不会把本地私有文件或无关改动提交上去。
- 作为用户，我能用同一个 AgentOS 同时监督多个项目，而不是一个项目运行时整个系统无法查看。

## 6. 产品流程

### 6.1 新项目

1. 用户在 `/projects/new` 输入项目名称和描述。
2. 系统生成 slug，默认在 `F:\` 下创建本地文件夹。
3. 如果用户保持默认授权，系统创建公开 GitHub 仓库，初始化 git 和 `main` 分支。
4. 系统把创建项目时的描述作为 PM 第一轮需求。
5. PM/架构 Agent 首轮必须追问，不得直接生成 Brain。
6. 用户回答后，PM 可以继续追问，也可以在信息足够时确认产品定义、推荐架构并进入生成。
7. 系统生成 Brain 四件套和首批任务。
8. 用户授权运行首批任务后，AgentOS 顺序执行任务、Eval、自 review、自动修复、重试。
9. 当前批次通过后，系统创建一个 draft PR。

### 6.2 已有项目

1. 用户连接已有非空仓库或从项目详情进入 Startup。
2. 系统读取已有 Brain、README、package、源码结构和 GitHub remote。
3. PM 识别这是增量需求，不用新需求覆盖原产品理解。
4. Brain 更新采用语义合并：保留原 PRD/架构/路线图，只加入本次确认的新目标。
5. 任务只追加或调整与本次需求相关的 backlog 和当前批次。

### 6.3 批次执行

- 每个批次有任务集合、运行状态、Eval 状态、修复状态和发布状态。
- Startup 首批默认只运行 TODO 任务，不重跑 DONE/BLOCKED/IN_PROGRESS。
- 任务失败、Agent 失败、Eval 失败或 Review 失败时，自动创建 `AUTO_REPAIR` 任务。
- 自动修复成功并通过 Eval 后，原任务回到 TODO 并重跑。
- 每个原任务最多 3 次自动修复；超过后标记 BLOCKED 并保留失败证据。
- 批次全部通过后创建 draft PR。

## 7. 技术栈推荐要求

PM/架构 Agent 必须根据需求推荐技术栈，首批项目类型全部支持：

- 静态 HTML：适合本地可打开、轻交互、验证信息架构和视觉质量。
- Vite/React：适合复杂前端状态、组件化交互、仪表盘和可视化。
- Next.js：适合需要 SSR、SEO、服务端路由、内容管理或全栈能力的产品。
- Node 服务：适合 API、WebSocket、worker、队列和实时后端。
- Python/FastAPI：适合数据分析、机器学习、CSV/模型实验、异步任务入口。
- Rust：适合本地文件、索引、扫描、性能敏感逻辑、CLI 或 Tauri 桌面核心。
- Go：适合高并发服务、监控、指标采集、网关、长时间运行 worker。
- Docker Compose：适合多服务编排、数据库/队列/服务组合和部署验收。

PM 可以反对用户提出的技术栈，但必须解释原因并给出替代方案。

## 8. UI 质量要求

- 所有前端项目必须使用 taste-skill 和 impeccable 作为默认设计和 review 约束。
- 不允许产出只有标题、卡片和假数据的普通 MVP。
- 第一版也必须有领域化数据、真实交互、筛选/搜索/详情/空状态、响应式布局、焦点状态和可访问性。
- AgentOS 自己的页面必须中文化，避免乱码、横向溢出、表单不可理解、日志不可监督。

## 9. GitHub 发布要求

- 发布前必须有 preview：分支、base、commit message、PR 标题、PR body、将发布文件、排除文件、阻塞项。
- 不允许 `git add --all`。
- 只能 stage preview 中审查过的可发布文件。
- 默认创建 draft PR。
- 复用同 head/base 的已打开 PR。
- 不自动合主分支。
- 删除项目时，如果有 GitHub URL 且 token 授权可用，应删除对应 GitHub 仓库，避免同名项目再次创建冲突。

## 10. 监控与遥测

- 项目列表必须自动刷新项目状态，不刷新整个页面。
- 每个项目显示 Agent 状态、运行时长、当前任务、累计 token。
- Agent 运行历史显示命令、日志、Codex 最终结果、diff summary、完整 diff、耗时、token。
- 当 run 没有真实 token 时，系统可以基于日志和命令做估算，并明确按估算展示。

## 11. 验收标准

- `npm run lint` 通过。
- `npm test` 通过。
- `npm run build` 通过。
- 浏览器 review 覆盖 `/projects`、`/projects/new`、项目详情、Startup、Tasks、Agent、Tools、Eval、Repair。
- 移动端关键页面无横向溢出。
- 项目运行器能启动、停止、显示 URL。
- `/api/projects` 能返回 activeRun、latestRun、累计 token 和任务运行计数。
- 普通 Agent 写入失败、Eval 失败或 Review 失败时，会创建自动修复任务，并最多尝试 3 次。
- Startup 批次不会重跑已完成任务。
- GitHub 发布 preview 无可发布改动时禁用发布，有改动时只发布可审查文件。

## 12. 后续高难度项目方向

AgentOS 自身稳定后，应启动 10 个不同技术方向的大项目作为真实压测样本：

- Go 高并发服务监控台。
- Rust 本地文件索引/搜索工具。
- Python/FastAPI 机器学习实验管理台。
- Docker Compose 多服务编排实验室。
- Next.js 内容/社区平台。
- Vite/React 高交互数据可视化工具。
- Node 实时任务队列和 WebSocket 控制台。
- 小游戏或仿真类交互项目。
- 本地 AI 知识库/论文导航产品。
- 多源数据采集和质量审核系统。

这些项目不是为了凑数量，而是为了压测 AgentOS 的 PM、任务拆解、技术栈判断、运行器、Eval、自修复和 GitHub 发布闭环。

