"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getPool } from "@/db";
import { requireOperationsAccess } from "@/lib/auth/server";
import { easternToday, normalizeBookingListQuery } from "@/lib/crm/booking-list";
import { actionFailureResult } from "@/lib/next-control-flow";

const PAGES = { bookings: "/bookings" } as const;
type SavedViewPage = keyof typeof PAGES;

const pageSchema = z.enum(["bookings"]);

function normalizeQuery(page: SavedViewPage, query: string) {
  if (page === "bookings") return normalizeBookingListQuery(query, easternToday());
  return query;
}

/** Save the current filters under a name (replacing a view with the same name). */
export async function saveViewAction(formData: FormData) {
  try {
    const access = await requireOperationsAccess();
    const input = z.object({
      page: pageSchema,
      name: z.string().trim().min(1, "Give the view a name.").max(60),
      query: z.string().max(2_000),
      makeDefault: z.boolean(),
    }).parse({
      page: formData.get("page"),
      name: formData.get("name"),
      query: formData.get("query") ?? "",
      makeDefault: formData.get("makeDefault") === "on" || formData.get("makeDefault") === "1",
    });
    const query = normalizeQuery(input.page, input.query);
    const client = await getPool().connect();
    try {
      await client.query("BEGIN");
      if (input.makeDefault) {
        await client.query(
          `UPDATE crm.saved_views SET is_default = false, updated_at = now()
           WHERE user_id = $1::uuid AND page = $2 AND is_default`,
          [access.user.id, input.page],
        );
      }
      await client.query(
        `
          INSERT INTO crm.saved_views (user_id, page, name, query, is_default)
          VALUES ($1::uuid, $2, $3, $4, $5::boolean)
          ON CONFLICT (user_id, page, lower(name))
          DO UPDATE SET query = EXCLUDED.query,
            is_default = EXCLUDED.is_default OR crm.saved_views.is_default,
            updated_at = now()
        `,
        [access.user.id, input.page, input.name, query, input.makeDefault],
      );
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
    revalidatePath(PAGES[input.page]);
    return { ok: true as const };
  } catch (error) {
    return actionFailureResult(error, "Could not save that view.");
  }
}

/** Make a saved view the default for its page, or clear the default (viewId empty). */
export async function setDefaultViewAction(formData: FormData) {
  const access = await requireOperationsAccess();
  const input = z.object({
    page: pageSchema,
    viewId: z.string().uuid().optional(),
  }).parse({
    page: formData.get("page"),
    viewId: formData.get("viewId") || undefined,
  });
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    await client.query(
      `UPDATE crm.saved_views SET is_default = false, updated_at = now()
       WHERE user_id = $1::uuid AND page = $2 AND is_default`,
      [access.user.id, input.page],
    );
    if (input.viewId) {
      await client.query(
        `UPDATE crm.saved_views SET is_default = true, updated_at = now()
         WHERE id = $1::uuid AND user_id = $2::uuid AND page = $3`,
        [input.viewId, access.user.id, input.page],
      );
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
  revalidatePath(PAGES[input.page]);
}

export async function deleteViewAction(formData: FormData) {
  const access = await requireOperationsAccess();
  const input = z.object({ page: pageSchema, viewId: z.string().uuid() }).parse({
    page: formData.get("page"),
    viewId: formData.get("viewId"),
  });
  await getPool().query(
    `DELETE FROM crm.saved_views WHERE id = $1::uuid AND user_id = $2::uuid AND page = $3`,
    [input.viewId, access.user.id, input.page],
  );
  revalidatePath(PAGES[input.page]);
}
