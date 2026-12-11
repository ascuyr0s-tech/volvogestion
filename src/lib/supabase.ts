import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const isConfigured = Boolean(url && anonKey)

const safeUrl = url || 'https://placeholder.supabase.co'
const safeKey = anonKey || 'placeholder-key'

// Cliente normal: conserva la sesión de quien está trabajando.
export const supabase = createClient(safeUrl, safeKey)

// Segundo cliente: solo para crear cuentas nuevas sin cerrar la sesión del administrador.
export const signupClient = createClient(safeUrl, safeKey, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
    storageKey: 'taller-signup-temporal',
  },
})
