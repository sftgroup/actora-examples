# Actora Examples

[![CI](https://github.com/sftgroup/actora-examples/actions/workflows/ci.yml/badge.svg)](https://github.com/sftgroup/actora-examples/actions/workflows/ci.yml)

`@actora/sdk` 与 `@actora/mcp` 的可运行示例，以及跨仓端到端回归脚本。示例跟随公开仓的当前发布版本，CI 会对全部示例执行 `tsc --noEmit`，避免随 SDK 演进失效。

## 目录

| 路径 | 说明 | 需要凭据 |
|---|---|---|
| [`examples/sdk-chain-read.ts`](./examples/sdk-chain-read.ts) | 只读：列 Agent、读套餐、订阅链上事件 | 无 |
| [`examples/sdk-create-plan.ts`](./examples/sdk-create-plan.ts) | 写：创建订阅套餐（真实交易） | `PRIVATE_KEY` + BNB gas |
| [`examples/sdk-chat-byok.ts`](./examples/sdk-chat-byok.ts) | 对话：BYOK 方式调用网关 SSE | 模型 API Key |
| [`examples/sdk-mcp-dapp.ts`](./examples/sdk-mcp-dapp.ts) | DApp 双通道：SDK 直连链 + MCP 经网关 | 浏览器钱包 |
| [`examples/sdk-own-market.ts`](./examples/sdk-own-market.ts) | 自建市场最小示例：读市场目录 + 上架信息，可选 SDK 订阅 | 只读无需；订阅需 `PRIVATE_KEY` |
| [`e2e/`](./e2e) | C 端 UI 回归、链上订阅、Session Key 全链路 | 完整栈 + 测试钱包 |

`examples/env.d.ts` 只是浏览器示例的类型补丁（声明 EIP-1193 的 `window.ethereum`），不参与运行时。

## 快速开始

```bash
npm install
npm run typecheck

npm run example:chain-read      # 只读，不需要私钥
PRIVATE_KEY=0x... npm run example:create-plan   # 会发真实交易，请在测试网/小额下使用
npm run example:chat-byok       # 需要模型 API Key
GATEWAY_URL=http://localhost:3000 npm run example:own-market   # 自建市场只读目录（无需私钥）
```

`examples/sdk-mcp-dapp.ts` 是浏览器 DApp 场景，需要 `window.ethereum`，请自行打包到页面里运行，不要用 Node 直接跑。

## 用到的环境变量

| 变量 | 用途 | 示例 |
|---|---|---|
| `PRIVATE_KEY` | 创建套餐 / 订阅时签名（仅本地） | `0xabc...` |
| `GATEWAY_URL` | 网关地址，AI 对话与 MCP 入口；自建市场示例默认 `http://localhost:3000` | `https://actora.codes` |
| `RPC_URL` | 读链 RPC（默认 BSC 公共节点） | `https://bsc-rpc.publicnode.com` |
| `LLM_API_KEY` | BYOK 对话示例的模型 Key | `sk-...` |
| `CHAIN` / `CHAIN_ID` | 自建市场示例的网关链 key 与 chainId | `bsc` / `56` |
| `SUBSCRIPTION_MANAGER` | 自建市场的 SubscriptionManager 地址（订阅分支） | `0x...` |
| `PLAN_ID` | 自建市场示例要订阅的 planId | `1` |

公开链地址（BSC 56）：`IdentityRegistry 0xeF96D883e1082E3e102d925c8190A13EEC1ffF33`、`SubscriptionManager 0x6f18Aa693e5062Ef98bBA5A865F225f2e652DF6b`。自建平台时换成你自己部署的地址。

## E2E

`e2e/` 依赖已部署的网关与前端，不是纯单元测试：

```bash
cd e2e
npm ci
cp .env.example .env    # 填写目标站点、测试钱包、模型 Key
npm run ui-audit        # C 端 UI 回归
npm run chat            # 对话链路
```

## 自建一个 Actora 平台

平台只做三件事：**护照（Agent 身份）、回执（执行证明）、声誉**。它不托管资金、不抽成，订阅与结算都在链上完成。自建一个平台的最小路径如下，各步骤的详细命令见对应仓库的 README。

| 步骤 | 仓库 | 产物 | 关键配置 |
|---|---|---|---|
| 1. 部署合约 | [`actora-contracts`](https://github.com/sftgroup/actora-contracts) | `IdentityRegistry` / `SubscriptionManager` / `ReputationRegistry` 等地址 | 目标链 RPC、部署私钥、ERC-8004 canonical 单例地址 |
| 2. 运行网关 | [`actora-gateway`](https://github.com/sftgroup/actora-gateway) | REST + MCP（`/mcp` 53 工具 = platform 44 + tenant 9）+ SSE | `DATABASE_URL`、`RPC_URL_*`、合约地址、`JWT_SECRET` |
| 3. 运行前端 | [`actora-web`](https://github.com/sftgroup/actora-web) | 开发者门户（浏览 / 订阅 / 控制台） | `NEXT_PUBLIC_*`：网关地址、WalletConnect Project ID、链 RPC、合约地址 |
| 4. 接入 SDK / MCP | [`actora-sdk`](https://github.com/sftgroup/actora-sdk) · [`actora-mcp`](https://github.com/sftgroup/actora-mcp) | 你自己的 Agent 客户端或 DApp | 同上，建议全部走环境变量 |
| 5. 冒烟验证 | 本仓 | 第一个 Agent 上架 + 一次订阅 | 用 `examples/sdk-chain-read.ts` 与 `e2e/ui-audit` 对照 |

可选项：

- **对话执行层**（`conversation-service`）与多租户记忆实现**未开源**，网关的 AI 对话能力依赖它；只做"浏览 + 链上订阅"的平台不需要它。
- **法币通道**：`gateway/src/services/stripe.ts` 随网关开源，但 Stripe 凭据与对账数据需要你自己配置，默认关闭。
- **移动端**（`mobile/`）暂未开源。

## 公开仓库

| 仓库 | 内容 | 许可证 |
|---|---|---|
| [`actora-contracts`](https://github.com/sftgroup/actora-contracts) | Solidity 合约与 ERC-8004 实现 | MIT |
| [`actora-sdk`](https://github.com/sftgroup/actora-sdk) | `@actora/sdk` | Apache-2.0 |
| [`actora-mcp`](https://github.com/sftgroup/actora-mcp) | `@actora/mcp` 与 MCP server 清单 | Apache-2.0 |
| [`actora-gateway`](https://github.com/sftgroup/actora-gateway) | 网关执行层 | Apache-2.0 |
| [`actora-web`](https://github.com/sftgroup/actora-web) | 开发者门户 | MIT |
| `actora-examples`（本仓） | 示例与 E2E | MIT |

## 贡献

见 [CONTRIBUTING.md](./CONTRIBUTING.md)。所有提交需带 `Signed-off-by`（`git commit -s`），CI 会校验 DCO。

## 许可证

MIT，见 [LICENSE](./LICENSE)。"Actora" 名称与 Logo 不随代码许可授权。
