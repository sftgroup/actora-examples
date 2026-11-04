/**
 * 浏览器 DApp 示例的类型补丁：声明注入的 EIP-1193 钱包 provider。
 * 仅用于示例的 `tsc --noEmit` 校验，不参与运行时。
 */
import type { EIP1193Provider } from 'viem'

declare global {
  interface Window {
    ethereum: EIP1193Provider
  }
}

export {}
