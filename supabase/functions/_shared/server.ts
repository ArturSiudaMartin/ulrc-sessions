// Shared by the server functions: the service client (it can do anything, so every function checks who is asking) and replies.
import { createClient } from 'npm:@supabase/supabase-js@2';

export const server = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' };
export const reply = (body: unknown) => new Response(JSON.stringify(body), { headers: { ...cors, 'Content-Type': 'application/json' } });
export const preflight = (req: Request) => req.method === 'OPTIONS' ? new Response('ok', { headers: cors }) : null;
