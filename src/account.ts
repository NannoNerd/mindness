import type { SupabaseClient } from '@supabase/supabase-js'

export type Account = { id: string; email: string; name: string }
type Auth = Pick<SupabaseClient['auth'], 'getSession' | 'signInWithPassword' | 'updateUser'>

const sessionError = 'Sua sessão mudou. Entre novamente e tente outra vez.'

async function activeUser(auth: Auth, id: string) {
  const { data, error } = await auth.getSession()
  if (error || data.session?.user.id !== id) return null
  return data.session.user
}

export async function saveDisplayName(auth: Auth, id: string, value: string) {
  const name = value.trim()
  if (!name || name.length > 100) return 'Informe um nome de até 100 caracteres.'
  if (!await activeUser(auth, id)) return sessionError
  const { error } = await auth.updateUser({ data: { full_name: name } })
  if (error) throw error
  return null
}

export async function changePassword(auth: Auth, id: string, current: string, password: string, confirmation: string) {
  if (!current) return 'Informe a senha atual.'
  if (password.length < 10) return 'A nova senha precisa ter pelo menos 10 caracteres.'
  if (password !== confirmation) return 'A confirmação não corresponde à nova senha.'
  if (password === current) return 'Escolha uma senha diferente da atual.'

  // Verify the password even when the auth provider does not require it.
  const user = await activeUser(auth, id)
  if (!user?.email) return sessionError
  const { data, error } = await auth.signInWithPassword({ email: user.email, password: current })
  if (error) throw error
  if (data.user?.id !== id || data.session?.user.id !== id) return sessionError
  const result = await auth.updateUser({ password, current_password: current })
  if (result.error) throw result.error
  return null
}

export function accountError(cause: unknown) {
  const code = typeof cause === 'object' && cause !== null && 'code' in cause ? cause.code : null
  switch (code) {
    case 'invalid_credentials':
    case 'invalid_current_password':
      return 'A senha atual está incorreta. Tente novamente.'
    case 'weak_password':
      return 'Escolha uma senha mais forte, com letras, números e símbolos.'
    case 'same_password':
      return 'Escolha uma senha diferente da atual.'
    case 'over_request_rate_limit':
      return 'Muitas tentativas. Aguarde alguns minutos e tente novamente.'
    case 'session_not_found':
    case 'reauthentication_needed':
    case 'user_not_found':
      return sessionError
    default:
      return 'Não foi possível salvar. Verifique sua conexão e tente novamente.'
  }
}
