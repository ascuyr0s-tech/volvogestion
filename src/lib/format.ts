import { BRAND } from './brand'

export const money = (n: number | null | undefined) =>
  `${BRAND.currency} ${Number(n ?? 0).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

export const dateShort = (d: string | null | undefined) =>
  d ? new Date(d).toLocaleDateString('es', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—'

export const dateTime = (d: string | null | undefined) =>
  d
    ? new Date(d).toLocaleString('es', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
    : '—'

export const orderNo = (n: number | null | undefined) => (n == null ? '—' : `OT-${String(n).padStart(5, '0')}`)

export const ORDER_STATUS: Record<string, string> = {
  en_diagnostico: 'En diagnóstico',
  en_reparacion: 'En reparación',
  finalizada: 'Finalizada',
  cancelada: 'Cancelada',
}
export const ITEM_STATUS: Record<string, string> = {
  pendiente_asignacion: 'Pendiente de asignación',
  asignado: 'Asignado',
  en_proceso: 'En proceso',
  finalizado: 'Finalizado',
}
export const ASSIGN_STATUS: Record<string, string> = {
  asignado: 'Asignado',
  en_proceso: 'En proceso',
  finalizado: 'Finalizado',
}
export const ROLE_LABEL: Record<string, string> = {
  admin: 'Administrador',
  recepcionista: 'Recepcionista',
  tecnico: 'Técnico',
}
export const PAY_METHODS: Record<string, string> = {
  efectivo: 'Efectivo',
  transferencia: 'Transferencia',
  tarjeta: 'Tarjeta',
  cheque: 'Cheque',
  otro: 'Otro',
}

export const errMsg = (e: unknown): string => {
  const m = (e as { message?: string })?.message ?? String(e)
  if (m.includes('row-level security')) return 'No tienes permiso para realizar esta acción.'
  if (m.includes('trucks_plate_unique')) return 'Ya existe un camión registrado con esa placa.'
  if (m.includes('duplicate key')) return 'Ese registro ya existe.'
  return m
}

// Importes en centavos (evita errores de decimales al comparar totales).
export const cents = (n: number | string | null | undefined) => Math.round(Number(n ?? 0) * 100)

// Los usuarios sin correo real entran con "usuario"; internamente es usuario@taller.local
export const LOGIN_DOMAIN = 'taller.local'
export const toLoginEmail = (input: string) => {
  const v = input.trim()
  return v.includes('@') ? v : `${v.toLowerCase()}@${LOGIN_DOMAIN}`
}
export const loginName = (email: string | null | undefined) =>
  !email ? '' : email.toLowerCase().endsWith(`@${LOGIN_DOMAIN}`) ? email.split('@')[0] : email
