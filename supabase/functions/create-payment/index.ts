import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

declare const Deno: {
  env: { get: (key: string) => string | undefined };
  serve: (handler: (request: Request) => Promise<Response> | Response) => void;
};

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function respond(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS")
    return new Response(null, { status: 204, headers: corsHeaders });
  if (request.method !== "POST")
    return respond({ error: "Method not allowed." }, 405);

  const authorization = request.headers.get("Authorization");
  if (!authorization)
    return respond({ error: "A customer session is required." }, 401);

  let body: {
    albumId?: string;
    galleryToken?: string;
    selectedPhotoIds?: string[];
    receipt?: string;
    receiptType?: string;
    requestId?: string;
  };
  try {
    body = await request.json();
  } catch {
    return respond({ error: "Invalid request body." }, 400);
  }
  const {
    albumId,
    galleryToken,
    selectedPhotoIds = [],
    receipt, receiptType, requestId,
  } = body;
  if (!albumId || !galleryToken || !Array.isArray(selectedPhotoIds) || !selectedPhotoIds.length) {
    return respond(
      { error: "Album, gallery token, and selected photos are required." },
      400,
    );
  }

  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey =
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ||
    Deno.env.get("SUPABASE_SECRET_KEY");
  if (!url || !serviceKey)
    return respond({ error: "Missing Supabase server configuration." }, 500);

  const admin = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const token = authorization.replace(/^Bearer\s+/i, "");
  const { data: userData, error: userError } = await admin.auth.getUser(token);
  if (userError || !userData.user)
    return respond({ error: "Customer session is invalid." }, 401);

  const { data: album, error: albumError } = await admin
    .from("albums")
    .select("id, user_id")
    .eq("id", albumId)
    .eq("gallery_token", galleryToken)
    .maybeSingle();
  if (albumError || !album)
    return respond({ error: "Gallery not found or token is invalid." }, 404);

  const uniquePhotoIds = [...new Set(selectedPhotoIds)];
  if (!requestId || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestId)) {
    return respond({error: "Invalid request identifier."}, 400);
  }
  const fields = "id, album_id, status, selected_photos, amount, currency";
  const existing = () => admin.from("payments").select(fields).eq("id", requestId)
    .eq("customer_id", userData.user.id).eq("album_id", album.id).maybeSingle();
  const previous = await existing();
  if (previous.data) return respond({success: true, payment: previous.data});
  const signatures: Record<string, string> = {
    "application/pdf": "%PDF-", "image/jpeg": "\xff\xd8\xff", "image/png": "\x89PNG\r\n\x1a\n",
  };
  if (typeof receipt !== "string" || receipt.length > 4194304 || !receiptType || !Object.hasOwn(signatures, receiptType)) {
    return respond({error: "Attach a PDF, JPG or PNG up to 3 MB."}, 400);
  }
  try {
    if (!atob(receipt).startsWith(signatures[receiptType])) throw new Error();
  } catch {
    return respond({error: "The receipt does not match its file type."}, 400);
  }
  const {data: profile} = await admin.from("profiles").select("bank_currency, bank_account_number")
    .eq("id",album.user_id).maybeSingle();
  if (!profile?.bank_account_number) return respond({error: "Photographer payment details are unavailable."}, 409);
  const { data: photos, error: photosError } = await admin
    .from("photos")
    .select("id, price")
    .eq("album_id", album.id)
    .eq("is_available", true)
    .in("id", uniquePhotoIds);
  if (photosError || !photos || photos.length !== uniquePhotoIds.length) {
    return respond(
      { error: "One or more selected photos are unavailable." },
      400,
    );
  }

  const amount =
    photos.reduce((sum, photo) => sum + Number(photo.price || 0), 0) ||
    photos.length * 1000;
  const { data: payment, error: paymentError } = await admin
    .from("payments")
    .insert({
      album_id: album.id,
      user_id: album.user_id,
      customer_id: userData.user.id,
      amount,
      id: requestId,
      currency: profile.bank_currency,
      receipt_type: receiptType,
      receipt_data: receipt,
      status: "pending",
      selected_photos: uniquePhotoIds,
    })
    .select("id, album_id, status, selected_photos, amount, currency")
    .single();
  if (paymentError?.code === "23505") {
    const duplicate = await existing();
    if (duplicate.data) return respond({success: true, payment: duplicate.data});
  }
  if (paymentError || !payment)
    return respond(
      { error: paymentError?.message || "Could not create payment." },
      500,
    );
  return respond({ success: true, payment }, 201);
});
