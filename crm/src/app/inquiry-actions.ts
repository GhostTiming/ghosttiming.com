"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getPool } from "@/db";
import { requireAdminConsole } from "@/lib/auth/server";
import { inquiryStatuses } from "@/lib/crm/inquiries";

function revalidateInquiries() {
  revalidatePath("/website/inquiries");
}

export async function updateInquiryStatusAction(formData: FormData) {
  const access = await requireAdminConsole();
  const id = z.string().uuid().parse(formData.get("id"));
  const status = z.enum(inquiryStatuses).parse(formData.get("status"));
  await getPool().query(
    `
      UPDATE crm.website_inquiries
      SET status = $2,
          handled_at = CASE WHEN $2 = 'new' THEN NULL ELSE now() END,
          handled_by_user_id = CASE WHEN $2 = 'new' THEN NULL ELSE $3::uuid END,
          updated_at = now()
      WHERE id = $1::uuid
    `,
    [id, status, access.user.id],
  );
  revalidateInquiries();
}

export async function saveInquiryNotesAction(formData: FormData) {
  await requireAdminConsole();
  const id = z.string().uuid().parse(formData.get("id"));
  const notes = String(formData.get("notes") ?? "").trim().slice(0, 4000);
  await getPool().query(
    `UPDATE crm.website_inquiries SET notes = NULLIF($2, ''), updated_at = now() WHERE id = $1::uuid`,
    [id, notes],
  );
  revalidateInquiries();
}
