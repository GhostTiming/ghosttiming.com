/**
 * Shared rules for the contact form: what each need asks for, and how an
 * inquiry is routed. Used by the form (client) and /api/contact (server).
 */

export const NEEDS = [
  {
    value: "race_timing",
    label: "Timing for my race",
    hint: "Chip timing, results and awards",
  },
  {
    value: "timing_support",
    label: "Support for my timing company",
    hint: "Overflow, backup or remote scoring",
  },
  {
    value: "consulting",
    label: "Operations consulting",
    hint: "Workflows, equipment and software",
  },
  {
    value: "race_study",
    label: "A race or market study",
    hint: "Registrations, runners and competition",
  },
  {
    value: "other",
    label: "Something else",
    hint: "Questions, partnerships, anything",
  },
] as const;

export type Need = (typeof NEEDS)[number]["value"];
export const NEED_VALUES = NEEDS.map((n) => n.value) as readonly Need[];

/** Old ?need= links used hyphens; keep them working. */
export function parseNeed(value: string | undefined | null): Need {
  const normalized = (value ?? "").replace(/-/g, "_");
  return (NEED_VALUES as readonly string[]).includes(normalized) ? (normalized as Need) : "race_timing";
}

export function needLabel(need: Need) {
  return NEEDS.find((n) => n.value === need)?.label ?? need;
}

export const DISTANCES = ["5K", "10K", "Half marathon", "Marathon", "Triathlon or multisport", "Other"] as const;
export const REGISTRATION = ["RunSignup", "Race Roster", "Other", "Not set up yet"] as const;
export const OWN_EQUIPMENT = ["No", "Yes", "Not sure"] as const;
export const TIMING_MODE = ["On-site", "Remote", "Either"] as const;
export const SYSTEMS = ["ChronoTrack", "MYLAPS", "Other"] as const;

/** Which needs ask about a specific race. */
export const ASKS_ABOUT_RACE: readonly Need[] = ["race_timing", "timing_support", "race_study"];
/** Which needs must include a written message. */
export const MESSAGE_REQUIRED: readonly Need[] = ["consulting", "race_study", "other"];

export type Routing = "run_4_a_cause" | "ghost_timing" | "review";

/**
 * Michelle's rule: timing for a client without its own equipment goes to the
 * Run 4 a Cause partnership. Work that needs no equipment is Ghost Timing's.
 */
export function routeInquiry(need: Need, ownEquipment?: string): Routing {
  if (need === "race_timing") return ownEquipment === "Yes" ? "ghost_timing" : "run_4_a_cause";
  if (need === "other") return "review";
  return "ghost_timing";
}

export const ROUTING_LABEL: Record<Routing, string> = {
  run_4_a_cause: "Run 4 a Cause",
  ghost_timing: "Ghost Timing",
  review: "Needs a look",
};
