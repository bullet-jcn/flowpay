# FlowPay V1.0 演示发布

V1.0 包含模拟银行 USD 到账、Ethereum Sepolia 测试网 USDC 到账和模拟 USD 结算。总览分别汇总两条到账渠道，资金流水按到账时间筛选并提供 CSV。USD 净结算独立列出，银行 USD 模拟结算仍保留在后续业务范围。

## 发布演练

从仓库根目录运行。为发布环境单独创建 `.env.release`。数据库密码和认证密钥分别用 `openssl rand -hex 32` 生成。

```dotenv
POSTGRES_DB=flowpay
POSTGRES_USER=flowpay
POSTGRES_PASSWORD=<独立数据库密码>
DATABASE_URL=postgresql://flowpay:<同一个数据库密码>@postgres:5432/flowpay?schema=public
BETTER_AUTH_URL=http://127.0.0.1:3100
BETTER_AUTH_SECRET=<独立认证密钥>
FLOWPAY_WEB_PORT=3100
# FLOWPAY_RELEASE_IMAGE=flowpay-demo:v1.0
# SEPOLIA_RPC_URL=<可选的 Ethereum Sepolia HTTP 节点>
```

```sh
docker compose --env-file .env.release -f compose.release.yaml build web
docker compose --env-file .env.release -f compose.release.yaml up --no-build --wait --wait-timeout 120
node scripts/check-release.mjs http://127.0.0.1:3100
```

发布环境使用独立的 PostgreSQL 卷。启动按 PostgreSQL、Prisma 迁移、Express、Next.js 的顺序进行。只有 Web 端口发布到本机回环地址。构建时会从 Google Fonts 获取前端字体。

独立环境首次启动后，用下列命令创建演示账户。将邮箱、名称和企业名替换成自己的值。账户密码从标准输入读取。

```sh
read -rs demo_owner_password
printf '%s' "$demo_owner_password" | docker compose --env-file .env.release -f compose.release.yaml \
  exec -T api node scripts/provision-demo-owner.mjs owner@example.test "演示商户" "FlowPay Demo"
unset demo_owner_password
```

## 检查与故障定位

- GitHub CI 在构建后实际启动 API 和 Web，探测数据库就绪、登录页、认证代理、匿名权限和无效付款链接。
- 对发布实例持续探测 `/api/health/ready`。HTTP 503 时先用 `docker compose --env-file .env.release -f compose.release.yaml ps` 检查 API 和 PostgreSQL。
- API 返回 `X-Request-Id`。5xx 日志用请求 ID、路由模板、状态码和耗时定位问题。可用 `docker compose --env-file .env.release -f compose.release.yaml logs --tail=100 api` 查看。请求日志不记录付款链接、密码、Cookie 或请求体。
- Sepolia 临时不可用时，C 端可以使用同一笔交易哈希重试核验。用户已经签名时先核对钱包活动，再决定是否重新付款。
- 真实钱包验收时，用同一收款地址创建两张同金额订单，从各自付款链接签名。第一笔入账后确认另一张仍待付款，再完成第二笔。核对两张单的模拟结算、总览、流水和 CSV。

## 接入公开演示域名

在已有服务器的 HTTPS 反向代理中把域名转发到 Web 的回环端口，并把 `BETTER_AUTH_URL` 改成对应的 HTTPS origin。反向代理保留主机名及 HTTPS 信息，在登录和公共核验路由上限制请求频率，并避免记录包含付款令牌的完整 URL。用真实域名执行同一套探测，验收登录、退出和浏览器的钱包连接。

更新已有环境前备份 PostgreSQL。通过 `FLOWPAY_RELEASE_IMAGE` 为每次发布指定独立镜像标签。应用故障时切回上一版标签，用 `up --no-build` 启动并复查健康探测。若发布包含与旧应用不兼容的迁移，应在发布前核对数据库恢复方案。公网部署、外部告警通知和钱包签名需要在选定环境单独验收。
