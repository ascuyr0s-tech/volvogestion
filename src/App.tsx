import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider, useAuth } from './hooks/useAuth'
import { ToastProvider } from './hooks/useToast'
import Layout from './components/Layout'
import { RequireAuth, RequireRole } from './routes/guards'
import Login from './pages/Login'
import Dashboard from './pages/Dashboard'
import Orders from './pages/Orders'
import OrderDetail from './pages/OrderDetail'
import Clients from './pages/Clients'
import Trucks from './pages/Trucks'
import MyJobs from './pages/MyJobs'
import Payments from './pages/Payments'
import Reports from './pages/Reports'
import Documents from './pages/Documents'
import Users from './pages/Users'

function Home() {
  const { profile } = useAuth()
  return profile?.role === 'tecnico' ? <Navigate to="/mis-trabajos" replace /> : <Dashboard />
}

export default function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route element={<RequireAuth />}>
              <Route element={<Layout />}>
                <Route path="/" element={<Home />} />
                <Route path="/clientes" element={<Clients />} />
                <Route path="/camiones" element={<Trucks />} />
                <Route path="/documentos" element={<Documents />} />
                <Route element={<RequireRole roles={['tecnico']} />}>
                  <Route path="/mis-trabajos" element={<MyJobs />} />
                </Route>
                <Route element={<RequireRole roles={['admin', 'recepcionista']} />}>
                  <Route path="/ordenes" element={<Orders />} />
                  <Route path="/ordenes/:id" element={<OrderDetail />} />
                </Route>
                <Route element={<RequireRole roles={['admin']} />}>
                  <Route path="/cobros" element={<Payments />} />
                  <Route path="/reportes" element={<Reports />} />
                  <Route path="/usuarios" element={<Users />} />
                </Route>
                <Route path="*" element={<Navigate to="/" replace />} />
              </Route>
            </Route>
          </Routes>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  )
}
