// Staff sign-in and role checks. Every staff API call passes through here.
import { admin } from "./util.js";

// What each role may do. Health answers ("clinical") are limited to owner and therapist.
export const PERMS = {
  owner: ["register", "clients", "clinical", "overview"],
  manager: ["register", "clients", "overview"],
  reception: ["register", "clients"],
  therapist: ["register", "clients", "clinical"]
};

/** Returns { user, role, name } for an active staff member with a valid Supabase session, else null. */
export async function requireStaff(req) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) return null;
  const db = admin();
  const { data, error } = await db.auth.getUser(token);
  if (error || !data?.user) return null;
  const { data: row } = await db
    .from("staff_roles")
    .select("role, full_name, active")
    .eq("user_id", data.user.id)
    .maybeSingle();
  if (!row || !row.active) return null;
  return { user: data.user, role: row.role, name: row.full_name };
}

export const can = (role, perm) => (PERMS[role] || []).includes(perm);

/** Audit entry. Pass ids and field names only, never health answers. */
export async function audit(db, actorId, action, recordType, recordId, metadata = {}) {
  const { error } = await db.from("audit_logs").insert({
    actor_user_id: actorId, action, record_type: recordType, record_id: String(recordId ?? ""), metadata
  });
  if (error) console.error("audit failed:", action, error.message);
}
