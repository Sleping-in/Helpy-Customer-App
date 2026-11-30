import { createContext, useContext, useState, type ReactNode } from 'react'
import type { socialSignIn, VerifyRequest } from '../../lib/helpy-auth'

type SocialSession = Awaited<ReturnType<typeof socialSignIn>>
type AuthState = {
  attempt: VerifyRequest | null
  setAttempt: (attempt: VerifyRequest | null) => void
  socialSession: SocialSession | null
  setSocialSession: (session: SocialSession | null) => void
}
const AuthContext = createContext<AuthState | null>(null)

export function AuthStateProvider({ children }: { children: ReactNode }) {
  const [attempt, setAttempt] = useState<VerifyRequest | null>(null)
  const [socialSession, setSocialSession] = useState<SocialSession | null>(null)
  return <AuthContext.Provider value={{ attempt, setAttempt, socialSession, setSocialSession }}>{children}</AuthContext.Provider>
}

export function useAuthState() {
  const value = useContext(AuthContext)
  if (!value) throw new Error('Auth screens require an AuthStateProvider')
  return value
}
