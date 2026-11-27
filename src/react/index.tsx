import type { ClientConfig } from '../shared/types'
import { useEffect } from 'react'

export type PintellProps = Partial<ClientConfig> & {
  /** Render outside development too. Off by default. */
  force?: boolean
}

function isProduction() {
  try {
    return process.env.NODE_ENV === 'production'
  }
  catch {
    return false
  }
}

function envToken() {
  try {
    return process.env.NEXT_PUBLIC_PINTELL_TOKEN
  }
  catch {
    return undefined
  }
}

/**
 * Mounts the Pintell widget. Put it once near the root of your app. Renders nothing in production.
 */
export function Pintell({ force, ...config }: PintellProps) {
  useEffect(() => {
    if (!force && isProduction())
      return
    const token = config.token ?? envToken()
    if (!token) {
      console.warn('[pintell] no token. Run `npx pintell token` and pass it as the token prop or NEXT_PUBLIC_PINTELL_TOKEN.')
      return
    }
    let unmount: (() => void) | undefined
    // @ts-ignore resolved at build time
    import('./client.js').then(({ mount }) => {
      unmount = mount({ ...config, token })
    })
    return () => unmount?.()
  }, [])
  return null
}

export default Pintell
