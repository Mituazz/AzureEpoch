/// <reference types="vite/client" />

import type { DesktopWorkspaceApi } from '../../shared/workspace'

declare global {
  interface Window {
    epoch: import('../../shared/epoch-ledger').EpochAPI & {studio:()=>Promise<string>}
    agentflowDesktop?: DesktopWorkspaceApi & {
    platform: string
    versions: {
      electron: string
      chrome: string
    }
    }
  }
}

export {}
