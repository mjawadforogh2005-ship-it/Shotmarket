import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
declare const Deno: {
  env: {
    get: (key: string) => string | undefined;
  };
  serve: (handler: (req: Request) => Promise<Response> | Response) => void;
};
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
function reply(status: number, body: object) {
  return Response.json(body, {status, headers: {...corsHeaders, "Cache-Control": "no-store"}});
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, {status: 204, headers: corsHeaders});
  if (req.method !== "POST") return reply(405, {error: "Method not allowed."});
  const token = req.headers.get("Authorization")?.match(/^Bearer (.+)$/i)?.[1];
  if (!token) return reply(401, {error: "Open checkout in the browser used for payment."});
  const body = await req.json().catch(() => null);
  if (!body?.paymentId || !body.albumId) return reply(400, {error: "The payment reference is missing."});
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: {persistSession: false, autoRefreshToken: false},
  });
  const {data: auth, error: authError} = await admin.auth.getUser(token);
  if (authError || !auth.user) return reply(401, {error: "Open checkout in the browser used for payment."});
  const {data: payment, error} = await admin.from("payments").select("status, selected_photos, user_id")
    .eq("id", body.paymentId).eq("album_id", body.albumId).eq("customer_id", auth.user.id).maybeSingle();
  if (error) return reply(503, {error: "Could not check the payment. Try again shortly."});
  if (!payment) return reply(404, {error: "No matching payment for this customer session."});
  if (payment.status !== "paid") return reply(403, {error: "Payment has not been approved."});
  const ids = payment.selected_photos;
  if (!Array.isArray(ids) || !ids.length) return reply(409, {error: "This payment has no saved photo selection."});
  const {data: photos, error: photoError} = await admin.from("photos").select("id,file_name,storage_path")
    .eq("album_id",body.albumId).eq("user_id",payment.user_id).in("id",ids);
  if (photoError) return reply(503, {error: "Could not load the purchased photos."});
  const downloads = [];
  for (const photo of photos || []) {
    const path = photo.storage_path;
    if (typeof path !== "string" || !path.startsWith(payment.user_id + "/") || path.split("/").some(part => !part || part === "." || part === "..")) continue;
    for (const bucket of ["shotmarket-private", "shotmarket-photos"]) {
      const {data, error} = await admin.storage.from(bucket).createSignedUrl(path, 7200, {download: photo.file_name || true});
      if (data?.signedUrl && !error) {
        downloads.push({id:photo.id, file_name:photo.file_name, downloadUrl:data.signedUrl});
        break;
      }
    }
  }
  const missing = new Set(ids).size - downloads.length;
  if (!downloads.length) return reply(409, {error: "The original file is unavailable. Ask the photographer to restore it, then try again. Your payment is still approved."});
  return reply(200, {success:true, downloads, missing});
});
