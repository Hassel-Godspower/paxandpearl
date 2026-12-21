// Consultation questions for the Pax & Pearl client consultation.
// Wording: the paper forms where they exist, the client demo wording otherwise. Changing wording means a new version.
// Rule: each question has a concept. A concept is asked once per visit, so general health sits in the shared section
// and service sections only ask what is specific to that service. duplicateConcepts() enforces this on save.
// Health items and consent wording must be checked by a qualified practitioner before real use.
// Client contact details are stored once on the client record, not per form.

const yesno = (key, label, extra = {}) => ({ key, label, type: "yesno", required: true, concept: key, ...extra });
const text = (key, label, extra = {}) => ({ key, label, type: "text", concept: key, ...extra });
const area = (key, label, extra = {}) => ({ key, label, type: "textarea", concept: key, ...extra });
const choice = (key, label, options, extra = {}) => ({ key, label, type: "choice", options, required: true, concept: key, ...extra });

const CONSENT_CONSOLIDATED = "I confirm that the information provided is accurate, I have had the opportunity to ask questions, and I consent to the selected treatment(s) and relevant aftercare guidance.";
const SHARED_FORM = "shared_screening";

const form = (title, sections, consent = [CONSENT_CONSOLIDATED], extra = {}) => ({ title, version: 1, sections, consent, ...extra });

/** Services a client can book, with the card wording from the demo. */
export const SERVICES = {
  massage: { label: "Massage", description: "Massage preferences, areas to focus on and areas to avoid." },
  facial: { label: "Facial", description: "Skin type, current routine and any active irritation." },
  chemical_peel: { label: "Chemical Peel", description: "Recent exfoliation/peels, retinoids and skin sensitivity." },
  microneedling: { label: "Microneedling", description: "Keloid history, active skin conditions and recent procedures." },
  skin_tag: { label: "Skin Tag Removal", description: "Location and duration of skin tags; pain, irritation or bleeding." },
  waxing: { label: "Waxing", description: "Treatment area and recent skin irritation or retinoid use." },
  body_scrub: { label: "Body Scrub", description: "Skin sensitivity, allergies and areas to avoid." },
  other: { label: "Other Treatment", description: "Tell us briefly what you are booking." }
};

export const FORMS = {
  // Asked once per visit, at the end of the consultation.
  [SHARED_FORM]: form("General Health & Safety", [
    {
      title: "General health & safety",
      fields: [
        yesno("allergy", "Any allergies or sensitivities we should know about?", { concept: "allergy" }),
        text("allergy_details", "Please specify", { required: true, when: { key: "allergy", equals: "Yes" }, concept: "allergy_details" }),
        yesno("medical", "Any relevant medical condition, medication, pregnancy or recent procedure?", { concept: "medical" }),
        text("medical_details", "Please specify", { required: true, when: { key: "medical", equals: "Yes" }, concept: "medical_details" }),
        yesno("active_skin", "Any current skin irritation, infection, herpes, eczema or open wounds?", { concept: "active_skin" }),
        text("active_skin_details", "Please specify", { required: true, when: { key: "active_skin", equals: "Yes" }, concept: "active_skin_details" }),
        area("therapist_note", "Anything else your therapist should know?", { concept: "therapist_note" })
      ]
    }
  ], [CONSENT_CONSOLIDATED], { proposal: true }),

  massage: form("Massage Consultation", [
    {
      title: "Massage",
      fields: [
        text("massage_type", "Preferred massage type", { concept: "massage_type" }),
        choice("pressure", "Massage pressure", ["Light", "Medium", "Firm"]),
        text("focus_areas", "Areas to focus on", { concept: "focus_areas" }),
        text("avoid_areas", "Areas to avoid", { concept: "avoid_areas" }),
        yesno("knee_pain", "Do you have knee pain?", { concept: "knee_pain" })
      ]
    }
  ], ["I confirm that the information provided is accurate and I consent to receiving massage therapy services."]),

  facial: form("Facial Consultation", [
    {
      title: "Facial",
      fields: [
        choice("skin_concern", "Main skin concern", ["Acne", "Pigmentation", "Dryness", "Sensitivity", "Other"]),
        text("skincare_products", "Current skincare products (optional)", { required: false, concept: "skincare_products" })
      ]
    }
  ]),

  chemical_peel: form("Chemical Peel Consultation", [], [CONSENT_CONSOLIDATED]),

  microneedling: form("Microneedling Consultation", [
    {
      title: "Microneedling",
      fields: [
        yesno("keloid", "History of keloid scarring?", { concept: "keloid" }),
        yesno("recent_procedure", "Recent peel, waxing or injectables?", { concept: "recent_procedure" }),
        text("recent_procedure_when", "When?", { required: true, when: { key: "recent_procedure", equals: "Yes" }, concept: "recent_procedure_when" })
      ]
    }
  ], [
    "I understand that microneedling is a cosmetic procedure and results may vary.",
    "I understand that redness, mild swelling, peeling, and sensitivity may occur after treatment.",
    "I confirm that I have disclosed all relevant medical information.",
    "I consent to receiving microneedling treatment from Pax and Pearl Body Works."
  ]),

  skin_tag: form("Skin Tag Removal Consultation", [
    {
      title: "Skin tag",
      fields: [
        text("tag_location", "Where are the skin tag(s)?", { concept: "tag_location" }),
        text("tag_duration", "How long have you had it?", { concept: "tag_duration" }),
        yesno("pain_irritation_bleeding", "Any pain, irritation or bleeding?", { concept: "pain_irritation_bleeding" }),
        yesno("previous_removal", "Have you had skin tag removal before?", { concept: "previous_removal" })
      ]
    }
  ], [
    "I confirm that the information provided above is accurate and complete.",
    "I understand that results may vary and multiple sessions may be required.",
    "I understand the possible side effects including redness, swelling, scabbing, or temporary skin discoloration.",
    "I consent to the skin tag removal procedure and agree to follow all aftercare instructions provided."
  ]),

  waxing: form("Waxing Consultation", [
    {
      title: "Waxing",
      fields: [
        text("treatment_area", "Treatment area", { concept: "treatment_area" }),
        yesno("retinoid_use", "Using retinoids or skin medication on the area?", { concept: "retinoid_use" })
      ]
    }
  ]),

  body_scrub: form("Body Scrub Consultation", [], [CONSENT_CONSOLIDATED]),

  other: form("Other Treatment Consultation", [
    {
      title: "Other treatment",
      fields: [
        area("other_description", "Tell us briefly what you are booking.", { concept: "other_description" })
      ]
    }
  ])
};

export const FORM_KEYS = Object.keys(FORMS);
export const SERVICE_KEYS = FORM_KEYS.filter((k) => k !== SHARED_FORM);
export const ENQUIRY_CATEGORIES = ["Massage", "Facial treatment", "Skin treatment", "Body treatment", "Pricing", "Packages", "Other"];
export const ENQUIRY_STATUSES = ["open", "pending", "resolved", "converted"];
export { SHARED_FORM };

/** Form definitions for the browser (no server-only data). */
export function formList() {
  return FORM_KEYS.map((key) => ({ key, ...FORMS[key] }));
}

/** Concepts asked more than once across the chosen forms. Empty when the no-repeat rule holds. */
export function duplicateConcepts(formKeys) {
  const seen = new Map();
  for (const key of formKeys) {
    for (const section of FORMS[key]?.sections || []) {
      for (const field of section.fields) {
        const c = field.concept || field.key;
        if (!seen.has(c)) seen.set(c, new Set());
        seen.get(c).add(key);
      }
    }
  }
  return [...seen].filter(([, forms]) => forms.size > 1).map(([c]) => c);
}

const isVisible = (field, answers) => {
  if (!field.when) return true;
  const got = answers[field.when.key];
  if (field.when.equals !== undefined) return got === field.when.equals;
  if (field.when.includes !== undefined) return Array.isArray(got) && got.includes(field.when.includes);
  return true;
};

/**
 * Checks one form's answers. Returns { errors, rows } where rows are the answers to store,
 * each with the question wording used at the time. Hidden (not-applicable) questions are not stored.
 */
export function checkAnswers(formKey, answers = {}) {
  const form = FORMS[formKey];
  const errors = [];
  const rows = [];
  if (!form) return { errors: [`Unknown form: ${formKey}`], rows };

  for (const section of form.sections) {
    for (const field of section.fields) {
      if (!isVisible(field, answers)) continue;
      const raw = answers[field.key];
      let value = null;
      if (field.type === "multi") {
        const list = Array.isArray(raw) ? raw.map(String) : [];
        const allowed = list.filter((v) => field.options.includes(v));
        if (list.length !== allowed.length) errors.push(`${field.label}: choose from the listed options.`);
        value = allowed.length ? allowed.join("; ") : null;
      } else if (field.type === "choice") {
        if (raw !== undefined && raw !== null && raw !== "" && !field.options.includes(String(raw))) {
          errors.push(`${field.label}: choose from the listed options.`);
        }
        value = raw ? String(raw) : null;
      } else if (field.type === "yesno") {
        if (raw !== "Yes" && raw !== "No" && raw !== undefined && raw !== null && raw !== "") {
          errors.push(`${field.label}: answer Yes or No.`);
        }
        value = raw === "Yes" || raw === "No" ? raw : null;
      } else {
        const s = raw === undefined || raw === null ? "" : String(raw).trim();
        if (s.length > 2000) errors.push(`${field.label}: keep it under 2000 characters.`);
        value = s || null;
      }
      if (field.required && !value) errors.push(`${field.label} is required.`);
      rows.push({ service: formKey, question_key: field.key, question_text: field.label, answer: value });
    }
  }
  return { errors, rows };
}
