// Consultation forms, transcribed from the Pax & Pearl paper forms (the source of truth).
// Each form has a version. Changing wording means a new version, so old records keep the wording they were signed with.
// Health items and the consent wording must be checked by a qualified practitioner before real use.
// Client contact details (name, phone, email, date of birth, address, emergency contact) are stored once on the client record, not per form.

const yesno = (key, label, extra = {}) => ({ key, label, type: "yesno", required: true, ...extra });
const text = (key, label, extra = {}) => ({ key, label, type: "text", ...extra });
const area = (key, label, extra = {}) => ({ key, label, type: "textarea", ...extra });

export const FORMS = {
  massage: {
    title: "Massage Consultation Form",
    version: 1,
    sections: [
      {
        title: "Health history",
        fields: [
          text("medical_conditions", "Medical conditions"),
          text("medications", "Current medications"),
          text("allergies", "Allergies"),
          text("surgeries_injuries", "Recent surgeries / injuries"),
          yesno("pregnancy", "Pregnancy status"),
          yesno("knee_pain", "Do you have knee pain?")
        ]
      },
      {
        title: "Massage preferences",
        fields: [
          text("massage_type", "Preferred massage type"),
          { key: "pressure", label: "Pressure preference", type: "choice", options: ["Light", "Medium", "Firm"], required: true },
          text("focus_areas", "Areas to focus on"),
          text("avoid_areas", "Areas to avoid")
        ]
      }
    ],
    consent: ["I confirm that the information provided is accurate and I consent to receiving massage therapy services."]
  },

  skin_tag: {
    title: "Skin Tag Removal Consultation Form",
    version: 1,
    sections: [
      {
        title: "Medical history",
        fields: [
          yesno("allergies", "Do you have any allergies?"),
          text("allergy_details", "If yes, please specify", { when: { key: "allergies", equals: "Yes" }, required: true }),
          yesno("pregnant_breastfeeding", "Are you pregnant or breastfeeding?"),
          yesno("diabetes", "Do you have diabetes?"),
          yesno("keloid_history", "Do you have a history of keloid scarring?"),
          yesno("skin_conditions", "Do you have any skin conditions or infections?"),
          yesno("medications", "Are you currently taking any medications?"),
          text("medication_list", "If yes, please list", { when: { key: "medications", equals: "Yes" }, required: true }),
          yesno("previous_removal", "Have you had skin tag removal before?")
        ]
      },
      {
        title: "Skin tag details",
        fields: [
          text("tag_location", "Location(s) of skin tag(s)"),
          text("tag_duration", "How long have you had the skin tag(s)?"),
          yesno("pain_irritation_bleeding", "Any pain, irritation, or bleeding?"),
          area("additional_notes", "Additional notes")
        ]
      }
    ],
    consent: [
      "I confirm that the information provided above is accurate and complete.",
      "I understand that results may vary and multiple sessions may be required.",
      "I understand the possible side effects including redness, swelling, scabbing, or temporary skin discoloration.",
      "I consent to the skin tag removal procedure and agree to follow all aftercare instructions provided."
    ]
  },

  microneedling: {
    title: "Microneedling Consultation Form",
    version: 1,
    sections: [
      {
        title: "Medical history",
        fields: [
          yesno("pregnant_breastfeeding", "Are you pregnant or breastfeeding?"),
          yesno("allergies", "Do you have any allergies?"),
          yesno("vitamin_c_allergy", "Are you allergic to Vitamin C?"),
          yesno("retin_a_medications", "Are you currently using Retin-A, Accutane, or other skin medications?"),
          yesno("keloid_history", "Do you have a history of keloid scarring?"),
          yesno("active_skin_conditions", "Do you have active acne, eczema, psoriasis, herpes, warts or active skin infections?"),
          yesno("active_sore", "Do you have any active sore today?"),
          text("active_sore_details", "If yes, please specify", { when: { key: "active_sore", equals: "Yes" }, required: true }),
          yesno("diabetes", "Do you have diabetes?"),
          yesno("recent_treatments", "Have you had waxing, Botox, fillers, or chemical peels in the past 2 weeks?"),
          text("recent_treatments_when", "If yes, specify when", { when: { key: "recent_treatments", equals: "Yes" }, required: true }),
          yesno("doctor_care", "Are you currently under a doctor's care for any skin condition?"),
          text("last_facial", "When was your last facial treatment?"),
          yesno("exfoliating_products", "Are you currently using Retin-A, Accutane, or exfoliating products?")
        ]
      },
      {
        title: "Skin concerns",
        fields: [
          {
            key: "skin_concerns", label: "Skin concerns (tick all that apply)", type: "multi",
            options: ["Acne Scars", "Fine Lines & Wrinkles", "Hyperpigmentation", "Uneven Skin Texture", "Enlarged Pores", "Stretch Marks", "Hair Loss/Scalp Treatment", "Other"]
          },
          text("other_concern", "Other concern", { when: { key: "skin_concerns", includes: "Other" }, required: true })
        ]
      }
    ],
    consent: [
      "I understand that microneedling is a cosmetic procedure and results may vary.",
      "I understand that redness, mild swelling, peeling, and sensitivity may occur after treatment.",
      "I confirm that I have disclosed all relevant medical information.",
      "I consent to receiving microneedling treatment from Pax and Pearl Body Works."
    ]
  },

  spa: {
    title: "Spa Consultation Form",
    version: 1,
    // NOTE: the consent wording on the original Spa form was not legible in the photo.
    // Replace this statement with the exact wording from the paper form before go-live.
    consent: ["I confirm that the information provided is accurate."],
    sections: [
      {
        title: "Treatment information",
        fields: [
          text("service_requested", "Service(s) requested", { required: true }),
          yesno("had_treatment_before", "Have you had this treatment before?"),
          area("skincare_body_concerns", "What are your skincare / body care concerns?")
        ]
      },
      {
        title: "Medical history",
        fields: [
          { key: "conditions", label: "Please tick any condition that applies to you", type: "multi",
            options: ["Pregnancy", "High Blood Pressure", "Heart Condition", "Diabetes", "Skin Allergies"] }
        ]
      }
    ]
  },

  // Shared screening, asked once per visit before any service form. Taken from the spec's shared questionnaire,
  // not from the paper forms, so it is marked as a proposal until a practitioner approves the wording.
  shared_screening: {
    title: "Shared Health Screening",
    version: 1,
    proposal: true,
    sections: [
      {
        title: "General health",
        fields: [
          yesno("medical_conditions", "Do you have any medical conditions we should know about?"),
          text("medical_conditions_details", "Please describe the medical condition(s)", { required: true, when: { key: "medical_conditions", equals: "Yes" } }),
          yesno("medications", "Are you currently taking any medications?"),
          text("medications_details", "Please list the medication(s)", { required: true, when: { key: "medications", equals: "Yes" } }),
          yesno("allergies", "Do you have any allergies or sensitivities?"),
          text("allergies_details", "What do you react to, and what is the reaction?", { required: true, when: { key: "allergies", equals: "Yes" } }),
          { key: "pregnancy", label: "Are you pregnant or breastfeeding?", type: "choice", options: ["Yes", "No", "Not applicable", "Prefer not to say"], required: true },
          yesno("recent_surgery", "Have you had any recent surgery, medical procedure or injury?"),
          text("recent_surgery_details", "Affected area and date", { required: true, when: { key: "recent_surgery", equals: "Yes" } }),
          yesno("skin_irritation", "Do you have any current skin irritation, infection or open wounds?"),
          text("skin_irritation_details", "Affected area", { required: true, when: { key: "skin_irritation", equals: "Yes" } }),
          area("therapist_note", "Is there anything else your therapist should know? (optional)")
        ]
      }
    ],
    consent: [
      "I confirm that these answers are accurate. I understand they are screening information, not medical clearance, and that a qualified practitioner decides whether treatment is appropriate."
    ]
  }
};

export const SHARED_FORM = "shared_screening";
// Service keys a client can book. Each one maps to its paper form (same key).
export const SERVICE_KEYS = Object.keys(FORMS).filter((k) => k !== SHARED_FORM);
export const ENQUIRY_CATEGORIES = ["Massage", "Facial treatment", "Skin treatment", "Body treatment", "Pricing", "Packages", "Other"];
export const ENQUIRY_STATUSES = ["open", "pending", "resolved", "converted"];
export const FORM_KEYS = Object.keys(FORMS);

/** Form definitions for the browser (no server-only data). */
export function formList() {
  return FORM_KEYS.map((key) => ({ key, ...FORMS[key] }));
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
