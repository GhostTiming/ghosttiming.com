/** The forms the "are you human" page script watches. Keep in step with the routes that call allowSubmission(). */
export const PROTECTED_FORMS = [
  { path: "/api/updates/runner", method: "POST" },
  { path: "/api/updates/runner/fallback", method: "POST" },
];
