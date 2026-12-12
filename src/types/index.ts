export type Role = 'admin' | 'recepcionista' | 'tecnico'

export interface Profile {
  id: string
  full_name: string
  email: string | null
  role: Role
  specialty: string | null
  is_active: boolean
  created_at: string
}

export interface Client {
  id: string
  name: string
  phone: string | null
  notes: string | null
  created_at: string
  created_by: string | null
}

export interface Truck {
  id: string
  client_id: string
  plate: string
  brand: string | null
  model: string | null
  notes: string | null
  created_at: string
  clients?: { name: string } | null
}

export interface WorkOrder {
  id: string
  order_number: number
  entry_date: string
  client_id: string
  truck_id: string
  reported_problem: string
  status: string
  notes: string | null
  total_amount: number | null
  finished_at: string | null
  created_by: string | null
  clients?: { name: string; phone: string | null } | null
  trucks?: { plate: string; brand: string | null; model: string | null } | null
}

export interface WorkItem {
  id: string
  order_id: string
  description: string
  status: string
  notes: string | null
  final_result: string | null
  created_at: string
}

export interface Assignment {
  id: string
  item_id: string
  technician_id: string
  status: string
  notes: string | null
  result: string | null
  started_at: string | null
  finished_at: string | null
  unassigned_at: string | null
  created_at: string
  profiles?: { full_name: string } | null
}

export interface Part {
  id: string
  order_id: string
  item_id: string | null
  description: string
  quantity: number
  unit_price: number | null
  amount: number
  technician_id: string | null
  created_at: string
  profiles?: { full_name: string } | null
}

export interface Payment {
  id: string
  order_id: string
  payment_date: string
  amount: number
  method: string
  notes: string | null
  created_at: string
}

export interface Attachment {
  id: string
  order_id: string | null
  file_name: string
  storage_path: string
  mime_type: string | null
  size_bytes: number | null
  category: string
  created_at: string
}

export interface MyJob {
  assignment_id: string
  item_id: string
  order_id: string
  order_number: number
  plate: string
  brand: string | null
  model: string | null
  item_description: string
  item_notes: string | null
  assigned_at: string
  status: string
  assignment_notes: string | null
  result: string | null
  started_at: string | null
  finished_at: string | null
  order_status: string
}

export interface ItemCost {
  item_id: string
  amount: number
}
