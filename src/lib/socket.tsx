'use client'

/**
 * Socket singleton + React context for the live engine connection.
 *
 * The instance is created inside the effect (never in render state) so
 * React's StrictMode double-mount cannot leak sockets: each mount cycle
 * fully disposes its instance. The instance is published to consumers
 * from the "connect" callback (async setState — lint-safe), so consumers
 * only ever see a live, working socket.
 *
 * All data events invalidate TanStack Query caches — the query layer
 * stays the single source of truth for data.
 */
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { io, type Socket } from 'socket.io-client'
import { useQueryClient } from '@tanstack/react-query'

const ENGINE_PORT = 3030

export type ConnectionState = 'connected' | 'connecting' | 'disconnected'

interface SocketContextValue {
  socket: Socket | null
  state: ConnectionState
}

const SocketContext = createContext<SocketContextValue>({ socket: null, state: 'connecting' })

export function SocketProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const [socket, setSocket] = useState<Socket | null>(null)
  const [state, setState] = useState<ConnectionState>('connecting')

  useEffect(() => {
    // Created per mount cycle; fully disposed on unmount (StrictMode-safe).
    const instance = io(`/?XTransformPort=${ENGINE_PORT}`, {
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      timeout: 12_000,
    })

    instance.on('connect', () => {
      setSocket(instance)
      setState('connected')
    })
    instance.on('disconnect', () => setState('disconnected'))
    instance.on('reconnect_attempt', () => setState('connecting'))

    instance.on('job:update', () => {
      void queryClient.invalidateQueries({ queryKey: ['jobs'] })
      void queryClient.invalidateQueries({ queryKey: ['job'] })
    })
    instance.on('job:new', () => {
      void queryClient.invalidateQueries({ queryKey: ['jobs'] })
    })
    instance.on('stats:update', () => {
      void queryClient.invalidateQueries({ queryKey: ['overview'] })
      void queryClient.invalidateQueries({ queryKey: ['timeseries'] })
    })
    instance.on('engine:status', () => {
      void queryClient.invalidateQueries({ queryKey: ['overview'] })
      void queryClient.invalidateQueries({ queryKey: ['health'] })
      void queryClient.invalidateQueries({ queryKey: ['settings'] })
    })
    instance.on('rate-limit:update', () => {
      void queryClient.invalidateQueries({ queryKey: ['accounts'] })
    })

    return () => {
      instance.removeAllListeners()
      instance.disconnect()
    }
  }, [queryClient])

  return <SocketContext.Provider value={{ socket, state }}>{children}</SocketContext.Provider>
}

export function useSocket(): SocketContextValue {
  return useContext(SocketContext)
}
