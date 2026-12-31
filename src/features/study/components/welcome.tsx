"use client";
import { useState, type FormEvent } from "react";
import { Box } from "@/components/ui/box";
import { Text } from "@/components/ui/text";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { EmailField } from "@/components/ui/email-field";
import { Badge } from "@/components/ui/badge";
import { ActionLink } from "@/components/ui/action-link";
import { manualUrl } from "../data";
import { createClient } from "@/lib/supabase/client";
const styles = {
  root: "mx-auto flex min-h-dvh max-w-6xl flex-col justify-center gap-10 px-6 py-10 sm:px-10",
  logo: "text-brand",
  grid: "grid items-center gap-12 lg:grid-cols-[1.1fr_1fr] lg:gap-20",
  headline: "max-w-lg",
  description: "max-w-md",
  features: "gap-5 pt-3",
  feature: "flex items-center gap-3 text-sm text-muted",
  featureIcon:
    "flex size-8 items-center justify-center rounded-lg bg-brand-soft text-brand",
  form: "flex flex-col gap-5",
  formCard: "gap-6 p-7 sm:p-10",
  privacy: "border-t border-line pt-5",
  footer: "pt-4",
  code: "min-h-12 w-full rounded-xl border border-line bg-surface px-4 text-xl tracking-widest text-ink focus:outline-focus",
};
export function Welcome() {
  const [error, setError] = useState("");
  const [address, setAddress] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  async function send(email: string) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const { error } = await createClient().auth.signInWithOtp({
        email,
        options: { shouldCreateUser: false },
      });
      if (error?.status === 429) {
        setError("Please wait a minute before requesting another code.");
        return;
      }
      if (
        error &&
        error.status !== 400 &&
        error.status !== 422 &&
        error.code !== "otp_disabled"
      )
        throw error;
      setAddress(email);
      setNotice(
        "If this address is on the guest list, check your inbox for a six-digit code. Use the most recent code.",
      );
    } catch {
      setError(
        "Could not request a code. Check your connection and try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    if (!address) return send(String(form.get("email")).trim().toLowerCase());
    setBusy(true);
    setError("");
    try {
      const { error } = await createClient().auth.verifyOtp({
        email: address,
        token: String(form.get("code")).trim(),
        type: "email",
      });
      if (error) {
        setError(
          error.status === 429
            ? "Too many attempts. Wait a minute, then try again."
            : "That code is invalid or expired. Check the latest email or request a new code.",
        );
        setBusy(false);
      }
    } catch {
      setError("Could not verify your code. Please try again.");
      setBusy(false);
    }
  }
  return (
    <main id="main-content" className={styles.root}>
      <Box direction="row" align="center" gap="sm" className={styles.logo}>
        <Icon name="road" size="lg" />
        <Text variant="heading">SC Driver Prep</Text>
      </Box>
      <div className={styles.grid}>
        <Box gap="lg">
          <Badge tone="accent">South Carolina · Learner&apos;s permit</Badge>
          <Text
            as="h1"
            variant="display"
            className={styles.headline}
            data-page-heading
            tabIndex={-1}
          >
            A little practice.
            <br />A lot more confidence.
          </Text>
          <Text tone="muted" className={styles.description}>
            Learn the South Carolina driver&apos;s manual one section at a time.
            Understand the why behind each answer, then see what you know.
          </Text>
          <Box className={styles.features}>
            {[
              ["book", "Learn with short, friendly explanations."],
              ["flag", "Earn a section pass at 85% or higher."],
              ["spark", "See how far you’ve come with a pretest and reviews."],
            ].map(([icon, label]) => (
              <div key={label} className={styles.feature}>
                <span className={styles.featureIcon}>
                  <Icon name={icon as "book" | "flag" | "spark"} size="sm" />
                </span>
                <Text variant="small" tone="muted">
                  {label}
                </Text>
              </div>
            ))}
          </Box>
        </Box>
        <Card className={styles.formCard}>
          <Box gap="sm">
            <Text as="h2" variant="heading">
              {address ? "Check your email" : "Sign in to study"}
            </Text>
            <Text variant="small" tone="muted">
              {address
                ? address
                : "Enter your invited email address to receive a one-time code."}
            </Text>
          </Box>
          <form onSubmit={submit} className={styles.form}>
            {notice && (
              <Text role="status" variant="small">
                {notice}
              </Text>
            )}
            {address && (
              <Text variant="small" tone="muted">
                No email yet? Check your spam or junk folder.
              </Text>
            )}
            {address ? (
              <label className={styles.form}>
                Sign-in code
                <input
                  name="code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  required
                  autoFocus
                  className={styles.code}
                />
              </label>
            ) : (
              <EmailField />
            )}
            {error && (
              <Text variant="small" tone="danger" role="alert">
                {error}
              </Text>
            )}
            <Button type="submit" disabled={busy}>
              {busy ? "Please wait…" : address ? "Verify code" : "Send code"}
              <Icon name="arrow" size="sm" />
            </Button>
            {address && (
              <Box direction="row" wrap justify="between">
                <Button
                  variant="quiet"
                  disabled={busy}
                  onClick={() => send(address)}
                >
                  Resend code
                </Button>
                <Button
                  variant="quiet"
                  disabled={busy}
                  onClick={() => {
                    setAddress("");
                    setNotice("");
                    setError("");
                  }}
                >
                  Change email
                </Button>
              </Box>
            )}
          </form>
          <Box gap="sm" className={styles.privacy}>
            <Text variant="caption" tone="muted">
              Your study progress is saved to your account. Sign out when using
              a shared device.
            </Text>
          </Box>
        </Card>
      </div>
      <Box direction="row" wrap justify="between" className={styles.footer}>
        <Text variant="caption" tone="muted">
          An independent study companion. Not an official SCDMV test.
        </Text>
        <ActionLink href={manualUrl(1)} target="_blank" rel="noreferrer">
          Read the official manual
          <Icon name="external" size="sm" />
        </ActionLink>
      </Box>
    </main>
  );
}
