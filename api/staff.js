// Staff console API. One function covers the daily register, client directory, consultations and the
// owner/manager overview. It replaces the old key-only view so the project stays within the Hobby plan's function limit.
//   Staff accounts:  Authorization: Bearer <staff Supabase session token>. The role is checked on every call.
//   Legacy view:     GET with header x-staff-key (the old bookings and wallets page). Owner key only.
import { timingSafeEqual } from "node:crypto";
import { admin, send, methodGuard, normalizePhone, isEmail, lagosToday } from "./_lib/util.js";
import { requireStaff, can, audit, PERMS } from "./_lib/staff.js";
import { FORMS, formList, checkAnswers, FORM_KEYS, SHARED_FORM, SERVICE_KEYS, SERVICES, ENQUIRY_CATEGORIES, ENQUIRY_STATUSES, duplicateConcepts } from "./_lib/ops-forms.js";

const VISIT_PURPOSES = ["inquiry", "booking", "walk_in", "follow_up"];
const VISIT_STATUSES = ["arrived", "in_service", "completed", "cancelled", "no_show"];

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function keyOk(given) {
  const want = process.env.STAFF_KEY || "";
  if (!want || !given) return false;
  const a = Buffer.from(String(given)), b = Buffer.from(want);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Strip characters that could change a PostgREST filter. */
const safeSearch = (q) => String(q || "").replace(/[%_,()*\\]/g, " ").trim().slice(0, 60);
const clean = (v, max = 300) => (v === undefined || v === null ? null : String(v).trim().slice(0, max) || null);

const ALLOWED_FROM = {
  approve: ["consent_pending"],
  hold: ["requested", "consent_pending", "approved", "postponed"],
  release: ["held"],
  decline: ["requested", "consent_pending", "approved", "held", "postponed"],
  postpone: ["requested", "consent_pending", "approved", "held"],
  complete: ["approved"]
};
// A service can take consent only while it is still open for treatment.
const CONSENTABLE = ["requested", "consent_pending", "postponed"];

/** Returns the list of service keys, or null if any key is not a bookable service. */
function parseServices(raw) {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) return null;
  const keys = [...new Set(raw.map((s) => String(s)))];
  if (keys.some((k) => !SERVICE_KEYS.includes(k))) return null;
  return keys.slice(0, 10);
}

async function addServices(db, visit, keys) {
  if (!keys.length) return;
  const { error } = await db.from("visit_services").insert(keys.map((service_key) => ({
    visit_id: visit.id, client_id: visit.client_id, service_key, status: "requested"
  })));
  if (error) throw error;
}

async function loadVisit(db, id) {
  if (!UUID_RE.test(String(id || ""))) return null;
  const { data } = await db.from("visits")
    .select("id, client_id, visit_date, purpose, status").eq("id", id).maybeSingle();
  return data || null;
}

/** A register from an earlier Lagos day is closed to ordinary staff. */
const archivedVisit = (visit) => visit.visit_date < lagosToday();

function closedFor(me, visit) {
  if (!archivedVisit(visit)) return null;
  return me.role === "owner" ? null : "This day's register is closed. Ask the owner to make a correction.";
}

async function hasConsent(db, visitServiceId) {
  const { data } = await db.from("consent_records").select("status").eq("visit_service_id", visitServiceId);
  return (data || []).some((c) => c.status === "accepted");
}

async function legacyOverview(res) {
  const db = admin();
  const { data: bookings, error: bErr } = await db.from("bookings")
    .select("id, customer_name, customer_phone, customer_email, items, preferred_date, preferred_time, amount_kobo, payment_method, status, created_at")
    .order("preferred_date", { ascending: false }).order("preferred_time", { ascending: false }).limit(300);
  if (bErr) throw bErr;
  const { data: wallets, error: wErr } = await db.from("wallets")
    .select("user_id, balance_kobo, profiles(full_name, phone, email)").order("balance_kobo", { ascending: false }).limit(1000);
  if (wErr) throw wErr;
  send(res, 200, {
    bookings: bookings || [],
    wallets: (wallets || []).map((w) => ({
      name: w.profiles?.full_name || "", phone: w.profiles?.phone || "", email: w.profiles?.email || "",
      balance: Number(w.balance_kobo) / 100
    }))
  });
}

// ---- route handlers. Each gets { req, res, me, db, body, query } ----

const routes = {
  "GET me": {
    run: async ({ me, res }) => send(res, 200, { name: me.name, role: me.role, permissions: PERMS[me.role] || [] })
  },

  "GET templates": {
    perm: "clinical",
    run: async ({ res }) => send(res, 200, { forms: formList() })
  },

  "GET register": {
    perm: "register",
    run: async ({ query, res, db }) => {
      const date = query.date ? String(query.date) : lagosToday();
      if (!DATE_RE.test(date)) return send(res, 400, { error: "Use a date like 2026-12-21." });
      const { data, error } = await db.from("visits")
        .select("id, visit_date, purpose, services, status, note, check_in, check_out, client_id, enquiry_category, enquiry_status, clients(full_name, phone, email)")
        .eq("visit_date", date).order("check_in", { ascending: true }).limit(500);
      if (error) throw error;
      send(res, 200, { date, visits: data || [] });
    }
  },

  "GET clients": {
    perm: "clients",
    run: async ({ query, res, db }) => {
      const q = safeSearch(query.q);
      if (!q) return send(res, 200, { clients: [] });
      const digits = q.replace(/\D/g, "");
      let req = db.from("clients").select("id, full_name, phone, email").limit(25);
      req = digits.length >= 4 ? req.ilike("phone", `%${digits}%`) : req.ilike("full_name", `%${q}%`);
      const { data, error } = await req.order("full_name", { ascending: true });
      if (error) throw error;
      send(res, 200, { clients: data || [] });
    }
  },

  "GET client": {
    perm: "clients",
    run: async ({ me, query, res, db }) => {
      if (!UUID_RE.test(String(query.id || ""))) return send(res, 400, { error: "Invalid client." });
      const { data: client, error } = await db.from("clients")
        .select("id, full_name, phone, email, date_of_birth, home_address, emergency_contact, created_at, updated_at")
        .eq("id", query.id).maybeSingle();
      if (error) throw error;
      if (!client) return send(res, 404, { error: "Client not found." });
      const { data: visits } = await db.from("visits")
        .select("id, visit_date, purpose, services, status, check_in, check_out")
        .eq("client_id", client.id).order("check_in", { ascending: false }).limit(50);
      let consultations = null;
      if (can(me.role, "clinical")) {
        const { data } = await db.from("consultations")
          .select("id, visit_id, services, consent_name, created_at")
          .eq("client_id", client.id).order("created_at", { ascending: false }).limit(50);
        consultations = data || [];
      }
      send(res, 200, { client, visits: visits || [], consultations });
    }
  },

  "GET consultation": {
    perm: "clinical",
    run: async ({ me, query, res, db }) => {
      if (!UUID_RE.test(String(query.id || ""))) return send(res, 400, { error: "Invalid consultation." });
      const { data: c } = await db.from("consultations")
        .select("id, client_id, visit_id, services, form_versions, consent_name, consent_at, created_at")
        .eq("id", query.id).maybeSingle();
      if (!c) return send(res, 404, { error: "Consultation not found." });
      const { data: responses } = await db.from("consultation_responses")
        .select("service, question_key, question_text, answer").eq("consultation_id", c.id).order("id", { ascending: true });
      await audit(db, me.user.id, "consultation.view", "consultation", c.id);
      send(res, 200, { consultation: c, responses: responses || [] });
    }
  },

  "GET overview": {
    perm: "overview",
    run: async ({ res }) => legacyOverview(res)
  },

  "POST client": {
    perm: "register",
    run: async ({ me, body, res, db }) => {
      const name = clean(body.full_name, 80);
      const phone = normalizePhone(body.phone);
      const email = clean(body.email, 120);
      if (!name || name.length < 2) return send(res, 400, { error: "Enter the client's full name." });
      if (!phone) return send(res, 400, { error: "Enter a valid Nigerian phone number." });
      if (email && !isEmail(email)) return send(res, 400, { error: "Enter a valid email address." });

      // Returning client: same phone means the same client. Their details are reused, never overwritten here.
      const { data: existing } = await db.from("clients").select("id, full_name, phone, email").eq("phone", phone).maybeSingle();
      if (existing) {
        await audit(db, me.user.id, "client.matched", "client", existing.id);
        return send(res, 200, { existing: true, client: existing });
      }
      const { data, error } = await db.from("clients").insert({
        full_name: name, phone, email,
        date_of_birth: DATE_RE.test(String(body.date_of_birth || "")) ? body.date_of_birth : null,
        home_address: clean(body.home_address, 200),
        emergency_contact: clean(body.emergency_contact, 120)
      }).select("id, full_name, phone, email").single();
      if (error) throw error;
      await audit(db, me.user.id, "client.created", "client", data.id);
      send(res, 201, { existing: false, client: data });
    }
  },

  "POST client-update": {
    perm: "clients",
    run: async ({ me, body, res, db }) => {
      if (!UUID_RE.test(String(body.id || ""))) return send(res, 400, { error: "Invalid client." });
      const changes = {};
      if (body.full_name !== undefined) {
        const n = clean(body.full_name, 80);
        if (!n || n.length < 2) return send(res, 400, { error: "Enter the client's full name." });
        changes.full_name = n;
      }
      if (body.email !== undefined) {
        const e = clean(body.email, 120);
        if (e && !isEmail(e)) return send(res, 400, { error: "Enter a valid email address." });
        changes.email = e;
      }
      if (body.date_of_birth !== undefined) {
        if (body.date_of_birth && !DATE_RE.test(String(body.date_of_birth))) return send(res, 400, { error: "Use a valid date of birth." });
        changes.date_of_birth = body.date_of_birth || null;
      }
      if (body.home_address !== undefined) changes.home_address = clean(body.home_address, 200);
      if (body.emergency_contact !== undefined) changes.emergency_contact = clean(body.emergency_contact, 120);
      if (!Object.keys(changes).length) return send(res, 400, { error: "Nothing to update." });
      changes.updated_at = new Date().toISOString();
      const { error } = await db.from("clients").update(changes).eq("id", body.id);
      if (error) throw error;
      await audit(db, me.user.id, "client.updated", "client", body.id, { fields: Object.keys(changes).filter((k) => k !== "updated_at") });
      send(res, 200, { ok: true });
    }
  },

  "POST visit": {
    perm: "register",
    run: async ({ me, body, res, db }) => {
      if (!UUID_RE.test(String(body.client_id || ""))) return send(res, 400, { error: "Choose a client first." });
      if (!VISIT_PURPOSES.includes(body.purpose)) return send(res, 400, { error: "Choose the visit purpose." });
      const services = parseServices(body.services);
      if (services === null) return send(res, 400, { error: "One of the selected services is not recognised." });
      let enquiryCategory = null;
      if (body.purpose === "inquiry") {
        enquiryCategory = clean(body.enquiry_category, 60);
        if (!ENQUIRY_CATEGORIES.includes(enquiryCategory)) return send(res, 400, { error: "Choose an enquiry category." });
      }
      const { data: client } = await db.from("clients").select("id").eq("id", body.client_id).maybeSingle();
      if (!client) return send(res, 404, { error: "Client not found." });
      const isInquiry = body.purpose === "inquiry";
      const { data, error } = await db.from("visits").insert({
        client_id: body.client_id, visit_date: lagosToday(), purpose: body.purpose,
        services: isInquiry ? [] : services,
        enquiry_category: enquiryCategory, enquiry_status: isInquiry ? "open" : null,
        note: clean(body.note, 300), status: "arrived", created_by: me.user.id
      }).select("id, client_id, visit_date, purpose, enquiry_category, enquiry_status, services, status, check_in").single();
      if (error) throw error;
      if (!isInquiry) await addServices(db, data, services);
      await audit(db, me.user.id, "visit.created", "visit", data.id, { purpose: data.purpose, services: services.length });
      send(res, 201, { visit: data });
    }
  },

  "POST visit-update": {
    perm: "register",
    run: async ({ me, body, res, db }) => {
      const visit = await loadVisit(db, body.id);
      if (!visit) return send(res, 404, { error: "Visit not found." });
      const closed = closedFor(me, visit);
      if (closed) return send(res, 403, { error: closed });
      const past = archivedVisit(visit);
      const reason = clean(body.correction_reason, 300);
      if (past && (!reason || reason.length < 5)) return send(res, 400, { error: "Give the reason for this correction." });

      const now = new Date().toISOString();
      const changes = {};
      if (body.check_in === true) { changes.check_in = now; changes.status = "arrived"; }
      if (body.check_out === true) { changes.check_out = now; changes.status = "completed"; }
      if (body.status !== undefined) {
        if (!VISIT_STATUSES.includes(body.status)) return send(res, 400, { error: "Unknown visit status." });
        changes.status = body.status;
      }
      if (body.enquiry_status !== undefined) {
        if (visit.purpose !== "inquiry") return send(res, 400, { error: "Only inquiries have an enquiry status." });
        if (!ENQUIRY_STATUSES.includes(body.enquiry_status)) return send(res, 400, { error: "Unknown enquiry status." });
        changes.enquiry_status = body.enquiry_status;
      }
      let convertServices = [];
      if (body.purpose !== undefined) {
        if (body.purpose !== "booking" || visit.purpose !== "inquiry") return send(res, 400, { error: "An inquiry can only be converted to a booking." });
        convertServices = parseServices(body.services);
        if (convertServices === null || !convertServices.length) return send(res, 400, { error: "Choose at least one service for the booking." });
        changes.purpose = "booking";
        changes.enquiry_status = "converted";
        changes.services = convertServices;
      }
      if (!Object.keys(changes).length) return send(res, 400, { error: "Nothing to update." });
      changes.updated_at = now;

      const { error } = await db.from("visits").update(changes).eq("id", visit.id);
      if (error) throw error;
      if (convertServices.length) await addServices(db, visit, convertServices);
      const fields = Object.keys(changes).filter((k) => k !== "updated_at");
      await audit(db, me.user.id, past ? "visit.corrected" : "visit.updated", "visit", visit.id, { fields, ...(past ? { reason } : {}) });
      send(res, 200, { ok: true });
    }
  },

  "GET services": {
    perm: "register",
    run: async ({ res }) => send(res, 200, {
      services: SERVICE_KEYS.map((key) => ({ key, ...SERVICES[key] }))
    })
  },

  "POST visit-services": {
    perm: "register",
    run: async ({ me, body, res, db }) => {
      const visit = await loadVisit(db, body.visit_id);
      if (!visit) return send(res, 404, { error: "Visit not found." });
      if (archivedVisit(visit)) return send(res, 403, { error: "This visit is closed." });
      if (visit.purpose === "inquiry") return send(res, 400, { error: "Convert the inquiry to a booking first." });
      const keys = parseServices(body.services);
      if (keys === null || !keys.length) return send(res, 400, { error: "Choose at least one service." });
      const { data: existing } = await db.from("visit_services").select("service_key").eq("visit_id", visit.id);
      const have = new Set((existing || []).map((r) => r.service_key));
      const added = keys.filter((k) => !have.has(k));
      await addServices(db, visit, added);
      await audit(db, me.user.id, "visit.services_added", "visit", visit.id, { count: added.length });
      send(res, 200, { added });
    }
  },

  "GET staff-list": {
    perm: "clinical",
    run: async ({ res, db }) => {
      const { data, error } = await db.from("staff_roles").select("user_id, full_name, role").eq("active", true).order("full_name");
      if (error) throw error;
      send(res, 200, { staff: data || [] });
    }
  },

  "POST visit-service-staff": {
    perm: "clinical",
    run: async ({ me, body, res, db }) => {
      const visit = await loadVisit(db, body.visit_id);
      if (!visit) return send(res, 404, { error: "Visit not found." });
      const closed = closedFor(me, visit);
      if (closed) return send(res, 403, { error: closed });
      const assignments = Array.isArray(body.assignments) ? body.assignments : [];
      if (!assignments.length) return send(res, 400, { error: "Choose staff for at least one service." });

      const { data: staffRows } = await db.from("staff_roles").select("user_id").eq("active", true);
      const activeStaff = new Set((staffRows || []).map((r) => r.user_id));
      const { data: services } = await db.from("visit_services").select("id, visit_id, service_key").eq("visit_id", visit.id);
      const ownServices = new Map((services || []).map((r) => [r.id, r]));

      const changes = [];
      for (const a of assignments) {
        const row = ownServices.get(a.visit_service_id);
        if (!row) return send(res, 400, { error: "One of the services is not on this visit." });
        if (!activeStaff.has(a.staff_user_id)) return send(res, 400, { error: "Choose an active staff member for each service." });
        changes.push({ row, staff: a.staff_user_id });
      }
      const now = new Date().toISOString();
      for (const c of changes) {
        const { error } = await db.from("visit_services").update({ staff_user_id: c.staff, updated_at: now }).eq("id", c.row.id);
        if (error) throw error;
      }
      await audit(db, me.user.id, "service.staff_assigned", "visit", visit.id, { services: changes.map((c) => c.row.service_key) });
      send(res, 200, { ok: true, saved: changes.length });
    }
  },

  "GET visit-services": {
    perm: "clinical",
    run: async ({ res, db, query }) => {
      const visit = await loadVisit(db, query.visit_id);
      if (!visit) return send(res, 404, { error: "Visit not found." });
      const { data: services, error } = await db.from("visit_services")
        .select("id, service_key, status, decision_note, decided_at, staff_user_id").eq("visit_id", visit.id);
      if (error) throw error;
      const ids = (services || []).map((s) => s.id);
      const staffIds = [...new Set((services || []).map((s) => s.staff_user_id).filter(Boolean))];
      const { data: names } = staffIds.length
        ? await db.from("staff_roles").select("user_id, full_name").in("user_id", staffIds)
        : { data: [] };
      const nameOf = new Map((names || []).map((n) => [n.user_id, n.full_name]));
      const { data: consents } = ids.length
        ? await db.from("consent_records").select("visit_service_id, form_version, status, signed_name, created_at").in("visit_service_id", ids)
        : { data: [] };
      send(res, 200, {
        visit: { id: visit.id, visit_date: visit.visit_date, purpose: visit.purpose },
        services: (services || []).map((s) => ({
          ...s, staff_name: nameOf.get(s.staff_user_id) || null,
          consents: (consents || []).filter((c) => c.visit_service_id === s.id)
        }))
      });
    }
  },

  "POST visit-service-decision": {
    perm: "clinical",
    run: async ({ me, body, res, db }) => {
      if (!UUID_RE.test(String(body.visit_service_id || ""))) return send(res, 400, { error: "Invalid service." });
      const allowed = Object.hasOwn(ALLOWED_FROM, body.decision) ? ALLOWED_FROM[body.decision] : null;
      if (!allowed) return send(res, 400, { error: "Unknown decision." });
      const { data: vs } = await db.from("visit_services").select("id, visit_id, service_key, status").eq("id", body.visit_service_id).maybeSingle();
      if (!vs) return send(res, 404, { error: "Service not found." });
      const visit = await loadVisit(db, vs.visit_id);
      if (!visit) return send(res, 404, { error: "Visit not found." });
      if (archivedVisit(visit)) return send(res, 403, { error: "This visit is closed. Decisions cannot be changed." });

      const note = clean(body.note, 500);
      if (["hold", "decline", "postpone"].includes(body.decision) && (!note || note.length < 3)) {
        return send(res, 400, { error: "Write a short reason for this decision." });
      }
      const verb = { approve: "approved", hold: "put on hold", release: "released", decline: "declined", postpone: "postponed", complete: "marked completed" }[body.decision];
      if (!allowed.includes(vs.status)) return send(res, 409, { error: `This service is ${vs.status}, so it cannot be ${verb}.` });

      let next;
      if (body.decision === "approve") {
        if (!(await hasConsent(db, vs.id))) return send(res, 409, { error: "The client must consent to this service before it can be approved." });
        next = "approved";
      } else if (body.decision === "release") {
        next = (await hasConsent(db, vs.id)) ? "consent_pending" : "requested";
      } else {
        next = { hold: "held", decline: "declined", postpone: "postponed", complete: "completed" }[body.decision];
      }
      const now = new Date().toISOString();
      const { error } = await db.from("visit_services").update({
        status: next, decision_note: note, decided_by: me.user.id, decided_at: now, updated_at: now
      }).eq("id", vs.id);
      if (error) throw error;
      await audit(db, me.user.id, `service.${body.decision}`, "visit_service", vs.id, { service_key: vs.service_key, from: vs.status, to: next });
      send(res, 200, { status: next });
    }
  },

  "POST consultation": {
    perm: "clinical",
    run: async ({ me, body, res, db }) => {
      if (!UUID_RE.test(String(body.client_id || ""))) return send(res, 400, { error: "Choose a client first." });
      const formKeys = Array.isArray(body.form_keys) ? [...new Set(body.form_keys)] : [];
      if (!formKeys.length || formKeys.some((k) => !FORM_KEYS.includes(k))) return send(res, 400, { error: "Choose at least one consultation form." });
      const overlap = duplicateConcepts(formKeys);
      if (overlap.length) return send(res, 400, { error: "Some questions would be asked twice. Please refresh and try again." });
      const consentName = clean(body.consent?.name, 120);
      if (body.consent?.confirmed !== true) return send(res, 400, { error: "The client must tick the consent box." });
      if (!consentName || consentName.length < 2) return send(res, 400, { error: "Enter the client's typed name as signature." });

      const { data: client } = await db.from("clients").select("id").eq("id", body.client_id).maybeSingle();
      if (!client) return send(res, 404, { error: "Client not found." });
      if (!UUID_RE.test(String(body.visit_id || ""))) return send(res, 400, { error: "Choose the visit first." });
      const visit = await loadVisit(db, body.visit_id);
      if (!visit || visit.client_id !== body.client_id) return send(res, 400, { error: "That visit does not belong to this client." });
      if (archivedVisit(visit)) return send(res, 403, { error: "This visit is closed. Consultations cannot be added to a past register." });

      const serviceKeys = formKeys.filter((k) => k !== SHARED_FORM);
      const { data: booked } = await db.from("visit_services").select("id, service_key, status").eq("visit_id", visit.id);
      for (const key of serviceKeys) {
        const row = (booked || []).find((b) => b.service_key === key);
        if (!row) return send(res, 400, { error: `${FORMS[key].title}: this service was not booked on this visit.` });
        if (!CONSENTABLE.includes(row.status)) return send(res, 409, { error: `${FORMS[key].title}: this service is ${row.status}, so consent cannot be taken now.` });
      }
      const { data: prior } = await db.from("consultations").select("services").eq("visit_id", visit.id);
      const screened = (prior || []).some((c) => (c.services || []).includes(SHARED_FORM));
      if (formKeys.includes(SHARED_FORM) && screened) return send(res, 409, { error: "The shared screening is already recorded for this visit." });
      if (serviceKeys.length && !screened && !formKeys.includes(SHARED_FORM)) {
        return send(res, 400, { error: "Complete the shared health screening first." });
      }

      const errors = [];
      const responses = [];
      const versions = {};
      for (const key of formKeys) {
        const { errors: e, rows } = checkAnswers(key, body.answers?.[key] || {});
        errors.push(...e);
        responses.push(...rows);
        versions[key] = FORMS[key].version;
      }
      if (errors.length) return send(res, 400, { error: errors[0], errors });
      for (const key of formKeys) {
        FORMS[key].consent.forEach((text, i) => responses.push({
          service: key, question_key: `consent_${i + 1}`, question_text: text, answer: "Agreed"
        }));
      }

      const { data: id, error } = await db.rpc("save_consultation", {
        p_client: body.client_id, p_visit: visit.id, p_therapist: me.user.id, p_created_by: me.user.id,
        p_services: formKeys, p_form_versions: versions, p_consent_name: consentName, p_responses: responses
      });
      if (error) throw error;

      // Consent is recorded per service, and each booked service moves on to approval.
      const now = new Date().toISOString();
      for (const key of serviceKeys) {
        const row = booked.find((b) => b.service_key === key);
        const { error: cErr } = await db.from("consent_records").insert({
          visit_service_id: row.id, client_id: body.client_id, service_key: key, form_version: FORMS[key].version,
          statements: FORMS[key].consent, status: "accepted", signed_name: consentName, created_by: me.user.id
        });
        if (cErr) throw cErr;
        const { error: sErr } = await db.from("visit_services").update({ status: "consent_pending", updated_at: now }).eq("id", row.id);
        if (sErr) throw sErr;
      }
      await audit(db, me.user.id, "consultation.created", "consultation", id, { forms: formKeys, answers: responses.length, visit: visit.id });
      send(res, 201, { id });
    }
  }
};

export default async function handler(req, res) {
  if (!methodGuard(req, res, ["GET", "POST"])) return;
  if (req.method === "GET" && keyOk(req.headers["x-staff-key"])) {
    try { return await legacyOverview(res); } catch (e) { console.error("staff legacy:", e); return send(res, 500, { error: "Could not load the staff view." }); }
  }

  const action = String(req.query?.action ?? "");
  const route = routes[`${req.method} ${action}`];
  if (!route) return send(res, 404, { error: "Unknown action." });

  try {
    const me = await requireStaff(req);
    if (!me) return send(res, 401, { error: "Please sign in with your staff account." });
    if (route.perm && !can(me.role, route.perm)) {
      return send(res, 403, { error: "Your role does not have access to this." });
    }
    const body = req.body && typeof req.body === "object" ? req.body : {};
    await route.run({ req, res, me, db: admin(), body, query: req.query || {} });
  } catch (e) {
    console.error("staff:", action, e);
    send(res, 500, { error: "Something went wrong. Please try again." });
  }
}
