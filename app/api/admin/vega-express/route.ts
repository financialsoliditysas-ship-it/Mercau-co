import { NextResponse } from 'next/server';
import { getSupabaseAdminClient } from '@/lib/supabase-admin';
import { accountUser } from '@/lib/account-server';

export const dynamic = 'force-dynamic';

async function authorized(request: Request): Promise<'ISAI' | 'YEISON' | null> {
  try {
    const user = await accountUser(request);
    const email = user.email?.trim().toLowerCase();
    if (email === 'isveri.20@gmail.com') return 'ISAI';
    if (email === 'yeinsonrivera18@gmail.com') return 'YEISON';
    return null;
  } catch { return null; }
}

const uuid = (v: unknown) => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const date = (v: unknown) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v;
const integer = (v: unknown, max: number) => Number.isSafeInteger(v) && Number(v) > 0 && Number(v) <= max;
const fail = (error: string, status = 400) => NextResponse.json({ ok: false, error }, { status });

export async function GET(request: Request) {
  if (!await authorized(request)) return fail('Inicia sesión con una cuenta autorizada.', 401);
  try {
    const db = getSupabaseAdminClient();
    const [businesses, couriers] = await Promise.all([
      db.from('vega_express_businesses').select('*').order('name'),
      db.from('vega_express_couriers').select('*').order('name')
    ]);
    if (businesses.error || couriers.error) throw new Error('No se pudo cargar el liquidador. Revisa la migración.');
    async function all(table: 'vega_express_entries' | 'vega_express_payments') {
      const rows: Record<string, unknown>[] = [];
      for (let start = 0; ; start += 1000) {
        const { data, error } = await db.from(table).select('*').order('id').range(start, start + 999);
        if (error) throw new Error('No se pudo cargar el historial.');
        rows.push(...(data || []));
        if (!data || data.length < 1000) return rows;
      }
    }
    const [entries, payments] = await Promise.all([all('vega_express_entries'), all('vega_express_payments')]);
    return NextResponse.json({ ok: true, businesses: businesses.data, couriers: couriers.data, entries, payments }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) { return fail(error instanceof Error ? error.message : 'Error al cargar.', 500); }
}

export async function POST(request: Request) {
  const actor = await authorized(request);
  if (!actor) return fail('Inicia sesión con una cuenta autorizada.', 401);
  try {
    const body = await request.json();
    const db = getSupabaseAdminClient();
    if (body.action === 'business' || body.action === 'courier') {
      const name = String(body.name || '').trim();
      if (name.length < 2 || name.length > 120) return fail('Escribe un nombre de 2 a 120 caracteres.');
      const table = body.action === 'business' ? 'vega_express_businesses' : 'vega_express_couriers';
      const { error } = await db.from(table).insert({ name });
      if (error) return fail(error.code === '23505' ? 'Ese nombre ya existe.' : 'No se pudo guardar el nombre.');
    } else if (body.action === 'entry') {
      if (!uuid(body.requestId) || !uuid(body.businessId) || !uuid(body.courierId) || !date(body.date) || !integer(body.quantity, 10000) || !integer(body.unitFee, 1000000)) return fail('Revisa los datos de la liquidación.');
      const { error } = await db.from('vega_express_entries').insert({ request_id: body.requestId, business_id: body.businessId, courier_id: body.courierId, service_date: body.date, quantity: body.quantity, unit_fee: body.unitFee, created_by: actor });
      if (error && error.code !== '23505') return fail('No se pudo guardar la liquidación.');
    } else if (body.action === 'payment') {
      if (!uuid(body.requestId) || !uuid(body.courierId) || !date(body.date) || !integer(body.amount, 1000000000) || typeof body.note !== 'string' || body.note.length > 250) return fail('Revisa los datos del abono.');
      const { error } = await db.rpc('vega_express_record_payment', { p_courier: body.courierId, p_date: body.date, p_amount: body.amount, p_note: body.note, p_request: body.requestId, p_actor: actor });
      if (error) return fail(error.message.includes('saldo pendiente') ? 'El abono supera el saldo pendiente.' : 'No se pudo registrar el abono.');
    } else return fail('Acción inválida.');
    return NextResponse.json({ ok: true });
  } catch { return fail('No se pudo guardar la información.', 500); }
}
