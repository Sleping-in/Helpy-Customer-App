import { useRef, useState } from 'react'
import { HelpyAuthError } from '../../lib/helpy-auth'

type AuthField = 'name' | 'email' | 'phone' | 'code'
type AuthOperation = 'sign-in' | 'sign-up' | 'verify' | 'resend' | 'profile' | 'apple'
type FieldError = { field: AuthField; message: string }
export type AuthNotice = {
  title: string
  message: string
  kind?: 'connection'
  action?: 'retry' | 'resend'
  operation?: AuthOperation
}
type AuthIssue = FieldError | AuthNotice

function describeError(reason: unknown, operation: AuthOperation): AuthIssue {
  if (reason instanceof HelpyAuthError) {
    const message = reason.message.trim().toLowerCase().replace(/[.!]+$/, '')
    if (reason.status === 0) {
      return { kind: 'connection', title: 'Couldn’t connect', message: 'Check your connection.' }
    }
    if (reason.status === 429) {
      return { title: 'Too many attempts', message: 'Wait a moment before trying again.' }
    }
    if (reason.status >= 500) {
      return { title: 'Helpy is temporarily unavailable', message: 'Try again in a moment.', action: 'retry' }
    }
    if (operation === 'verify' && message === 'otp expired') {
      return { title: 'Your code expired', message: 'Request a new code to continue.', action: 'resend' }
    }
    if (operation === 'verify' && (message === 'invalid otp' || message === 'that verification code is incorrect')) {
      return { field: 'code', message: 'That code didn’t match. Check it and try again.' }
    }
    if (message === 'invalid login credentials') {
      return { title: 'Check your sign-in details', message: 'Use the email address or mobile number associated with your account.' }
    }
    if (operation === 'profile' && reason.status === 401) {
      return { title: 'Your session expired', message: 'Sign in again to finish setting up your profile.' }
    }
    if (operation !== 'apple' && reason.status === 422 && /^(?:the )?(?:email|phone number)(?: address)? has already been taken$/.test(message)) {
      if (operation === 'verify') {
        return { title: 'These details are already in use', message: 'Go back to update your details, or sign in to your account.' }
      }
      return message.includes('email')
        ? { field: 'email', message: 'This email is already in use. Use another email or sign in.' }
        : { field: 'phone', message: 'This number is already in use. Use another number or sign in.' }
    }
  }

  switch (operation) {
    case 'apple':
      return { title: 'Couldn’t sign in with Apple', message: 'Try again or sign in with your email.' }
    case 'sign-in':
    case 'sign-up':
    case 'resend':
      return { title: 'Couldn’t send a code', message: 'Check your details and try sending the code again.' }
    case 'verify':
      return { title: 'Couldn’t verify your code', message: 'Check the code or request a new one.' }
    case 'profile':
      return { title: 'Couldn’t save your profile', message: 'Check your contact details and try again.' }
  }
}

export function useAuthAction() {
  const running = useRef(false)
  const [busy, setBusy] = useState(false)
  const [issue, setIssue] = useState<AuthIssue | null>(null)

  function setFieldError(field: AuthField, message: string) {
    setIssue({ field, message })
  }

  function clearError(field: AuthField) {
    setIssue(current => {
      if (!current) return null
      if ('field' in current) return current.field === field ? null : current
      return current.action === 'resend' ? current : null
    })
  }

  async function run(operation: AuthOperation, action: () => Promise<void>): Promise<void> {
    if (running.current) return
    running.current = true
    setBusy(true)
    setIssue(null)
    try {
      await action()
    } catch (reason) {
      const next = describeError(reason, operation)
      setIssue('title' in next ? { ...next, operation } : next)
    } finally {
      running.current = false
      setBusy(false)
    }
  }

  return {
    busy,
    notice: issue && 'title' in issue ? issue : null,
    fieldError: (field: AuthField) => issue && 'field' in issue && issue.field === field ? issue.message : undefined,
    setFieldError,
    clearError,
    run,
  }
}
