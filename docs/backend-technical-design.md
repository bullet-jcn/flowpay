# FlowPay 后端技术设计方案 V0.1

**文档类型：** Backend Technical Design  
**项目：** FlowPay 企业跨境收付款 SaaS  
**技术定位：** Next.js + Express + PostgreSQL 的模块化单体架构  
**当前阶段：** M1-B 登录与企业上下文，准备推进 B4 前后端联调  
**文档状态：** 已讨论方案的集中整理；具体实现以代码和后续评审为准

---

## 1. 项目背景与后端职责

### 1.1 业务定位

FlowPay 是面向跨境商户的企业收付款与资金管理平台。

系统有两类使用者：

- **B 端商户：** 登录后台、管理企业成员、创建收款请求、查看付款及结算进度、查询资金流水。
- **C 端付款客户：** 通过公开付款链接查看付款要求和支付指引，无须注册商户账号。

V1 分两个资金方向：

**方向 A（优先实施）**

客户通过模拟银行渠道支付 USD → Provider 通知到账 → 系统确认付款 → 模拟 USDC 结算 → 商户查看结算结果。

**方向 B（M4 实施）**

客户发送 Sepolia 测试网 USDC → 链上确认 → 模拟 USD 银行结算。

项目不提供真实银行资金托管，不将模拟结算展示成真实到账。

### 1.2 后端核心职责

后端负责六件事：

1. **身份认证：** 用户登录、Session、退出、会话撤销。
2. **企业权限：** 用户属于哪些企业，以及能执行什么操作。
3. **业务数据：** 收款请求、付款记录、结算记录。
4. **业务规则：** 金额校验、状态转换、重复请求处理。
5. **外部集成：** Provider 通知接入与模拟结算。
6. **可靠性：** 数据库事务、错误处理、审计、日志、测试。

核心原则：**前端负责交互和展示，Express 负责业务规则，PostgreSQL 保存权威数据。**

---

## 2. 系统总体架构

```text
Browser
  │
  ├── B端商户后台
  └── C端公开付款页面
           │
           ▼
    Next.js / React
           │ HTTPS / JSON
           ▼
      Express API
           │
    ┌──────┴──────────┐
    │                 │
 Authentication   Business Modules
    │                 │
 Session/RBAC      Controller
                      │
                    Service
                      │
                   Repository
                      │
                    Prisma
                      │
                  PostgreSQL

Provider Simulator
        │
        ▼
   Provider Adapter
        │
        ▼
   Payment / Settlement Service
```

### 2.1 架构决策

采用 **Modular Monolith（模块化单体）**。

整个系统只有一个主要 Express 业务后端，但内部根据业务领域划分模块。

不将认证、收款请求、付款、结算过早拆成独立微服务。

选择原因：

- 当前业务规模不需要微服务增加部署、通信和一致性成本。
- 各模块仍然具有明确边界。
- PostgreSQL 事务能够处理当前阶段的跨模块数据一致性需求。
- 后续出现性能或团队协作瓶颈时，可以进一步拆分。

### 2.2 技术栈

| 层级 | 技术 | 用途 |
|---|---|---|
| 运行环境 | Node.js + TypeScript | 后端执行环境 |
| Web Framework | Express | HTTP 接口及中间件 |
| Database | PostgreSQL | 持久化关系型数据 |
| ORM | Prisma | 类型安全的数据访问 |
| Migration | Prisma Migrate | 数据库结构版本管理 |
| Authentication | Better Auth（暂定） | 登录与 Session |
| Validation | Zod 或已有统一校验方案 | 请求参数和数据结构验证 |
| Local Infrastructure | Docker Compose | 本地 PostgreSQL 等服务 |
| CI | GitHub Actions | 类型检查、测试和构建 |

版本号和实际库配置以仓库为准。

---

## 3. 后端目录与分层设计

目标目录结构：

```text
apps/api/
├── prisma/
│   ├── schema.prisma
│   └── migrations/
├── src/
│   ├── app.ts
│   ├── server.ts
│   ├── config/
│   ├── middleware/
│   ├── infrastructure/
│   │   ├── database/
│   │   ├── logging/
│   │   └── providers/
│   ├── modules/
│   │   ├── auth/
│   │   ├── companies/
│   │   ├── payment-requests/
│   │   ├── payments/
│   │   ├── settlements/
│   │   ├── dashboard/
│   │   └── transactions/
│   └── generated/
│       └── prisma/
└── package.json
```

这是目标结构，不代表当前代码已存在全部目录。

### 3.1 业务分层

**Controller**

接收 HTTP 请求、读取参数、调用 Service，并返回响应。

不在 Controller 中堆积复杂业务规则。

**Service**

实现业务逻辑，例如：

- 当前企业能否创建收款请求？
- 金额是否合法？
- 付款是否已经确认？
- 付款确认后是否需要创建结算记录？

**Repository**

封装数据库读写，例如查询企业成员、创建付款请求、保存状态。

底层使用 Prisma Client。

**Provider Adapter**

隔离不同支付服务商的请求、通知与状态格式。模拟 Provider 也通过同一边界接入。

### 3.2 典型业务调用

创建收款请求：

```text
POST /api/v1/companies/:companyId/payment-requests
  → Session Authentication
  → Company RBAC
  → Request Validation
  → PaymentRequest Controller
  → PaymentRequest Service
  → PaymentRequest Repository
  → Prisma Client
  → PostgreSQL
  → 返回创建结果
```

### 3.3 Middleware 规划

- 请求 ID 与基础日志
- JSON 请求解析
- 统一参数校验
- 认证检查
- 企业权限检查
- 错误处理
- 必要的限速及安全防护

避免在每个 Controller 中重复实现认证和权限判断。

---

## 4. 数据库设计

### 4.1 数据建模原则

1. 每个核心业务实体拥有稳定的主键。
2. 通过外键管理表间关联。
3. 使用唯一约束防止不合法重复记录。
4. 对高频查询建立必要索引。
5. 金额使用精确十进制类型，不依赖 JavaScript 浮点数进行权威资金计算。
6. 保留必要的创建时间、更新时间和业务操作记录。
7. 重要历史记录不能因为员工离职或退出公司而直接丢失。

### 4.2 核心实体关系

```text
User ───< CompanyMember >─── Company
 │                               │
 │ createdBy                     │ companyId
 ▼                               ▼
 PaymentRequest <────────────────┘
       │
       ├────────< Payment
       │
       └────────< Settlement

ProviderEvent
       │
       └── 关联外部付款与结算事件
```

`<` 表示一对多关系。

一家公司可以有多名员工，一个用户也可以属于多家公司；`CompanyMember` 是用户和企业的关联表。

一个收款请求可以有多笔付款记录，也可能有多条结算处理记录。

### 4.3 认证与企业表

**User**

由选定认证库的用户模型管理，包含用户 ID、邮箱、名称等资料。

**Session / Account**

由认证库管理登录会话和认证凭据。不要重复创建一套独立认证数据模型。

**Company**

| 字段 | 作用 |
|---|---|
| id | 企业唯一 ID |
| name | 企业名称 |
| status | ACTIVE / SUSPENDED / CLOSED |
| createdAt | 创建时间 |
| updatedAt | 更新时间 |

**CompanyMember**

| 字段 | 作用 |
|---|---|
| id | 成员记录 ID |
| companyId | 企业外键 |
| userId | 用户外键 |
| role | OWNER / FINANCE / VIEWER |
| status | ACTIVE / DISABLED |
| createdAt | 加入时间 |

约束：`(companyId, userId)` 联合唯一。

员工退出某家公司时，优先停用成员关系，不删除其创建的历史业务记录。

### 4.4 收款请求表

**PaymentRequest**

建议字段：

- `id`
- `companyId`
- `createdBy`
- `requestedAmount`
- `paymentCurrency`
- `settlementCurrency`
- `status`
- `publicToken` 或安全的公开令牌标识
- `expiresAt`
- `createdAt`
- `updatedAt`

公开付款令牌需要足够随机、可撤销，并避免暴露企业内部权限与敏感信息。

收款请求的生命周期与实际到账进度应分开表达。

例如：

- 生命周期：OPEN / CLOSED / CANCELLED
- 到账进度：UNPAID / PARTIAL / FULLY_PAID / OVERPAID

到账进度可以根据已确认付款聚合计算，避免创建多个相互矛盾的状态来源。

### 4.5 付款表

**Payment**

| 字段 | 含义 |
|---|---|
| id | 内部付款 ID |
| paymentRequestId | 对应收款请求 |
| provider | 支付渠道 |
| providerPaymentId | 外部付款标识 |
| amount | 实际付款金额 |
| currency | 实际付款币种 |
| status | PENDING / CONFIRMED / FAILED |
| confirmedAt | 确认时间 |

一个 1,000 USD 的收款请求可能分别收到 600 USD 和 400 USD，两条记录都应保留。

银行 USD 演示流程先由客户申报转账。此时记录为 `PENDING`，确认金额为空。具有所在企业收款权限的商户用转账参考号核对，并填写本次模拟到账金额后，记录转为 `CONFIRMED`。累计到账只计算已确认记录。

必须区分：

- 请求金额
- 实际收到的金额
- 已确认金额
- 已结算金额

### 4.6 结算表

**Settlement**

建议字段：

- `id`
- `paymentRequestId`
- `amount`
- `feeAmount`
- `currency`
- `status`
- `providerReference`
- `createdAt`
- `completedAt`

状态：

PENDING → PROCESSING → COMPLETED

同时支持明确的失败状态 FAILED，以及失败后的重试或人工处理。

结算记录的具体粒度（每笔付款还是按请求汇总）需要在 M2 设计结算规则时最终确定。

M4 的 Sepolia USDC 演示方向按每笔确认付款生成一条 USD 模拟结算。确认付款和创建结算在同一个数据库事务内完成，`Settlement.paymentId` 的唯一约束确保重复核验只结算一次。结算保留演示汇率、费率、总额、手续费、净额和完成时间。当前演示汇率为 1:1，商户承担 0.5% 手续费。先将结算总额四舍五入到美分，再按总额计算并舍入手续费，净额等于总额减手续费。

新建的 Sepolia 收款单允许复用测试钱包地址。C 端在调用 USDC 的 `transfer` 时，将公开收款单编号附在交易输入末尾。Express 同时校验交易输入和到账事件，因此相同地址、相同金额的收款单仍可独立确认。已发出的旧链接继续接受原格式转账，交易哈希仍只能登记一次。

### 4.7 外部事件表

**ProviderEvent**

存储收到的外部通知：

- `id`
- `provider`
- `eventId`
- `eventType`
- `payload`
- `receivedAt`
- `processedAt`
- `processingStatus`

对 `(provider, eventId)` 建立唯一约束。

目的：防止同一个 Provider 事件重复到达后，产生两次付款确认或两次结算。

---

## 5. 认证与企业权限设计

### 5.1 登录认证

V1 采用：

- 邮箱和密码登录。
- 成熟认证库负责密码哈希和验证。
- 服务端 Session。
- HttpOnly Cookie 传递会话凭证。
- Session 由服务端验证、过期和撤销。

浏览器不自行决定当前用户是否真实登录。

登录成功后，通过 `/api/v1/me` 获取当前用户和企业成员信息。

### 5.2 企业上下文

一个用户可以属于多家公司，并且拥有不同角色。

前端选择当前 `companyId`，后端重新校验该用户是否为这家公司的有效成员。

例如：

`GET /api/v1/companies/C001/payment-requests`

不能因为浏览器传入 C001，就直接允许读取 C001 的数据。

### 5.3 RBAC 角色设计

| 操作 | OWNER | FINANCE | VIEWER |
|---|---|---|---|
| 查看企业收款记录 | 允许 | 允许 | 允许 |
| 创建收款请求 | 允许 | 允许 | 不允许 |
| 查看资金流水 | 允许 | 允许 | 允许 |
| 管理企业成员 | 允许 | 不允许 | 不允许 |
| 修改高风险结算信息 | 需要专项权限与安全验证 | 默认不允许 | 不允许 |

具体权限矩阵在相关功能开发前确认。

前端隐藏按钮只是改善体验，**真正的授权必须由 Express 执行**。

### 5.4 认证与授权错误

- `401 Unauthorized`：未登录、Session 无效。
- `403 Forbidden`：已认证，但没有对应操作权限。
- `404 Not Found`：资源不存在；某些场景下也可用于避免暴露跨租户资源是否存在。

敏感接口需要会话管理、限速、CSRF 防护、审计及必要的重新认证机制。

---

## 6. API 设计

统一前缀：

`/api/v1`

响应 JSON，金额在 API 中使用十进制字符串。

### 6.1 认证和企业

| 方法 | 路径 | 用途 |
|---|---|---|
| GET | `/api/v1/me` | 当前用户与所属企业 |
| GET | `/api/v1/companies/:companyId` | 企业信息 |

登录、退出及会话 API 的实际路径由最终认证库集成方式确定。

### 6.2 收款请求

| 方法 | 路径 | 用途 |
|---|---|---|
| GET | `/api/v1/companies/:companyId/payment-requests` | 收款请求列表 |
| POST | `/api/v1/companies/:companyId/payment-requests` | 创建收款请求 |
| GET | `/api/v1/companies/:companyId/payment-requests/:id` | 收款详情 |
| POST | `/api/v1/companies/:companyId/payment-requests/:id/cancel` | 取消收款请求 |

列表支持 `page`（1–10000，每页 20 条）、`status`（`OPEN` 或 `CLOSED`，省略时查询全部）及 `sort`（`newest` 或 `oldest`，默认 `newest`）。返回 `{ paymentRequests, pagination }`，其中 `pagination` 包含 `page`、`pageSize` 和 `hasNextPage`。以创建时间和请求 ID 排序。未登录返回 `401`，企业不可访问返回 `403`，查询参数无效返回 `400 INVALID_PAYMENT_REQUEST_LIST_QUERY`。

创建接口校验登录、企业成员权限、金额及币种，并要求发送 `Idempotency-Key` 请求头。键允许使用 1–128 个字母、数字、连字符或下划线，例如 UUID。每次新建使用新键，同一次提交重试时复用原键。

幂等键在同一企业内唯一。首次创建返回 `201` 和 `{ "id": "..." }`。同一操作者用同一个键提交相同金额及币种时，返回相同的 `201` 和记录 ID。金额按十进制值比较，例如 `125.50` 和 `125.5` 等价。同一企业内用同一个键提交不同内容或由其他操作者提交时，返回 `409 IDEMPOTENCY_KEY_CONFLICT`。键缺失或格式无效时，返回 `400 INVALID_IDEMPOTENCY_KEY`。

详情接口返回 `{ paymentRequest }`，包括请求 ID、请求金额、付款和结算币种、状态、创建时间、更新时间及可选的到期时间。请求金额是十进制字符串，时间为 ISO 8601 字符串。未登录返回 `401`。请求不存在或不在当前企业的可访问范围内，统一返回 `404 PAYMENT_REQUEST_NOT_FOUND`。

### 6.3 C 端公开 API

| 方法 | 路径 | 用途 |
|---|---|---|
| GET | `/api/v1/public/pay/:token` | 获取有限的公开付款信息 |
| POST | `/api/v1/public/pay/:token/report-transfer` | 申报已转账，返回待核对或当前到账进度 |

C 端不返回商户内部用户、账户权限、完整资金流水及无关敏感数据。

受保护的商户详情可返回 `publicPaymentPath`。公开链接使用独立的随机 UUID，并支持当前 USD → USDC 演示方向。公开接口返回应付金额、付款币种、可选到期时间、独立的转账参考号和到账进度。无效、已关闭、已过期或所属企业已停用的链接统一返回 `404 PAYMENT_LINK_NOT_FOUND`，响应禁止缓存。

商户列表通过 `hasPendingTransfer` 标示待核对请求，商户详情可读取付款记录。当前企业的 OWNER 或 FINANCE 可调用 `POST /api/v1/companies/:companyId/payment-requests/:id/payments/:paymentId/confirm`，请求体为以字符串表示的 `amount`。这是手工确认模拟到账的入口。

### 6.4 后续业务接口

M2：

- Provider 通知接入
- 付款记录及状态查询
- 结算进度查询

M3：

| 方法 | 路径 | 用途 |
| --- | --- | --- |
| GET | `/api/v1/companies/:companyId/dashboard` | 模拟银行 USD 的累计已确认金额、笔数、近期到账和待核对请求 |
| GET | `/api/v1/companies/:companyId/transactions` | 按当前企业查询已确认的模拟银行 USD 到账 |
| GET | `/api/v1/companies/:companyId/transactions/export` | 导出同一筛选范围内的已确认记录 |

总览金额由已确认的付款记录汇总。流水采用 UTC+8 自然日，`from` 和 `to` 均为可选的 `YYYY-MM-DD`，包含开始日和结束日。列表按确认时间和付款 ID 倒序，每页 20 条。CSV 时间为 UTC，最多导出 5,000 条。上述接口校验有效企业成员关系。

Provider 模拟触发接口必须限制在受控演示或开发环境中，不能被公开匿名调用。

---

## 7. 付款与结算流程

### 7.1 第一条资金业务链

```text
商户创建 PaymentRequest
        ↓
产生公开付款链接
        ↓
客户查看付款指引
        ↓
模拟 Provider 产生到账事件
        ↓
验证事件来源及唯一性
        ↓
保存 ProviderEvent
        ↓
创建 / 更新 Payment
        ↓
确认付款金额
        ↓
创建模拟 Settlement
        ↓
处理结算状态
        ↓
商户查看详情与资金进度
```

### 7.2 状态管理原则

付款确认和结算完成是两件事。

例如：

客户已支付 1,000 USD，不代表商户已经完成 USDC 结算。

前端应该分别显示：

- 付款已确认。
- 结算处理中。

后端是状态的唯一权威来源。

### 7.3 幂等性和事务

同一个 Provider 通知可能发送多次。

应利用事件唯一约束、数据库事务和明确的状态转换规则，保证重复通知不会重复确认付款或重复生成结算。

例如处理付款通知时：

1. 校验事件。
2. 判断是否已经处理。
3. 在数据库事务内记录事件并更新付款。
4. 保证失败后不会出现一半成功、一半失败的不一致数据。

对外部 Provider 调用不能简单假设与 PostgreSQL 操作处于同一个原子事务中；需要在 M2 设计可恢复的执行及重试流程。

---

## 8. 数据访问与金额规则

### 8.1 Prisma Client

Express 通过 Prisma Client 完成：

- `findUnique`：查询唯一记录。
- `findMany`：列表查询。
- `create`：创建记录。
- `update`：更新记录。
- 关系查询：查询企业及成员。
- Transaction：保证相关数据库操作的原子性。

复杂查询必要时可使用 SQL，不强制所有逻辑通过 ORM API 表达。

### 8.2 金额处理

- PostgreSQL 使用 `NUMERIC` / Prisma Decimal 等精确十进制表示。
- API 中将金额传递为字符串。
- 根据币种精度校验金额。
- USD 与 USDC 的金额精度、单位转换必须明确。
- 不直接使用 JavaScript 浮点数执行权威金额计算。
- 手续费、汇率与结算金额由后端计算和校验。

---

## 9. 错误处理、日志与安全

### 9.1 错误处理

统一错误响应结构，至少包含：

- 稳定的错误码。
- 可供前端展示的安全文案。
- 请求追踪 ID。

避免把数据库 SQL、堆栈、内部连接地址及认证敏感信息直接返回客户端。

### 9.2 日志和审计

普通技术日志用于排查请求失败与服务异常。

审计记录用于追踪：

- 谁进行了操作。
- 属于哪家公司。
- 操作了什么对象。
- 操作时间和结果。
- 必要的变更前后信息。

不得在日志中记录明文密码、Session 凭证和不必要的敏感数据。

### 9.3 多租户安全

业务查询必须关联当前企业和有效成员权限。

对于收款请求等资源，不能先仅通过全局 ID 查到记录，就直接返回给用户。

需要验证该资源所属公司与当前授权企业一致。

---

## 10. 开发环境、数据库迁移与交付

### 10.1 本地开发

- Next.js、Express 通过 pnpm Workspace 运行。
- PostgreSQL 使用 Docker Compose。
- PostgreSQL 数据通过 Docker Volume 持久化。
- DBeaver 用于查看数据库结构与业务数据。
- Prisma 负责数据库访问与迁移。

### 10.2 数据库迁移流程

```text
修改 schema.prisma
      ↓
生成 migration.sql
      ↓
检查数据库变更 SQL
      ↓
应用开发环境迁移
      ↓
通过 DBeaver / 测试验证
      ↓
Git PR / Code Review
      ↓
其他环境执行已经审核的迁移
```

避免通过 DBeaver 手工修改正式业务表，却不提交迁移记录。

### 10.3 CI / 测试

基础检查：

- TypeScript 类型检查。
- Lint。
- Build。
- 关键模块自动化测试。

后续补齐：

- API 集成测试。
- 登录与 Session 验证。
- 跨企业权限测试。
- 金额与状态转换测试。
- Provider 重复通知测试。
- 数据库迁移验证。

生产环境迁移需考虑备份、权限控制、兼容性和失败处理。

---

## 11. 按已冻结的开发里程碑执行

### M0：项目初始化

Monorepo、Next.js、Git 基础。

### M1：工程基础与首条业务链

**M1-A：** 共享 Layout 与路由。

**M1-B：** 登录与企业上下文。

- B1：Express、PostgreSQL、Prisma 基础。
- B2：认证与 Session。
- B3：企业上下文与 RBAC。
- B4：前端接入、联调与测试。

**M1-C：** 创建收款请求、列表、详情，接入真实 API 和 PostgreSQL。

**M1-D：** 完成首条业务链的必要测试与交付评审。

### M2：模拟付款与结算

C 端付款指引、Provider 通知、多次付款、结算状态、详情刷新。

### M3：总览与资金流水

Dashboard 汇总、待办、近期收款、资金活动、导出。

### M4：第二条资金方向与上线准备

Sepolia USDC → 模拟 USD 结算，完善异常处理、安全、日志、CI/CD 和部署验证。

---

## 12. 待进一步评审的技术决策

以下内容尚不应视为已经实现或最终确定：

- 认证库实际版本及数据库适配配置。
- 公司角色矩阵的详细权限。
- 结算是按单笔付款还是按收款请求聚合执行。
- 付款状态与结算状态的完整转换规则。
- 公开 Token 的生命周期和撤销方式。
- Provider 重试、失败补偿与异步队列的引入时机。
- Redis、BullMQ 是否在实际性能和可靠性需求出现时加入。
- 生产部署平台、网络架构及监控方案。

这些问题在对应里程碑评审，不提前增加无必要的复杂度。

---

## 13. 后端开发完成标准

一个后端功能不能只以「接口能够返回 200」作为完成标准。

至少需要：

1. 业务规则清晰。
2. 数据模型合理。
3. 认证与权限正确。
4. 正常和异常输入都能处理。
5. 关键数据具有必要的约束与事务保障。
6. 自动化测试或可重复验证流程通过。
7. 数据库变更能够在其他环境复现。
8. PR 能说明设计选择、修改范围和风险。

**最终目标：构建一个能够解释技术决策、演示完整数据流、验证关键异常场景的金融科技业务后端，而不只是一个能跑通的 CRUD Demo。**
