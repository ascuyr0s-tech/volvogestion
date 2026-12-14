import { useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import type { CSSProperties } from 'react'
import { useAuth } from '../hooks/useAuth'
import { useInstall } from '../hooks/useInstall'
import { BRAND } from '../lib/brand'
import { ROLE_LABEL } from '../lib/format'
import type { Role } from '../types'

const MENU: { to: string; label: string; roles: Role[]; color: string }[] = [
  { to: '/', label: 'Panel de control', roles: ['admin', 'recepcionista'], color: '#3b82f6' },
  { to: '/mis-trabajos', label: 'Mis trabajos', roles: ['tecnico'], color: '#f59e0b' },
  { to: '/ordenes', label: 'Órdenes de trabajo', roles: ['admin', 'recepcionista'], color: '#22c55e' },
  { to: '/clientes', label: 'Clientes', roles: ['admin', 'recepcionista', 'tecnico'], color: '#a855f7' },
  { to: '/camiones', label: 'Camiones', roles: ['admin', 'recepcionista', 'tecnico'], color: '#06b6d4' },
  { to: '/cobros', label: 'Cobros y pagos', roles: ['admin'], color: '#f97316' },
  { to: '/reportes', label: 'Reportes', roles: ['admin'], color: '#ec4899' },
  { to: '/documentos', label: 'Documentos', roles: ['admin', 'recepcionista', 'tecnico'], color: '#84cc16' },
  { to: '/usuarios', label: 'Usuarios', roles: ['admin'], color: '#ef4444' },
]

// Elige texto blanco u oscuro según el color de fondo, para que siempre se lea bien.
const inkFor = (hex: string) => {
  const n = parseInt(hex.slice(1), 16)
  const lin = (c: number) => {
    const v = c / 255
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)
  }
  const L = 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255)
  return L > 0.215 ? '#1b2330' : '#ffffff'
}

export default function Layout() {
  const { profile, signOut } = useAuth()
  const [open, setOpen] = useState(false)
  const { canInstall, showIosHint, install } = useInstall()
  const { pathname } = useLocation()
  if (!profile) return null
  const items = MENU.filter((m) => m.roles.includes(profile.role))
  const current = items.find((m) => (m.to === '/' ? pathname === '/' : pathname.startsWith(m.to)))
  const sectionColor = current?.color ?? '#1f5fa8'
  const sectionStyle = { '--section': sectionColor, '--section-ink': inkFor(sectionColor) } as CSSProperties

  return (
    <div className="shell">
      {open && <div className="scrim" onClick={() => setOpen(false)} />}
      <aside className={`side ${open ? 'open' : ''}`}>
        <div className="brand">
          <b>{BRAND.name}</b>
          <span>{BRAND.subtitle}</span>
        </div>
        <nav className="nav">
          {items.map((m) => (
            <NavLink key={m.to} to={m.to} end={m.to === '/'} onClick={() => setOpen(false)} style={{ '--c': m.color } as CSSProperties}>
              {m.label}
            </NavLink>
          ))}
        </nav>
        <div className="userbox">
          {canInstall && (
            <button className="small install-btn" onClick={() => void install()}>
              Instalar aplicación
            </button>
          )}
          {showIosHint && <div className="install-hint">Para instalar: toca Compartir y luego «Agregar a pantalla de inicio».</div>}
          <b>{profile.full_name || profile.email}</b>
          {ROLE_LABEL[profile.role]}
          <br />
          <button className="ghost small" onClick={() => void signOut()}>
            Cerrar sesión
          </button>
        </div>
      </aside>
      <div className="main">
        <div className="topbar">
          <button onClick={() => setOpen(true)} aria-label="Abrir menú">
            Menú
          </button>
          <b>{BRAND.name}</b>
        </div>
        <main className="content" style={sectionStyle}>
          <Outlet />
        </main>
      </div>
    </div>
  )
}
