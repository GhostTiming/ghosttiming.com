import { getPool } from "@/db";
import { requireBookingOperator } from "@/lib/auth/server";
import { isNextNotFoundError, rethrowNextControlFlow } from "@/lib/next-control-flow";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Streams an expense receipt to signed-in users who can see this booking's money. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ bookingId: string; expenseId: string }> },
) {
  const { bookingId, expenseId } = await params;
  if (!UUID.test(bookingId) || !UUID.test(expenseId)) {
    return new Response("Not found", { status: 404 });
  }
  try {
    const { access, organizationId } = await requireBookingOperator(bookingId);
    if (!access.canViewFinancials(organizationId)) {
      return new Response("Not found", { status: 404 });
    }
    const result = await getPool().query<{
      receipt: Buffer | null;
      receipt_mime: string | null;
      receipt_name: string | null;
    }>(
      `SELECT receipt, receipt_mime, receipt_name FROM crm.booking_expenses
       WHERE id = $1::uuid AND booking_id = $2::uuid`,
      [expenseId, bookingId],
    );
    const row = result.rows[0];
    if (!row?.receipt) return new Response("Not found", { status: 404 });
    const name = (row.receipt_name ?? "receipt").replace(/[^\w.\- ]+/g, "_");
    return new Response(new Uint8Array(row.receipt), {
      headers: {
        "Content-Type": row.receipt_mime ?? "application/octet-stream",
        "Content-Disposition": `inline; filename="${name}"`,
        "Cache-Control": "private, max-age=3600",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    if (isNextNotFoundError(error)) return new Response("Not found", { status: 404 });
    rethrowNextControlFlow(error);
    return new Response("Could not load the receipt.", { status: 500 });
  }
}
