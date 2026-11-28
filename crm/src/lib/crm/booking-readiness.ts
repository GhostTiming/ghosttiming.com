export type ReadinessItem = {
  key: string;
  label: string;
  done: boolean;
  /** Anchor of the setup step that fixes it. */
  href: string;
  /** Short reason shown when not done. */
  hint?: string;
};

export type ReadinessInput = {
  raceDateLocal: string | null;
  location: string | null;
  timerLocation: string | null;
  races: { startTime: string | null; scoringSummary: string }[];
  crewCount: number;
  /** Booking marked as needing no crew. */
  crewSkipped?: boolean;
  hardwareEventName: string | null;
  coursePointCount: number;
  prepItems: { key: string; label: string; status: string }[];
  calendarStatus: string | null;
};

const PREP_ORDER = ["crew_email_sent", "race_built"];

/**
 * What still needs doing before race day, in the order the booking page asks for it.
 */
export function bookingReadiness(input: ReadinessInput): ReadinessItem[] {
  const hasClock = Boolean(input.raceDateLocal && !input.raceDateLocal.endsWith("T00:00"));
  const remote = input.timerLocation === "remote";
  const racesWithoutStart = input.races.filter((race) => !race.startTime).length;
  const racesWithoutAwards = input.races.filter((race) => !race.scoringSummary).length;

  const items: ReadinessItem[] = [
    {
      key: "event",
      label: "Date, start time and address",
      done: hasClock && (remote || Boolean(input.location?.trim())),
      href: "#event",
      hint: !hasClock ? "No start time" : "No address",
    },
    {
      key: "races",
      label: "Races with start times",
      done: input.races.length > 0 && racesWithoutStart === 0,
      href: "#races",
      hint: input.races.length === 0
        ? "No races yet"
        : `${racesWithoutStart} missing a start time`,
    },
    {
      key: "awards",
      label: "Awards and age groups",
      done: input.races.length > 0 && racesWithoutAwards === 0,
      href: "#races",
      hint: input.races.length === 0
        ? "Add races first"
        : `${racesWithoutAwards} ${racesWithoutAwards === 1 ? "race" : "races"} without awards`,
    },
    {
      key: "timer_location",
      label: "On-site or remote",
      done: Boolean(input.timerLocation),
      href: "#schedule",
      hint: "Not set",
    },
    {
      key: "crew",
      label: input.crewCount === 0 && input.crewSkipped ? "Crew not needed" : "Crew assigned",
      done: input.crewCount > 0 || Boolean(input.crewSkipped),
      href: "#crew",
      hint: "Nobody yet, or skip it",
    },
    {
      key: "hardware",
      label: "Hardware event name",
      done: Boolean(input.hardwareEventName?.trim()),
      href: "#timing",
      hint: "Not set",
    },
    {
      key: "course_points",
      label: "Course points",
      done: input.coursePointCount > 0,
      href: "#timing",
      hint: "None added",
    },
  ];

  const prep = [...input.prepItems].sort(
    (a, b) => rank(a.key) - rank(b.key),
  );
  for (const item of prep) {
    items.push({
      key: `prep:${item.key}`,
      label: item.label,
      done: item.status === "complete" || item.status === "not_applicable",
      href: "#stage",
      hint: "Log it under pre-event prep",
    });
  }

  items.push({
    key: "calendar",
    label: "Calendar invite",
    done: input.calendarStatus === "synced",
    href: "#calendar",
    hint: input.calendarStatus ? "Needs sync" : "Not created",
  });

  return items;
}

function rank(key: string) {
  const index = PREP_ORDER.indexOf(key);
  return index === -1 ? PREP_ORDER.length : index;
}
