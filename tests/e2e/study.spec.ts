import { test, expect, type Page } from "@playwright/test";
import postgres from "postgres";
import { execFileSync } from "node:child_process";
import { createClient } from "@supabase/supabase-js";
import type { Profile } from "../../src/features/study/types";
const KEY = "sc-driver-prep:v1";
let databaseURL: string;
let email: string;
let admin: ReturnType<typeof createClient>["auth"]["admin"];
let created: string[] = [];
test.beforeAll(() => {
  const { API_URL, SECRET_KEY, DB_URL } = JSON.parse(
    execFileSync("supabase", ["status", "-o", "json"], { encoding: "utf8" }),
  );
  if (API_URL !== "http://127.0.0.1:54321") throw Error("Local tests only");
  if (new URL(DB_URL).host !== "127.0.0.1:54322")
    throw Error("Expected the local test database");
  databaseURL = DB_URL;
  admin = createClient(API_URL, SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  }).auth.admin;
});
async function account() {
  const address = "test-" + crypto.randomUUID() + "@example.com";
  const { data, error } = await admin.createUser({
    email: address,
    email_confirm: true,
  });
  if (error) throw error;
  created.push(data.user.id);
  return address;
}
test.beforeEach(async () => {
  email = await account();
});
test.afterEach(async () => {
  for (const id of created) {
    const { error } = await admin.deleteUser(id);
    if (error) throw error;
  }
  created = [];
});
async function saved(page: Page) {
  await expect(page.getByText(/Saved to your account/)).toBeAttached();
  const response = await page.request.get("/api/study");
  expect(response.ok()).toBe(true);
  return (await response.json()).profile as Profile;
}

const inbox = "http://127.0.0.1:54324/api/v1";
async function getMail(page: Page, email: string) {
  const response = await page.request.get(inbox + "/messages");
  const { messages } = await response.json();
  return messages.find(
    (m: { To: { Address: string }[] }) =>
      m.To[0].Address === email.trim().toLowerCase(),
  )?.ID;
}
async function enterCode(page: Page, email: string, invalid = false) {
  const previous = await getMail(page, email);
  await page.getByLabel("Email address").fill(email);
  await page.getByRole("button", { name: "Send code" }).click();
  const field = page.getByLabel("Sign-in code");
  await expect(field).toBeVisible();
  const reminder = page.getByText(/check your spam or junk folder/i);
  await expect(reminder).toBeInViewport();
  await expect(field).toBeInViewport();
  await expect(
    page.getByRole("button", { name: "Verify code" }),
  ).toBeInViewport();
  await expect(page.locator("html")).toHaveJSProperty(
    "scrollWidth",
    page.viewportSize()!.width,
  );
  await expect.poll(() => getMail(page, email)).not.toBe(previous);
  const id = await getMail(page, email);
  const message = await (
    await page.request.get(inbox + "/message/" + id)
  ).json();
  const code = message.Text.match(/\b[0-9]{6}\b/)?.[0];
  if (!code) throw Error("Missing local sign-in code");
  if (invalid) {
    await field.fill(code === "000000" ? "111111" : "000000");
    await page.getByRole("button", { name: "Verify code" }).click();
    await expect(
      page.getByRole("alert").filter({ hasText: "invalid or expired" }),
    ).toBeVisible();
  }
  await field.fill(code);
  await page.getByRole("button", { name: "Verify code" }).click();
}
async function signIn(page: Page) {
  await page.goto("/");
  await enterCode(page, email);
  await expect(
    page.getByRole("heading", { name: "Your road ahead." }),
  ).toBeVisible();
}
async function openSection(page: Page, number: string) {
  await page
    .getByRole("navigation", { name: "Study sections" })
    .getByRole("button", { name: new RegExp(`^${number} `) })
    .click();
}
async function confirmComprehensive(page: Page) {
  const dialog = page.getByRole("dialog", {
    name: "Start a new comprehensive review?",
  });
  await expect(dialog).toBeVisible();
  await dialog
    .getByRole("button", { name: "Start comprehensive review", exact: true })
    .click();
}
async function currentQuestion(page: Page) {
  const profile = await saved(page);
  const view = profile.view;
  if (view.screen !== "attempt") throw Error("No active attempt");
  const attempt = profile.attempts.find((a) => a.id === view.attemptId)!;
  return attempt.questions[attempt.cursor];
}
async function selectAnswer(page: Page, correct: boolean) {
  const q = await currentQuestion(page);
  const choice = q.choices.find((c) =>
    correct ? c.id === q.correctChoiceId : c.id !== q.correctChoiceId,
  )!;
  await page.getByRole("radio", { name: choice.text, exact: true }).click();
  await expect(
    page.getByRole("radio", { name: choice.text, exact: true }),
  ).toBeChecked();
  return q;
}

test("guided feedback, locked first answers, refresh/resume, and profile isolation", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await signIn(page);
  await openSection(page, "05");
  await page.getByRole("button", { name: "Start guided practice" }).click();
  const q = await selectAnswer(page, false);
  await expect(page.getByText(q.explanation, { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Check answer" }).click();
  await expect(page.getByText("Not quite. Let’s make it stick.")).toBeVisible();
  await expect(page.getByText(q.explanation, { exact: true })).toBeVisible();
  await expect(page.getByRole("radio").first()).toBeDisabled();
  await page.reload();
  await expect(page.getByText(q.explanation, { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Next question" }).click();
  const next = await currentQuestion(page);
  await page.reload();
  await expect(page.getByRole("heading", { name: next.prompt })).toBeVisible();
  await page.getByRole("button", { name: "Save & leave" }).click();
  await expect(
    page.getByRole("heading", { name: "Your road ahead." }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Sign out", exact: true })
    .last()
    .click();
  await enterCode(page, await account());
  await expect(
    page.getByRole("button", { name: "Resume session" }),
  ).toHaveCount(0);
  await page
    .getByRole("button", { name: "Sign out", exact: true })
    .last()
    .click();
  await enterCode(page, " " + email.toUpperCase() + " ");
  await page.getByRole("button", { name: "Resume session" }).click();
  await expect(page.getByRole("heading", { name: next.prompt })).toBeVisible();
  expect(errors).toEqual([]);
});

test("a section review passes at 17/20 and a failed retake never removes the pass", async ({
  page,
}) => {
  await signIn(page);
  await openSection(page, "05");
  await page.getByRole("button", { name: "Start section review" }).click();
  for (let i = 0; i < 20; i++) {
    const q = await selectAnswer(page, i < 17);
    await expect(page.getByText(q.explanation, { exact: true })).toHaveCount(0);
    await page
      .getByRole("button", {
        name: i < 19 ? "Next question" : "Submit review",
        exact: true,
      })
      .click();
  }
  await expect(page.getByText("Review passed", { exact: true })).toBeVisible();
  await expect(page.getByText("17 / 20", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Try a fresh review" }).click();
  await page
    .getByRole("button", { name: "Finish review", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("button", { name: "Submit anyway" }).click();
  await expect(
    page.getByText("Not yet passed", { exact: true }).last(),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "My learning", exact: true })
    .last()
    .click();
  await openSection(page, "05");
  await expect(
    page.getByText("Your section pass is earned and stays earned.", {
      exact: false,
    }),
  ).toBeVisible();
});

test("mobile flyout traps focus, closes with Escape, and navigates to reference material", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const menu = page.getByRole("button", { name: "Open navigation" });
  await menu.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  for (let i = 0; i < 20; i++) {
    await page.keyboard.press("Tab");
    expect(
      await page.evaluate(
        () => !!document.activeElement?.closest('[role="dialog"]'),
      ),
    ).toBe(true);
  }
  await page.keyboard.press("Escape");
  await expect(dialog).not.toBeVisible();
  await expect(menu).toBeFocused();
  await menu.click();
  await dialog.getByRole("button", { name: /Test Your Knowledge/ }).click();
  await expect(dialog).not.toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Test your knowledge." }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Read the official samples" }),
  ).toHaveAttribute("href", /#page=140$/);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});

test("comprehensive baseline is retained across retakes and reset affects only the active profile", async ({
  page,
}) => {
  await signIn(page);
  await page
    .getByRole("button", { name: "Take comprehensive review", exact: true })
    .click();
  await confirmComprehensive(page);
  await page
    .getByRole("button", { name: "Finish review", exact: true })
    .click();
  await page.getByRole("button", { name: "Submit anyway" }).click();
  await expect(
    page.getByText("This is your starting point.", { exact: false }),
  ).toBeVisible();
  const baseline = (await saved(page)).attempts[0].id;
  await page.getByRole("button", { name: "Try a fresh review" }).click();
  await confirmComprehensive(page);
  await selectAnswer(page, true);
  await page
    .getByRole("button", { name: "Finish review", exact: true })
    .click();
  await page.getByRole("button", { name: "Submit anyway" }).click();
  await expect(
    page.getByText("A change of +2.5 percentage points", { exact: false }),
  ).toBeVisible();
  expect((await saved(page)).attempts[0].id).toBe(baseline);
  await page
    .getByRole("button", { name: "Clear progress", exact: true })
    .click();
  await page.getByRole("button", { name: "Keep my progress" }).click();
  await expect(page.getByText("Your progress, in perspective")).toBeVisible();
  await page
    .getByRole("button", { name: "Clear progress", exact: true })
    .click();
  await page.getByRole("button", { name: "Clear saved data" }).click();
  await expect(
    page.getByRole("heading", { name: "Your road ahead." }),
  ).toBeVisible();
});

test("legacy progress remains untouched and a failed save can retry", async ({
  page,
}) => {
  await signIn(page);
  await page.evaluate(
    (key) => localStorage.setItem(key, "unreadable-original-data"),
    KEY,
  );
  await page.route("**/api/study", (route) => route.abort(), { times: 1 });
  await openSection(page, "05");
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(
    page.getByRole("button", { name: "Start guided practice" }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Start guided practice" }),
  ).toBeVisible();
  expect(await page.evaluate((key) => localStorage.getItem(key), KEY)).toBe(
    "unreadable-original-data",
  );
});
test("progress works when local study storage is unavailable", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === "sc-driver-prep:v1")
        throw new DOMException("Storage full", "QuotaExceededError");
      return original.call(this, key, value);
    };
  });
  await signIn(page);
  await openSection(page, "05");
  await page.getByRole("button", { name: "Start guided practice" }).click();
  await page.getByRole("radio").first().focus();
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("radio").nth(1)).toBeChecked();
  await page.getByRole("button", { name: "Check answer" }).click();
  await expect(page.getByRole("status")).toBeVisible();
  await page.getByRole("button", { name: "Next question" }).click();
  await expect(
    page.getByText("Question 2 / 40", { exact: true }),
  ).toBeVisible();
});

async function events(page: Page) {
  await saved(page);
  return page.evaluate(
    () =>
      JSON.parse(
        localStorage.getItem("sc-driver-prep:events:v1") ?? '{"events":[]}',
      ).events,
  ) as Promise<import("../../src/features/study/analytics/types").StudyEvent[]>;
}

test("dashboard confirms new reviews, resumes without creating another, and confirms cancellation", async ({
  page,
}) => {
  await signIn(page);
  await expect(page.getByText("A little progress, every time.")).toHaveCount(0);
  await expect(page.getByText("Your pace. Your path.")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Open section/ })).toHaveCount(
    0,
  );
  await expect(
    page.getByRole("heading", { name: "How road-ready are you?" }),
  ).toBeVisible();
  await expect(page.getByText("A good place to continue")).toHaveCount(0);
  await page.getByRole("button", { name: "Take pretest", exact: true }).click();
  await page.getByRole("button", { name: "Not now", exact: true }).click();
  expect((await saved(page)).attempts.length).toBe(0);
  await page.getByRole("button", { name: "Take pretest", exact: true }).click();
  await confirmComprehensive(page);
  await selectAnswer(page, true);
  await page.getByRole("button", { name: "Save & leave" }).click();
  await expect(
    page.getByRole("button", { name: "Resume session" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Take comprehensive review", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect((await saved(page)).attempts.length).toBe(1);
  await page.getByRole("button", { name: "Save & leave" }).click();
  await page
    .getByRole("main")
    .getByRole("button", { name: "Cancel review", exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Keep review" })
    .click();
  await expect(
    page.getByRole("button", { name: "Resume session" }),
  ).toBeVisible();
  await page
    .getByRole("main")
    .getByRole("button", { name: "Cancel review", exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Cancel review", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Resume session" }),
  ).toHaveCount(0);
  const cancelled = (await saved(page)).attempts[0];
  expect(cancelled.status).toBe("cancelled");
  expect(cancelled.cancelledAt).toBeTruthy();
  expect(
    (await events(page)).filter((e) => e.name === "review_cancelled"),
  ).toHaveLength(1);
  expect(
    (await events(page)).filter((e) => e.name === "review_completed"),
  ).toHaveLength(0);
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "How road-ready are you?" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Take pretest", exact: true }).click();
  await confirmComprehensive(page);
  await page
    .getByRole("button", { name: "Finish review", exact: true })
    .click();
  await page.getByRole("button", { name: "Submit anyway" }).click();
  await page
    .getByRole("button", { name: "My learning", exact: true })
    .last()
    .click();
  await expect(
    page.getByRole("heading", { name: "How road-ready are you?" }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: "The Driver’s License", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Explore section", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { level: 1, name: "The Driver’s License" }),
  ).toBeVisible();
  await openSection(page, "04");
  await page.getByRole("button", { name: "Start guided practice" }).click();
  await page.getByRole("button", { name: "Save & leave" }).click();
  await expect(
    page.getByRole("heading", { name: "Before You Drive", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Continue section", exact: true }),
  ).toBeVisible();
});

test("question instrumentation records visits, answer timing, completions and pause/resume without email", async ({
  page,
}) => {
  await signIn(page);
  await openSection(page, "05");
  await page.getByRole("button", { name: "Start guided practice" }).click();
  const q = await selectAnswer(page, false);
  await page.getByRole("button", { name: "Check answer", exact: true }).click();
  await page
    .getByRole("button", { name: "Next question", exact: true })
    .click();
  const log = await events(page);
  const relevant = log.filter((e) => e.questionId === q.id);
  expect(relevant.map((e) => e.name)).toEqual([
    "question_viewed",
    "answer_selected",
    "answer_checked",
    "question_completed",
    "question_continued",
  ]);
  expect(
    relevant.every(
      (e) =>
        Number.isFinite(Date.parse(e.occurredAt)) &&
        e.profileId &&
        e.attemptId &&
        e.bankVersion &&
        e.questionRevision,
    ),
  ).toBe(true);
  expect(
    relevant.filter((e) => e.name === "question_completed")[0].data,
  ).toMatchObject({ correct: false, completion: "practice-check" });
  expect(JSON.stringify(log)).not.toContain(email);
  expect(log.filter((e) => e.name === "section_first_accessed")).toHaveLength(
    1,
  );
  await page.getByRole("button", { name: "Save & leave" }).click();
  await page.getByRole("button", { name: "Resume session" }).click();
  const resumed = await events(page);
  expect(resumed.filter((e) => e.name === "session_paused")).toHaveLength(1);
  expect(resumed.filter((e) => e.name === "session_resumed")).toHaveLength(1);
  const timing = (await saved(page)).attempts[0].timing!;
  expect(timing.questions[q.id].firstViewedAt).toBeTruthy();
  expect(timing.questions[q.id].checkedAt).toBeTruthy();
  expect(timing.questions[q.id].lastContinuedAt).toBeTruthy();
});

test("first section milestones survive retakes and question completion is recorded only once", async ({
  page,
}) => {
  test.setTimeout(60_000);
  await signIn(page);
  await openSection(page, "05");
  await page.getByRole("button", { name: "Start guided practice" }).click();
  for (let i = 0; i < 40; i++) {
    await selectAnswer(page, true);
    await page
      .getByRole("button", { name: "Check answer", exact: true })
      .click();
    await page
      .getByRole("button", {
        name: i < 39 ? "Next question" : "Complete practice",
        exact: true,
      })
      .click();
  }
  const before = (await saved(page)).sectionMilestones!.S05;
  expect(before.practiceCompletedAt).toBeTruthy();
  await page
    .getByRole("button", { name: "Take section review", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Finish review", exact: true })
    .click();
  await page.getByRole("button", { name: "Submit anyway" }).click();
  const completed = (await saved(page)).sectionMilestones!.S05;
  expect(completed.firstAccessedAt).toBe(before.firstAccessedAt);
  expect(completed.practiceCompletedAt).toBe(before.practiceCompletedAt);
  expect(completed.reviewStartedAt).toBeTruthy();
  expect(completed.reviewCompletedAt).toBeTruthy();
  await page
    .getByRole("button", { name: "Try a fresh review", exact: true })
    .click();
  const after = (await saved(page)).sectionMilestones!.S05;
  for (const key of [
    "firstAccessedAt",
    "practiceCompletedAt",
    "reviewStartedAt",
    "reviewCompletedAt",
  ] as const)
    expect(after[key]).toBe(completed[key]);
  const log = await events(page);
  expect(
    log.filter((e) => e.name === "section_practice_completed"),
  ).toHaveLength(1);
  expect(
    log.filter((e) => e.name === "section_review_first_started"),
  ).toHaveLength(1);
  expect(
    log.filter((e) => e.name === "section_review_first_completed"),
  ).toHaveLength(1);
  expect(
    log.filter(
      (e) =>
        e.name === "question_completed" &&
        e.data.completion === "practice-check",
    ),
  ).toHaveLength(40);
});

test("teach me reveals neutral feedback, persists, and is absent in reviews", async ({
  page,
}) => {
  await signIn(page);
  await openSection(page, "05");
  await page.getByRole("button", { name: "Start guided practice" }).click();
  const q = await selectAnswer(page, false);
  await page.getByRole("button", { name: "Not sure; teach me!" }).click();
  await expect(page.getByText("Let’s learn this together.")).toBeVisible();
  await expect(page.getByText(q.explanation, { exact: true })).toBeVisible();
  await expect(page.getByRole("status")).toHaveClass(/bg-info-soft/);
  await expect(page.getByRole("radio").first()).toBeDisabled();
  await page.reload();
  await expect(page.getByText("Let’s learn this together.")).toBeVisible();
  const a = (await saved(page)).attempts[0];
  const completed = (await events(page)).filter(
    (e) => e.name === "question_completed",
  );
  expect(a.taught).toContain(q.id);
  expect(a.answers[q.id]).toBeUndefined();
  expect(completed).toHaveLength(1);
  expect(completed[0].data).toEqual({
    answerId: null,
    correct: null,
    completion: "practice-teach",
  });
  await page.getByRole("button", { name: "Next question" }).click();
  await expect(
    page.getByRole("button", { name: "Not sure; teach me!" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Save & leave" }).click();
  await openSection(page, "05");
  await page.getByRole("button", { name: "Start section review" }).click();
  await expect(
    page.getByRole("button", { name: "Not sure; teach me!" }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Save & leave" }).click();
  await page.getByRole("button", { name: "Take pretest", exact: true }).click();
  await confirmComprehensive(page);
  await expect(
    page.getByRole("button", { name: "Not sure; teach me!" }),
  ).toHaveCount(0);
});

test("invitation only, incorrect code, session recovery and sign-out", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByLabel("Email address").fill("uninvited@example.com");
  await page.getByRole("button", { name: "Send code" }).click();
  await page.getByRole("button", { name: "Change email" }).click();
  expect(await getMail(page, "uninvited@example.com")).toBeUndefined();
  await enterCode(page, email, true);
  await expect(
    page.getByRole("heading", { name: "Your road ahead." }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Your road ahead." }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Sign out", exact: true })
    .last()
    .click();
  await expect(page.getByLabel("Email address")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Email address")).toBeVisible();
});

test("a fresh browser restores progress and stale changes cannot overwrite it", async ({
  page,
  browser,
}) => {
  await signIn(page);
  await openSection(page, "05");
  await page.getByRole("button", { name: "Start guided practice" }).click();
  const q = await selectAnswer(page, true);
  await page.getByRole("button", { name: "Check answer" }).click();
  await expect(page.getByText(q.explanation, { exact: true })).toBeVisible();
  await saved(page);
  const other = await browser.newContext({
    baseURL: new URL(page.url()).origin,
  });
  try {
    const second = await other.newPage();
    await second.goto("/");
    expect(
      await second.evaluate((key) => localStorage.getItem(key), KEY),
    ).toBeNull();
    await enterCode(second, email);
    await expect(
      second.getByText(q.explanation, { exact: true }),
    ).toBeVisible();
    await second.getByRole("button", { name: "Next question" }).click();
    await expect(
      second.getByText("Question 2 / 40", { exact: true }),
    ).toBeVisible();
    await saved(second);
    await page.getByRole("button", { name: "Save & leave" }).click();
    await expect(
      page.getByText(/Progress changed in another session/),
    ).toBeVisible();
    await page.getByRole("button", { name: "Reload", exact: true }).click();
    await expect(
      page.getByText("Question 2 / 40", { exact: true }),
    ).toBeVisible();
  } finally {
    await other.close();
  }
});

test("progress API rejects unsigned, cross-account and forged operations and retries only once", async ({
  page,
}) => {
  const api = page.request;
  expect((await api.get("/api/study")).status()).toBe(401);
  await signIn(page);
  const { profile, revision } = await (await api.get("/api/study")).json();
  const payload = {
    owner: profile.id,
    revision,
    requestId: crypto.randomUUID(),
    sessionId: crypto.randomUUID(),
    action: { kind: "start", mode: "review", sectionId: "S05" },
  };
  const send = (data: unknown) =>
    api.post("/api/study", { headers: { "X-Study-Request": "1" }, data });
  expect(
    (await send({ ...payload, owner: crypto.randomUUID() })).status(),
  ).toBe(409);
  expect((await send({ ...payload, correct_count: 20 })).status()).toBe(400);
  expect((await api.post("/api/study", { data: payload })).status()).toBe(403);
  expect((await send({ ...payload, extra: "a".repeat(5000) })).status()).toBe(
    413,
  );
  const [one, two] = await Promise.all([send(payload), send(payload)]);
  const first = await one.json();
  const second = await two.json();
  expect(first.revision).toBe(revision + 1);
  expect(second.revision).toBe(first.revision);
  expect(second.profile.attempts).toHaveLength(1);
  expect(second.profile.attempts[0].id).toBe(first.profile.attempts[0].id);
  expect(
    (await send({ ...payload, requestId: crypto.randomUUID() })).status(),
  ).toBe(409);
});

test("an expired browser session hides the previous learner and requires sign-in", async ({
  page,
}) => {
  await signIn(page);
  await page.context().clearCookies();
  await openSection(page, "05");
  await expect(page.getByText(/Your session ended/)).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Your road ahead." }),
  ).toHaveCount(0);
  await expect(page.getByText(email)).toHaveCount(0);
  await page.getByRole("button", { name: "Reload", exact: true }).click();
  await expect(page.getByLabel("Email address")).toBeVisible();
});

test("lost response after a committed save can be retried without an extra attempt", async ({
  page,
}) => {
  await signIn(page);
  await openSection(page, "05");
  await saved(page);
  await page.route(
    "**/api/study",
    async (route) => {
      const committed = await route.fetch();
      expect(committed.ok()).toBe(true);
      await route.abort();
    },
    { times: 1 },
  );
  await page.getByRole("button", { name: "Start guided practice" }).click();
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(
    page.getByText("Question 1 / 40", { exact: true }),
  ).toBeVisible();
  expect((await saved(page)).attempts).toHaveLength(1);
});

test("protected responses are private and pages reject framing", async ({
  page,
}) => {
  const home = await page.request.get("/");
  expect(home.headers()["content-security-policy"]).toContain(
    "frame-ancestors 'none'",
  );
  expect(home.headers()["x-content-type-options"]).toBe("nosniff");
  expect(home.headers()["x-powered-by"]).toBeUndefined();
  const denied = await page.request.get("/api/study");
  expect(denied.status()).toBe(401);
  expect(denied.headers()["cache-control"]).toContain("no-store");
  await signIn(page);
  const response = await page.request.get("/api/study");
  expect(response.status()).toBe(200);
  expect(response.headers()["cache-control"]).toContain("no-store");
});

test("database contention times out and retry preserves the learner's action", async ({
  page,
}) => {
  await signIn(page);
  const profile = await saved(page);
  expect(created).toContain(profile.id);
  const sql = postgres(databaseURL, { max: 1, prepare: false });
  try {
    await sql.begin(async (tx) => {
      // Only lock this test's disposable learner. Never interrupt the shared server.
      await tx`select user_id from public.profiles where user_id=${profile.id} for update`;
      const response = page.waitForResponse(
        (r) =>
          r.url().endsWith("/api/study") && r.request().method() === "POST",
      );
      await openSection(page, "05");
      expect((await response).status()).toBe(503);
      await expect(page.getByRole("button", { name: "Retry" })).toBeVisible();
    });
    await page.getByRole("button", { name: "Retry" }).click();
    await expect(
      page.getByRole("button", { name: "Start guided practice" }),
    ).toBeVisible();
    expect((await saved(page)).view).toEqual({
      screen: "section",
      sectionId: "S05",
    });
  } finally {
    await sql.end();
  }
});

test("two tabs can read the same attempt and sign-out closes both", async ({
  page,
}) => {
  await signIn(page);
  await openSection(page, "05");
  await page.getByRole("button", { name: "Start guided practice" }).click();
  await expect(
    page.getByText("Question 1 / 40", { exact: true }),
  ).toBeVisible();
  await saved(page);
  const second = await page.context().newPage();
  await second.goto("/");
  await expect(
    second.getByText("Question 1 / 40", { exact: true }),
  ).toBeVisible();
  await saved(second);
  await page.bringToFront();
  await page.getByRole("button", { name: "Not sure; teach me!" }).click();
  await page.getByRole("button", { name: "Next question" }).click();
  await expect(
    page.getByText("Question 2 / 40", { exact: true }),
  ).toBeVisible();
  await saved(page);
  await page
    .getByRole("button", { name: "Sign out", exact: true })
    .last()
    .click();
  await expect(page.getByLabel("Email address")).toBeVisible();
  await second.bringToFront();
  await expect(second.getByLabel("Email address")).toBeVisible();
});

test.describe("phone study flow", () => {
  test.use({ isMobile: true, hasTouch: true });
  for (const [width, height] of [
    [320, 568],
    [390, 844],
    [430, 932],
  ]) {
    test(`practice and resume at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      const fits = async () =>
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth),
        ).toBeLessThanOrEqual(width);
      const tap = (name: string | RegExp) =>
        page.getByRole("button", { name }).tap();
      await page.goto("/");
      await expect(page.getByLabel("Email address")).toBeVisible();
      await fits();
      await enterCode(page, email);
      await expect(page.getByText("Your road ahead.")).toBeVisible();
      await fits();
      await tap("Open navigation");
      await page
        .getByRole("dialog")
        .getByRole("button", { name: /^01 / })
        .tap();
      await tap("Start guided practice");
      await expect(page.getByText(/Question 1 \/ /)).toBeVisible();
      await fits();
      await tap("Not sure; teach me!");
      await tap("Next question");
      await expect(page.getByText(/Question 2 \/ /)).toBeVisible();
      await tap("Save & leave");
      await expect(
        page.getByRole("button", { name: "Resume session" }),
      ).toBeVisible();
      await page.reload();
      await tap("Resume session");
      await expect(page.getByText(/Question 2 \/ /)).toBeVisible();
      await fits();
      await tap("Save & leave");
      await tap("Open navigation");
      await tap("Sign out");
      await expect(page.getByLabel("Email address")).toBeVisible();
    });
  }
});
