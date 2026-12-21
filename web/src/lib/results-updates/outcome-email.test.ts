import { describe, expect, it } from "vitest";
import { readAttachment } from "./attachments";
import { sanitizeChanges } from "./engine";
import { renderRunnerEmail } from "./notify";
import { appliedEmail, confirmedRows, declinedEmail, moreInfoEmail, runnerContact } from "./outcome-email";

const row = {
  id: "00000000-0000-0000-0000-000000000001",
  source: "runner",
  raceName: "Mount Dora Half",
  providerRaceId: "6301",
  lookupKey: { first_name: "Pat", last_name: "Lee", contact_email: "pat@example.com" },
  // What the registration held before. None of this may reach the runner.
  before: { first_name: "Secret", last_name: "Oldname", age: 61, gender: "M", bib: "4417", event_name: "Fun Run 5K", to_event_name: "Half Marathon" },
};

describe("emails to the runner", () => {
  it("confirms only the new details, never what was on file before", () => {
    const email = appliedEmail(row, { first_name: "Pat", last_name: "Lee", bib: "9999", event_id: "77" }, "Fixed, thanks!");
    const { html, text } = renderRunnerEmail(email);
    for (const out of [html, text]) {
      expect(out).toContain("Pat Lee");
      expect(out).toContain("9999");
      expect(out).toContain("Half Marathon");
      expect(out).toContain("Fixed, thanks!");
      for (const leak of ["Secret", "Oldname", "4417", ">61<", "Fun Run 5K"]) expect(out).not.toContain(leak);
    }
  });

  it("lists exactly the fields that were asked for", () => {
    expect(confirmedRows({ age: 38, gender: "F", finish_time: "28:45" })).toEqual([
      ["Age", "38"],
      ["Gender", "Female"],
      ["Finish time", "28:45"],
    ]);
  });

  it("escapes anything typed, so a name can't inject HTML", () => {
    const { html } = renderRunnerEmail(appliedEmail(row, { first_name: `<img src=x>`, last_name: `"O'Neil"` }));
    expect(html).not.toContain("<img src=x>");
    expect(html).toContain("&lt;img src=x&gt;");
  });

  it("asks for more information with the ticked items and her note", () => {
    const { text } = renderRunnerEmail(moreInfoEmail(row, ["A screenshot of your time from your watch or running app"], "Which wave did you start in?"));
    expect(text).toContain("- A screenshot of your time");
    expect(text).toContain("You don't need all of them");
    expect(text).toContain("- Or just tell us in your own words");
    expect(text).toContain("Which wave did you start in?");
    expect(text).toContain("Nothing has been changed yet");
  });

  it("a declined email carries the reason and no registration details", () => {
    const { text } = renderRunnerEmail(declinedEmail(row, "That bib belongs to another runner."));
    expect(text).toContain("That bib belongs to another runner.");
    expect(text).not.toContain("Oldname");
  });

  it("only runners who typed an email are written to", () => {
    expect(runnerContact(row)).toBe("pat@example.com");
    expect(runnerContact({ ...row, source: "crew" })).toBeNull();
    expect(runnerContact({ source: "runner", lookupKey: { bib: "5" } })).toBeNull();
  });
});

describe("finish time and proof", () => {
  it("keeps a typed finish time as a change", () => {
    expect(sanitizeChanges({ finish_time: " 1:45:10 " })).toEqual({ finish_time: "1:45:10" });
  });

  it("accepts a real JPEG or PNG and nothing else", () => {
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]).toString("base64");
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1]).toString("base64");
    expect(readAttachment({ data: jpeg })).toMatchObject({ contentType: "image/jpeg", bytes: 7 });
    expect(readAttachment({ data: `data:image/png;base64,${png}` })).toMatchObject({ contentType: "image/png" });
    expect(readAttachment({ type: "image/jpeg", data: Buffer.from("<script>alert(1)</script>").toString("base64") })).toBe("invalid");
    expect(readAttachment({ data: "not base64!!" })).toBe("invalid");
    expect(readAttachment(undefined)).toBeNull();
  });
});

describe("the confirmation link email and the timer's emails", () => {
  it("the confirmation email is branded, has the button, and shows exactly what was asked for", async () => {
    const { confirmationEmail } = await import("./notify");
    const { confirmedRows } = await import("./outcome-email");
    const asked = confirmedRows({ first_name: "Jon", last_name: "Smyth", age: 41 });
    const { html, text } = renderRunnerEmail(confirmationEmail("Mount Dora Half", "https://ghosttiming.com/results/update/confirm?token=abc", asked));
    expect(html).toContain("Review and confirm");
    expect(html).toContain("confirm?token=abc");
    expect(html).toContain("Mount Dora Half");
    // The person sees what they are agreeing to, in the words that were typed.
    expect(html).toContain("Jon Smyth");
    expect(text).toContain("Name: Jon Smyth");
    expect(text).toContain("Age: 41");
    expect(text).toContain("Review and confirm: https://ghosttiming.com/results/update/confirm?token=abc");
    // It went to the registration's address, so it must not claim they typed this address.
    expect(html).not.toContain("was sent with this email address");
    expect(html).toContain("your bib number or name was entered");
  });

  it("a confirmation email with nothing to list still reads properly", async () => {
    const { confirmationEmail } = await import("./notify");
    const { html } = renderRunnerEmail(confirmationEmail("Race", "https://x/confirm?token=t"));
    expect(html).toContain("Someone asked to update your race details.");
    expect(html).not.toContain("What was asked");
  });

  it("the timer's email leads with the status and lists the change as label and value", async () => {
    const { renderReviewerEmail } = await import("./notify");
    const { changeRows } = await import("./engine");
    const { html, text } = renderReviewerEmail({
      subject: "s",
      tone: "action",
      status: "Needs your approval",
      title: "Verified update",
      race: "Mount Dora Half",
      asked: changeRows({ first_name: "Pat", last_name: "<b>Lee</b>", finish_time: "28:45" }),
      details: [["From", "The runner"], ["Their email", ""]],
      next: "Approve it under Needs you.",
    });
    expect(text.split("\n")[1]).toBe("NEEDS YOUR APPROVAL");
    expect(text).toContain("  Change name to: Pat <b>Lee</b>");
    expect(text).toContain("  Finish time they believe they ran: 28:45");
    expect(text).not.toContain("Their email");
    expect(html).toContain("&lt;b&gt;Lee&lt;/b&gt;");
    expect(html).toContain("Open the review page");
  });
});

describe("who the emails come from", () => {
  it("uses the timer's name, and her own address once it is set", async () => {
    const { fromHeader } = await import("./notify");
    expect(fromHeader("Ghost Timing <hello@ghosttiming.com>")).toEqual({ name: "Michelle at Run 4 a Cause", address: "hello@ghosttiming.com" });
    process.env.RESULTS_UPDATES_FROM_EMAIL = "timer@example.org";
    expect(fromHeader("hello@ghosttiming.com").address).toBe("timer@example.org");
    delete process.env.RESULTS_UPDATES_FROM_EMAIL;
  });
});
