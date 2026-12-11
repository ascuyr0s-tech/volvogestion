import { Navigate, Outlet } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import { Loading } from '../components/ui'
import type { Role } from '../types'

export function RequireAuth() {
  const { session, profile, loading, signOut } = useAuth()
  if (loading) return <Loading text="Cargando sesión…" />
  if (!session) return <Navigate to="/login" replace />
  if (!profile || !profile.is_active) {
    return (
      <div className="login-wrap">
        <div className="login">
          <h1>Acceso no disponible</h1>
          <p>
            {profile && !profile.is_active
              ? 'Tu usuario está desactivado. Pide al administrador que lo active.'
              : 'Tu usuario todavía no tiene un perfil. Pide ayuda al administrador.'}
          </p>
          <button onClick={() => void signOut()}>Cerrar sesión</button>
        </div>
      </div>
    )
  }
  return <Outlet />
}

export function RequireRole({ roles }: { roles: Role[] }) {
  const { profile } = useAuth()
  if (!profile) return null
  if (!roles.includes(profile.role)) {
    return <Navigate to={profile.role === 'tecnico' ? '/mis-trabajos' : '/'} replace />
  }
  return <Outlet />
}
