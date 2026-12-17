export const enquiryTypes = {
  general: "General enquiries",
  registrations: "Registrations",
  volunteering: "Coaching and volunteering",
  sponsorship: "Sponsorship",
  events: "Club events",
  other: "Other"
};

export function enquirySubject(type: keyof typeof enquiryTypes) {
  return "Greenacre Eagles FC – " + enquiryTypes[type];
}

export const sendError = "We couldn’t send your message. Please try again or contact us directly by email.";

export const contactRequired = "Please enter an email address or phone number.";
export const invalidPhone = "Please enter a valid phone number.";

export function validPhone(value: string) {
  return /^\+?[0-9() .-]+$/.test(value) && /^\d{8,15}$/.test(value.replace(/\D/g, ""));
}
