# M1-A 前端 Layout 与路由骨架

本次交付属于 M1 内部任务 M1-A，仅覆盖 Layout、六个路由骨架和必要基础样式，不代表完整 M1 完成。下一任务为 M1-B：登录与企业上下文，涉及前端、Express、PostgreSQL、Session、公司及成员关系、RBAC；完整定义见 [冻结版开发路线](frontend-technical-design-v0.1.md#10-开发路线冻结版)。登录、收款创建、API 联调、数据库和付款业务均不属于本次 M1-A 交付范围。

## Layout 与路由

```text
src/app/
├── layout.tsx                        # 语言、字体和全局样式
├── page.tsx                          # / → /dashboard
├── (merchant)/
│   ├── layout.tsx                    # 共享商户外壳
│   ├── dashboard/page.tsx
│   ├── payment-requests/
│   │   ├── page.tsx
│   │   ├── new/page.tsx
│   │   └── [id]/page.tsx
│   └── transactions/page.tsx
└── (public)/
    ├── layout.tsx                    # 独立公开页面外壳
    └── pay/[token]/page.tsx
```

路由组不进入 URL。一个根 Layout 保留公共字体和样式，两个嵌套 Layout 分别承载 B/C 端，C 端不包含商户导航。该隔离仅是 UI 结构，不代表已经实现认证、公司隔离或授权。

页面和外壳默认使用 Server Components。唯一的客户端组件 `MerchantNavigation` 使用 `usePathname()` 从当前 URL 计算高亮；链接使用 `next/link`。`/payment-requests/new` 和任意请求详情均高亮收款请求导航，静态 `new` 路由不会被 `[id]` 当作详情处理。没有 `activeTab`、全局状态管理或自定义历史栈。

桌面侧栏与右侧工作区分开；右侧 `<main>` 使用 `min-height: 0` 和 `overflow-y: auto` 独立滚动。手机采用顶部品牌区和固定底部导航，并为底部安全区留白。提供跳至主要内容链接、键盘焦点样式与导航 `aria-current`。

## 当前复用的组件

- `components/layout/`：商户外壳、URL 导航和公开付款外壳。
- `components/ui/`：品牌文字、预览说明、页面标题和占位面板。这些组件在当前多个页面直接复用。
- 没有新增尚未使用的 `features/`、请求层、Store、业务表格、弹窗系统或完整设计系统。

所有页面明确标记为结构预览。没有余额数字、虚构交易、Mock 列表或可执行的收款/付款操作。动态详情显示 URL 中的标识并注明尚未查询实际请求；公开页不在可见内容中回显付款 Token，URL 与 Next.js 内部路由载荷仍会包含该参数。

## Figma 来源与暂定样式

来源：[FlowPay 设计文件](https://www.figma.com/design/GkNwcsV3cOFDJOQkd1NwzO/FlowPay-V1?node-id=2-3)、[S01-foundations](https://www.figma.com/design/GkNwcsV3cOFDJOQkd1NwzO/FlowPay-V1?node-id=5-8)，以及浏览器 Variables 中的 `FlowPay / Primitives`、`FlowPay / Semantic`。

Figma MCP 因 Starter 计划调用额度用尽，未返回设计上下文；本次通过浏览器读取实际变量、Foundations 和前一轮已查看的布局画板，只实现任务要求的骨架，不宣称完整页面或组件的像素级还原。

| 当前采用的样式 | Figma 中确认的值 |
| --- | --- |
| 品牌 / hover / 选中背景 | `#007D60` / `#00664F` / `#E5F4ED` |
| 页面 / 面板背景 | `#F5F8F6` / `#FFFFFF` |
| 正文 / 次级正文 / 分隔线 | `#182B25` / `#5D7068` / `#DCE5DF` |
| 信息提示前景 / 背景 | `#285F91` / `#EAF2FB` |
| 英文数字 / 中文字体 | Inter / Noto Sans SC，使用内置 `next/font/google` |
| 页面标题 / 分区标题 | `28px / 40px`、`20px / 30px` |
| 桌面正文 / 手机正文 | `14px / 22px`、`16px / 26px` |
| 页面边距：桌面 / 手机 | `36px` / `16px` |
| 面板内边距：桌面 / 手机 | `24px` / `20px` |
| 控件 / 面板圆角 | `8px` / `12px` |
| 可交互链接高度 / 焦点轮廓 | 至少 `44px`；`2px` 轮廓和 `2px` 间距 |

`globals.css` 只引入当前使用的颜色、间距、圆角和字体，不复制完整变量库。M1 的侧栏宽 `232px`、`48rem` 响应式断点、公开内容最大宽 `1080px`、占位区域高度及预览文案为工程暂定值，不声称来自 Figma。公司、用户和业务字段未用设计中的示例值填充。

字体在构建时需要网络，中文字体不预加载；现有依赖与锁文件保持不变。

## 验证与复查方式

从仓库根目录运行 `pnpm lint`、`pnpm typecheck`、`pnpm build`。没有新增测试框架或测试配置。

实际 HTTP 断言覆盖：

- `/` 返回 307 并重定向 `/dashboard`。
- 六个页面均返回 200，并包含各自标题。
- B 端各路径 SSR 中恰好一个正确的当前导航；创建/详情标记父级位置。
- `/pay/layout-preview` 使用公开外壳，没有商户导航、表单或付款按钮。

`layout-preview` 仅为验证动态路由而输入的路径参数，不是产品内的 Mock 记录，也没有写入页面导航或业务数据。

浏览器复查应覆盖：点击三个导航、从列表进入创建页、直接打开详情及公开付款页、刷新、前进后退、桌面独立滚动、手机底部导航与窄屏内容。浏览器验证与生产构建结果在 PR 中按实际执行情况报告。

本轮已通过 `pnpm lint`、`pnpm typecheck` 和 `pnpm build`。开发服务器及生产服务器的六条路由 HTTP 断言均通过，生产 CSS 资源返回 200。

浏览器控制恢复后，已在 Chrome 完成以下手工验收：

| 场景 | 实际步骤与结果 |
| --- | --- |
| 桌面导航 | 点击总览、收款请求和资金流水，URL、标题与当前导航高亮一致。 |
| 创建与详情 | 列表点击创建进入 `/payment-requests/new`；直接访问详情路径，均高亮收款请求父导航。 |
| 刷新与历史 | 创建页刷新仍显示原页面；浏览器后退回列表、前进回创建页，URL 和高亮正确。 |
| 独立滚动 | 详情右侧滚至事件时间线，侧栏与顶部栏位置保持固定。 |
| 手机商户布局 | 390 × 844 CSS 像素视口，底部三个导航可跳转并更新高亮；创建页刷新正确；详情滚至末尾，最后面板可完整看到，底部导航未遮住正文。 |
| B/C 隔离 | 桌面与 390 × 844 视口直接访问 `/pay/layout-preview`，仅显示公开页面外壳，无商户侧栏或底部导航。 |

验收时发现原开发进程保留了切换分支前的路由状态，公开页曾返回 404；在同一目录重启 `pnpm dev` 后，六条路由均返回 200。`127.0.0.1` 曾触发 Next.js 开发资源跨源保护，改用服务输出的 `http://localhost:3000` 后，浏览器显示 `[HMR] connected`，未修改相关配置。后续切换分支新增路由时，如遇旧页面或 404，先重启开发服务器。

截图均由 Chrome DevTools 导出，保留原始像素；桌面视口 1180 × 732、手机视口 390 × 844。黑色 `N` 为 Next.js 开发指示器。手机验证使用浏览器设备模拟，尚未覆盖实体手机、Safari 或完整无障碍审计；未将这些项目标记为通过。

- [桌面商户总览](assets/m1/merchant-desktop.png)
- [手机详情滚至末尾](assets/m1/merchant-mobile-scrolled.png)
- [手机公开付款页](assets/m1/public-mobile.png)

## Git 与评审

统一工作目录为 `/Users/jiachennan/Projects/flowpay`，当前功能分支为 `feat/m1-merchant-layout`。临时的 `flowpay-m1` worktree 已移除，原有三份未提交技术文档已按文件哈希校验后原样恢复。

工程配置 PR #1 已合并，M1 分支已通过合并最新 `origin/main` 同步模板、约定与 CI。后续以 PR #2 最新提交的 Checks 为准，不沿用早期「main 缺少工作流」的状态。

评审顺序、判断标准、评论句式和结论模板见 [前端负责人 PR 评审模板](frontend-pr-review.md)。本轮保持 PR 未合并，由负责人结合最新 Diff、CI 和上述证据完成最终验收。
