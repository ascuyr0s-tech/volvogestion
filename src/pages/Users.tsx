import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { supabase, signupClient } from '../lib/supabase'
import { useAuth } from '../hooks/useAuth'
import { useToast } from '../hooks/useToast'
import { Badge, Empty, Field, Loading, Modal } from '../components/ui'
import { dateShort, errMsg, ROLE_LABEL } from '../lib/format'
import type { Profile, Role } from '../types'

export default function Users() {
  const { profile: me } = useAuth()
  const toast = useToast()
  const [list, setList] = useState<Profile[] | null>(null)
  const [edit, setEdit] = useState<Profile | null>(null)
  const [creating, setCreating] = useState(false)

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('profiles').select('*').order('full_name')
    if (error) toast.error(errMsg(error))
    setList((data as Profile[]) ?? [])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => {
    void load()
  }, [load])

  return (
    <>
      <div className="page-head">
        <h1>Usuarios</h1>
        <button onClick={() => setCreating(true)}>Crear usuario</button>
      </div>
      {list === null ? (
        <Loading />
      ) : list.length === 0 ? (
        <Empty text="No hay usuarios." />
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Nombre</th>
                <th>Correo</th>
                <th>Rol</th>
                <th>Especialidad</th>
                <th>Estado</th>
                <th>Alta</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {list.map((u) => (
                <tr key={u.id}>
                  <td>
                    <b>{u.full_name || '—'}</b>
                  </td>
                  <td>{u.email}</td>
                  <td>
                    <Badge value={u.role} />
                  </td>
                  <td>{u.specialty ?? '—'}</td>
                  <td>{u.is_active ? 'Activo' : <Badge value="inactivo" />}</td>
                  <td>{dateShort(u.created_at)}</td>
                  <td className="num">
                    <button className="small ghost" onClick={() => setEdit(u)}>
                      Editar
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {creating && (
        <CreateUser
          onClose={() => setCreating(false)}
          onDone={() => {
            setCreating(false)
            void load()
          }}
        />
      )}
      {edit && (
        <EditUser
          user={edit}
          isSelf={edit.id === me?.id}
          onClose={() => setEdit(null)}
          onDone={() => {
            setEdit(null)
            void load()
          }}
        />
      )}
    </>
  )
}

function RoleSelect({ value, onChange, disabled }: { value: Role; onChange: (r: Role) => void; disabled?: boolean }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value as Role)} disabled={disabled}>
      {(Object.keys(ROLE_LABEL) as Role[]).map((r) => (
        <option key={r} value={r}>
          {ROLE_LABEL[r]}
        </option>
      ))}
    </select>
  )
}

function CreateUser({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const toast = useToast()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [role, setRole] = useState<Role>('tecnico')
  const [specialty, setSpecialty] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (password.length < 6) return toast.error('La contraseña debe tener al menos 6 caracteres.')
    setBusy(true)
    try {
      const { data, error } = await signupClient.auth.signUp({
        email: email.trim(),
        password,
        options: { data: { full_name: name.trim() } },
      })
      if (error) throw error
      const uid = data.user?.id
      if (!uid || (data.user?.identities && data.user.identities.length === 0)) {
        throw new Error('Ese correo ya está registrado.')
      }
      // El perfil lo crea el sistema como "técnico"; aquí el administrador define el rol real.
      const up = await supabase
        .from('profiles')
        .update({ role, specialty: specialty.trim() || null, full_name: name.trim() })
        .eq('id', uid)
      if (up.error) throw up.error
      toast.ok('Usuario creado.')
      onDone()
    } catch (err) {
      toast.error(errMsg(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal title="Crear usuario" onClose={onClose}>
      <form onSubmit={submit}>
        <Field label="Nombre completo">
          <input required value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Correo">
          <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" />
        </Field>
        <Field label="Contraseña inicial" hint="Mínimo 6 caracteres. Entrégasela a la persona.">
          <input required type="text" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="off" />
        </Field>
        <div className="row">
          <Field label="Rol">
            <RoleSelect value={role} onChange={setRole} />
          </Field>
          <Field label="Especialidad (opcional)">
            <input value={specialty} onChange={(e) => setSpecialty(e.target.value)} placeholder="Ej.: motores, frenos" />
          </Field>
        </div>
        <div className="modal-foot">
          <button type="button" className="ghost" onClick={onClose}>
            Cancelar
          </button>
          <button disabled={busy}>{busy ? 'Creando…' : 'Crear usuario'}</button>
        </div>
      </form>
    </Modal>
  )
}

function EditUser({ user, isSelf, onClose, onDone }: { user: Profile; isSelf: boolean; onClose: () => void; onDone: () => void }) {
  const toast = useToast()
  const [name, setName] = useState(user.full_name)
  const [role, setRole] = useState<Role>(user.role)
  const [specialty, setSpecialty] = useState(user.specialty ?? '')
  const [active, setActive] = useState(user.is_active)
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    const { error } = await supabase
      .from('profiles')
      .update({ full_name: name.trim(), role, specialty: specialty.trim() || null, is_active: active })
      .eq('id', user.id)
    setBusy(false)
    if (error) return toast.error(errMsg(error))
    toast.ok('Usuario actualizado.')
    onDone()
  }

  return (
    <Modal title={`Editar — ${user.email ?? ''}`} onClose={onClose}>
      <form onSubmit={submit}>
        <Field label="Nombre completo">
          <input required value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <div className="row">
          <Field label="Rol" hint={isSelf ? 'No puedes cambiar tu propio rol.' : undefined}>
            <RoleSelect value={role} onChange={setRole} disabled={isSelf} />
          </Field>
          <Field label="Especialidad">
            <input value={specialty} onChange={(e) => setSpecialty(e.target.value)} />
          </Field>
        </div>
        <Field label="Estado" hint={isSelf ? 'No puedes desactivarte a ti mismo.' : 'Un usuario desactivado no puede entrar; su historial se conserva.'}>
          <select value={active ? '1' : '0'} onChange={(e) => setActive(e.target.value === '1')} disabled={isSelf}>
            <option value="1">Activo</option>
            <option value="0">Desactivado</option>
          </select>
        </Field>
        <div className="modal-foot">
          <button type="button" className="ghost" onClick={onClose}>
            Cancelar
          </button>
          <button disabled={busy}>{busy ? 'Guardando…' : 'Guardar cambios'}</button>
        </div>
      </form>
    </Modal>
  )
}
