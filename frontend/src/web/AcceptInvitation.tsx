import React, { useEffect, useRef, useState } from "react";
import { api } from "../api";
import { Brand, Icon } from "../theme";
import { Notice } from "./AdminUI";
import { adminStyles } from "./AdminStyles";
type Details = {
  name: string;
  email: string;
  role: string;
  organization?: string;
  expiresAt: string;
  invitedBy: string;
};
export function AcceptInvitation() {
  const [token] = useState(
    () => new URLSearchParams(window.location.hash.slice(1)).get("token") || "",
  );
  const [details, setDetails] = useState<Details>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [visible, setVisible] = useState(false);
  const [done, setDone] = useState<string>();
  const [form, setForm] = useState({
    phone: "",
    address: "",
    password: "",
    confirmPassword: "",
  });
  const submitting = useRef(false);
  useEffect(() => {
    let active = true;
    if (!token) {
      setError("Open the complete invitation link from your email.");
      setLoading(false);
      return;
    }
    api<Details>("/api/auth/invitations/inspect", "POST", { token })
      .then((data) => {
        if (active) setDetails(data);
      })
      .catch((e: Error) => {
        if (active) setError(e.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token]);
  return (
    <div
      className="ad-site"
      style={{ display: "block", overflow: "auto", minHeight: "100dvh" }}
    >
      <style>{adminStyles}</style>
      <main style={{ maxWidth: 570, margin: "0 auto", padding: "44px 20px" }}>
        <Brand />
        <section className="ad-panel ad-padded" style={{ marginTop: 28 }}>
          <span className="ad-eyebrow">WELCOME TO YOUR WORKSPACE</span>
          <h1 style={{ margin: "14px 0" }}>
            {done ? "Your account is ready." : "Make it yours."}
          </h1>
          <Notice error={error} />
          {loading && <p>Checking your invitation…</p>}
          {done ? (
            <>
              <p className="ad-muted">
                Your invitation has been accepted. Sign in with your email and
                the password you just created.
              </p>
              <button
                className="ad-button ad-primary"
                style={{ marginTop: 22 }}
                onClick={() => window.location.assign(done)}
              >
                Continue to sign in →
              </button>
            </>
          ) : (
            details && (
              <>
                <p className="ad-muted">
                  {details.invitedBy} invited you as{" "}
                  {details.role === "admin"
                    ? "an Administrator"
                    : `a ${details.organization} officer`}
                  . Your invitation expires{" "}
                  {new Date(details.expiresAt).toLocaleString()}.
                </p>
                <form
                  className="ad-form"
                  style={{ marginTop: 24 }}
                  onSubmit={async (event) => {
                    event.preventDefault();
                    if (submitting.current) return;
                    if (form.password !== form.confirmPassword) {
                      setError("Your passwords do not match.");
                      return;
                    }
                    submitting.current = true;
                    setBusy(true);
                    setError("");
                    try {
                      const result = await api<{ loginPath: string }>(
                        "/api/auth/invitations/accept",
                        "POST",
                        { token, ...form },
                      );
                      setForm({
                        phone: "",
                        address: "",
                        password: "",
                        confirmPassword: "",
                      });
                      window.history.replaceState(null, "", "/accept-invite");
                      setDone(result.loginPath);
                    } catch (e) {
                      setError((e as Error).message);
                    } finally {
                      submitting.current = false;
                      setBusy(false);
                    }
                  }}
                >
                  <label>
                    Full name
                    <input value={details.name} readOnly />
                  </label>
                  <label>
                    Email address
                    <input type="email" value={details.email} readOnly />
                  </label>
                  <label>
                    Phone number
                    <input
                      type="tel"
                      required
                      minLength={10}
                      maxLength={15}
                      value={form.phone}
                      disabled={busy}
                      onChange={(event) =>
                        setForm({ ...form, phone: event.target.value })
                      }
                    />
                  </label>
                  <label>
                    Office address
                    <textarea
                      required
                      minLength={2}
                      maxLength={500}
                      value={form.address}
                      disabled={busy}
                      onChange={(event) =>
                        setForm({ ...form, address: event.target.value })
                      }
                    />
                  </label>
                  <label>
                    Create a password
                    <div className="ad-password">
                      <input
                        type={visible ? "text" : "password"}
                        autoComplete="new-password"
                        minLength={12}
                        maxLength={128}
                        required
                        value={form.password}
                        disabled={busy}
                        onChange={(event) =>
                          setForm({ ...form, password: event.target.value })
                        }
                      />
                      <button
                        className="ad-text-button"
                        type="button"
                        aria-label={visible ? "Hide password" : "Show password"}
                        onClick={() => setVisible(!visible)}
                      >
                        <Icon
                          name={visible ? "eye-off-outline" : "eye-outline"}
                        />
                      </button>
                    </div>
                    <small>
                      At least 12 characters. Your password is never shared with
                      the person who invited you.
                    </small>
                  </label>
                  <label>
                    Confirm password
                    <input
                      type={visible ? "text" : "password"}
                      autoComplete="new-password"
                      minLength={12}
                      maxLength={128}
                      required
                      value={form.confirmPassword}
                      disabled={busy}
                      onChange={(event) =>
                        setForm({
                          ...form,
                          confirmPassword: event.target.value,
                        })
                      }
                    />
                  </label>
                  <button className="ad-button ad-primary" disabled={busy}>
                    {busy
                      ? "Creating your account…"
                      : "Accept invitation & create account"}
                  </button>
                </form>
              </>
            )
          )}
          {!loading && !details && !done && (
            <p className="ad-muted">
              Ask the administrator who invited you to resend a fresh
              invitation.
            </p>
          )}
        </section>
      </main>
    </div>
  );
}
