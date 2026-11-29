import { createClient } from '@supabase/supabase-js'
import { HttpError, json, withAuth } from '../_shared/http.js'
import { isAdminProfile } from '../_shared/domain/admin.js'

const env = (name: string): string => Deno.env.get(name) ?? ''
const authClient = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'))
const db = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'))
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const PAGE_SIZE = 20

Deno.serve(withAuth(async ({ req, userId }: { req: Request; userId: string }) => {
  const { data: actor, error: actorError } = await db.from('profiles').select('role').eq('id', userId).maybeSingle()
  if (actorError) throw new HttpError(500, 'Não foi possível validar a permissão administrativa.')
  if (!isAdminProfile(actor)) throw new HttpError(403, 'Acesso restrito à administração.')

  const body = await req.json().catch(() => null)
  const rawSearch = typeof body?.search === 'string' ? body.search.trim().slice(0, 80) : ''
  const search = rawSearch.replace(/[,%_()]/g, ' ').trim()
  const rawPage = Number(body?.page ?? 0)
  const page = Number.isInteger(rawPage) ? Math.max(0, Math.min(rawPage, 5000)) : 0
  const from = page * PAGE_SIZE

  let query = db.from('profiles')
    .select('id, full_name, plan, role, created_at', { count: 'exact' })
    .eq('role', 'student')
    .order('created_at', { ascending: false })
    .range(from, from + PAGE_SIZE - 1)
  if (search) {
    query = UUID.test(search) ? query.eq('id', search) : query.ilike('full_name', `%${search}%`)
  }

  const { data, error, count } = await query
  if (error) throw new HttpError(500, 'Não foi possível carregar a lista de alunos.')
  return json({ students: data ?? [], total: count ?? 0, page, pageSize: PAGE_SIZE })
}, authClient))
