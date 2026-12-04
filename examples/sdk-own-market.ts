// ---------------------------------------------------------------------------
// 自建市场最小示例 — 用你自己的网关 + 合约跑一个最小市场
// ---------------------------------------------------------------------------
// 场景：你按 README「自建一个 Actora 平台」部署了自己的合约与网关，想做一个
// 最小的市场页面 / 脚本。本示例只做三件事：
//   1. 读市场目录：GET /api/v1/chain/agents（公开只读，无需鉴权）
//   2. 读上架信息：GET /api/v1/agent-listings/:chain/:agentId（公开只读）
//   3. 可选订阅：SDK 直连链调用 SubscriptionManager.subscribe（真实交易）
//
// 与 sdk-chain-read.ts 的区别：本示例不写死生产地址，全部走环境变量，
// 面向自建部署；只读部分不需要私钥，可直接运行。
//
// 环境变量：
//   GATEWAY_URL          自己的网关地址（默认 http://localhost:3000）
//   CHAIN                网关链 key：bsc | ethereum | base（默认 bsc）
//   LIMIT                市场目录打印条数（默认 10）
//   RPC_URL / CHAIN_ID   自建链 RPC 与 chainId（仅订阅分支使用）
//   SUBSCRIPTION_MANAGER 自建 SubscriptionManager 地址（仅订阅分支使用）
//   PRIVATE_KEY          订阅者私钥（可选；设置后才会发真实交易）
//   PLAN_ID              要订阅的 planId（可选；与 PRIVATE_KEY 同时设置才订阅）
//
// 运行：
//   GATEWAY_URL=http://localhost:3000 npm run example:own-market
//   PRIVATE_KEY=0x... PLAN_ID=1 SUBSCRIPTION_MANAGER=0x... npm run example:own-market
// ---------------------------------------------------------------------------

import { createPublicClient, createWalletClient, defineChain, http } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { SubscriptionManager } from '@actora/sdk'

const GATEWAY_URL = (process.env.GATEWAY_URL ?? 'http://localhost:3000').replace(/\/+$/, '')
const CHAIN = process.env.CHAIN ?? 'bsc'
const LIMIT = Number(process.env.LIMIT ?? 10)

interface AgentSummary {
  agentId: number
  metadata: { name?: string; isActive?: boolean }
}

interface ListingView {
  visibility?: string
  pricing_type?: string | null
  price_usd_cents?: number | null
  protocol?: string
  status?: string
}

/** 公开读接口：404 视为「未上架」，其余非 2xx 直接报错。 */
async function getJson<T>(path: string): Promise<T | null> {
  const res = await fetch(`${GATEWAY_URL}${path}`)
  if (res.status === 404) return null
  if (!res.ok) throw new Error(`${path} → HTTP ${res.status}: ${await res.text()}`)
  return (await res.json()) as T
}

async function main(): Promise<void> {
  console.log(`gateway: ${GATEWAY_URL} · chain: ${CHAIN}`)

  // ── 1. 市场目录（公开只读）──────────────────────────────────────────
  const catalog = await getJson<{ agents: AgentSummary[]; total: number }>(
    `/api/v1/chain/agents?chain=${encodeURIComponent(CHAIN)}&activeOnly=true`,
  )
  if (!catalog) throw new Error('网关未返回市场目录')
  const shown = catalog.agents.slice(0, Number.isFinite(LIMIT) ? LIMIT : 10)
  console.log(`\n可售 Agent：${catalog.total} 个（展示 ${shown.length} 个）`)

  // ── 2. 上架信息（公开只读；404 = 未上架）────────────────────────────
  for (const agent of shown) {
    const name = agent.metadata?.name || `Agent ${agent.agentId}`
    const listing = await getJson<ListingView>(
      `/api/v1/agent-listings/${encodeURIComponent(CHAIN)}/${agent.agentId}`,
    )
    if (!listing) {
      console.log(`- #${agent.agentId} ${name} · 未上架`)
      continue
    }
    const price = listing.price_usd_cents == null
      ? '未开放按次'
      : `$${(listing.price_usd_cents / 100).toFixed(2)}/次`
    console.log(
      `- #${agent.agentId} ${name} · ${listing.visibility ?? 'public'} · ${price}`
        + ` · ${listing.protocol ?? '-'} · ${listing.status ?? '-'}`,
    )
  }

  // ── 3. 可选：SDK 直连链订阅（真实交易）──────────────────────────────
  const pk = process.env.PRIVATE_KEY
  const planId = process.env.PLAN_ID ? Number(process.env.PLAN_ID) : null
  if (!pk || !planId) {
    console.log('\n未设置 PRIVATE_KEY / PLAN_ID，跳过订阅（只读模式）。')
    return
  }
  const subscriptionAddress = process.env.SUBSCRIPTION_MANAGER
  if (!subscriptionAddress) {
    throw new Error('启用订阅时必须设置 SUBSCRIPTION_MANAGER（你自己的合约地址）')
  }

  const chain = defineChain({
    id: Number(process.env.CHAIN_ID ?? 56),
    name: 'Actora Self-hosted Chain',
    nativeCurrency: { name: 'Native', symbol: 'ETH', decimals: 18 },
    rpcUrls: { default: { http: [process.env.RPC_URL ?? 'https://bsc-rpc.publicnode.com'] } },
  })
  const account = privateKeyToAccount(pk as `0x${string}`)
  const publicClient = createPublicClient({ chain, transport: http() })
  const walletClient = createWalletClient({ chain, transport: http(), account })
  const subscription = new SubscriptionManager({
    contractAddress: subscriptionAddress as `0x${string}`,
    publicClient,
    walletClient,
  })

  console.log(`\n订阅者：${account.address} · planId：${planId}（真实交易）`)
  const { subscriptionId, txHash } = await subscription.subscribe(planId)
  console.log(`订阅成功 #${subscriptionId} tx=${txHash}`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
