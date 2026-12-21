import { getPool } from "@/db";
import { requireAdminConsole } from "@/lib/auth/server";

export const dynamic = "force-dynamic";

/** A photo or screenshot a runner attached to a results update. Admin sign-in only. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  await requireAdminConsole();
  const { id } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return new Response("Not found", { status: 404 });
  const found = await getPool().query<{ content_type: string; data: string }>(
    `SELECT content_type, data FROM public.update_attachments WHERE id = $1::uuid`,
    [id],
  );
  const row = found.rows[0];
  if (!row || !["image/jpeg", "image/png"].includes(row.content_type)) return new Response("Not found", { status: 404 });
  return new Response(Buffer.from(row.data, "base64"), {
    headers: {
      "Content-Type": row.content_type,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'",
    },
  });
}
