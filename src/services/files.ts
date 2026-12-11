import { supabase } from '../lib/supabase'

const BUCKET = 'documentos-taller'

const safeName = (n: string) =>
  n.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9._-]+/g, '_').slice(-80)

export async function uploadAttachment(file: File, orderId: string | null, category: string) {
  const folder = orderId ? `orders/${orderId}` : 'general'
  const path = `${folder}/${crypto.randomUUID()}-${safeName(file.name)}`
  const up = await supabase.storage.from(BUCKET).upload(path, file, { contentType: file.type || undefined })
  if (up.error) throw up.error
  const ins = await supabase.from('attachments').insert({
    order_id: orderId,
    file_name: file.name,
    storage_path: path,
    mime_type: file.type || null,
    size_bytes: file.size,
    category,
  })
  if (ins.error) {
    await supabase.storage.from(BUCKET).remove([path])
    throw ins.error
  }
}

export async function openAttachment(path: string, fileName: string) {
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, 90, { download: fileName })
  if (error || !data) throw error ?? new Error('No se pudo abrir el archivo.')
  window.location.href = data.signedUrl
}

export async function deleteAttachment(id: string, path: string) {
  const r = await supabase.storage.from(BUCKET).remove([path])
  if (r.error) throw r.error
  const d = await supabase.from('attachments').delete().eq('id', id)
  if (d.error) throw d.error
}
