import React, { useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { api } from "./api";
import { useStore } from "./store";
import { Brand, Button, C, Field, S } from "./theme";

export function ChangePassword({ required = false }: { required?: boolean }) {
  const { refresh } = useStore();
  const [opened, setOpened] = useState(required);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  async function save() {
    setError("");
    setSuccess("");
    if (next.length < 12) {
      setError("Use at least 12 characters for your new password.");
      return;
    }
    if (next !== confirm) {
      setError("The new passwords do not match.");
      return;
    }
    if (next === current) {
      setError("Choose a different new password.");
      return;
    }
    setBusy(true);
    let changed = false;
    try {
      await api("/api/auth/change-password", "POST", {
        currentPassword: current,
        newPassword: next,
        confirmPassword: confirm,
      });
      changed = true;
      setCurrent("");
      setNext("");
      setConfirm("");
      setSuccess("Password updated. Your other sessions have been signed out.");
      await refresh();
      if (!required) setOpened(false);
    } catch (e) {
      setError(
        changed
          ? "Your password was saved. Refresh the page to continue."
          : (e as Error).message,
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <View style={[S.card, { gap: 16, backgroundColor: C.cream }]}>
      <Text style={required ? S.h2 : S.h3}>
        {required ? "Set your own password" : "Password and security"}
      </Text>
      <Text style={S.text}>
        {required
          ? "Replace the initial password provided by Admin before opening your certifying body workspace."
          : "Use your current password to choose a new one. Other signed-in sessions will be revoked."}
      </Text>
      {opened ? (
        <>
          <Field
            label={required ? "Initial password" : "Current password"}
            secureTextEntry
            autoComplete="current-password"
            value={current}
            onChangeText={setCurrent}
            editable={!busy}
          />
          <Field
            label="New password"
            secureTextEntry
            autoComplete="new-password"
            value={next}
            onChangeText={setNext}
            editable={!busy}
          />
          <Text style={S.small}>
            At least 12 characters. Choose a password different from your
            current one.
          </Text>
          <Field
            label="Confirm new password"
            secureTextEntry
            autoComplete="new-password"
            value={confirm}
            onChangeText={setConfirm}
            editable={!busy}
          />
          <Button
            title={required ? "Save password & continue" : "Update password"}
            busy={busy}
            disabled={!current || !next || !confirm}
            onPress={save}
          />
          {!required && (
            <Button
              secondary
              title="Cancel"
              disabled={busy}
              onPress={() => {
                setOpened(false);
                setCurrent("");
                setNext("");
                setConfirm("");
                setError("");
              }}
            />
          )}
        </>
      ) : (
        <Button
          secondary
          title="Change password"
          onPress={() => {
            setOpened(true);
            setError("");
            setSuccess("");
          }}
        />
      )}
      {!!error && (
        <Text accessibilityRole="alert" style={[S.text, { color: C.red }]}>
          {error}
        </Text>
      )}
      {!!success && (
        <Text accessibilityRole="alert" style={[S.text, { color: C.green }]}>
          {success}
        </Text>
      )}
    </View>
  );
}
export function PasswordSetup() {
  const { logout } = useStore();
  const [error, setError] = useState("");
  return (
    <ScrollView
      style={{ backgroundColor: C.cream }}
      contentContainerStyle={{
        flexGrow: 1,
        justifyContent: "center",
        padding: 24,
      }}
      keyboardShouldPersistTaps="handled"
    >
      <View
        style={{ width: "100%", maxWidth: 540, alignSelf: "center", gap: 24 }}
      >
        <Brand />
        <ChangePassword required />
        <Button
          secondary
          title="Sign out"
          onPress={async () => {
            try {
              await logout();
            } catch (e) {
              setError((e as Error).message);
            }
          }}
        />
        {!!error && (
          <Text accessibilityRole="alert" style={[S.text, { color: C.red }]}>
            {error}
          </Text>
        )}
      </View>
    </ScrollView>
  );
}
