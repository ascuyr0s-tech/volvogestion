import { useState, type FormEvent } from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import { BRAND } from '../lib/brand'
import { isConfigured } from '../lib/supabase'
import { Field } from '../components/ui'
import { toLoginEmail } from '../lib/format'

export default function Login() {
  const { session, profile, loading, profileError, signIn, signOut } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  if (session && profile) return <Navigate to={profile.role === 'tecnico' ? '/mis-trabajos' : '/'} replace />

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    setError(await signIn(toLoginEmail(email), password))
    setBusy(false)
  }

  return (
    <div className="login-wrap">
      <form className="login" onSubmit={submit}>
        <h1>{BRAND.name}</h1>
        <p>Ingresa con tu usuario (o correo) y contraseña.</p>
        {!isConfigured && (
          <div className="error-box">
            Falta conectar la base de datos. Agrega VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY en las variables de entorno de Vercel y vuelve a desplegar.
          </div>
        )}
        {error && <div className="error-box">{error}</div>}
        {session && !profile && !loading && (
          <div className="error-box">
            Iniciaste sesión, pero no se pudo leer tu perfil
            {profileError && profileError !== 'no_profile' ? `: ${profileError}` : ': no existe un perfil para este usuario en la base de datos'}.
            <div style={{ marginTop: 8 }}>
              <button type="button" className="small" onClick={() => void signOut()}>
                Cerrar sesión
              </button>
            </div>
          </div>
        )}
        <Field label="Usuario o correo">
          <input type="text" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} required value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label="Contraseña">
          <input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <button type="submit" disabled={busy || !isConfigured} style={{ width: '100%', justifyContent: 'center' }}>
          {busy ? 'Entrando…' : 'Entrar'}
        </button>
      </form>
    </div>
  )
}
