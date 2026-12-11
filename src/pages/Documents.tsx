import Attachments from '../components/Attachments'
import { useAuth } from '../hooks/useAuth'

export default function Documents() {
  const { profile } = useAuth()
  const isAdmin = profile?.role === 'admin'
  return (
    <>
      <div className="page-head">
        <h1>Documentos y manuales</h1>
      </div>
      <div className="card">
        <p className="muted" style={{ marginTop: 0 }}>
          Manuales y documentos técnicos generales del taller.
          {isAdmin ? ' Solo el administrador puede subir o eliminar archivos aquí.' : ''} Los documentos de cada orden se encuentran dentro de la orden.
        </p>
        <Attachments orderId={null} canUpload={isAdmin} canDelete={isAdmin} category="manual" />
      </div>
    </>
  )
}
