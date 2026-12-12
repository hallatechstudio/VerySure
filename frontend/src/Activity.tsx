import React, { useRef, useState } from "react";
import {
  View,
  Text,
  Pressable,
  Image,
  Switch,
  Alert,
  Platform,
  Keyboard,
} from "react-native";
import * as ImagePicker from "expo-image-picker";
import * as Location from "expo-location";
import { useStore } from "./store";
import { uploadPhoto } from "./api";
import {
  Verification,
  type Report,
  type Message,
  type Notification,
  uid,
  money,
} from "./domain";
import { useMobileList } from "./mobileData";
import { MobileListFooter } from "./MobileListFooter";
import { ReportHistory } from "./ReportHistory";
import { ChangePassword } from "./ChangePassword";
import { bestEffortLocation } from "./device";
import { Badge, Button, C, Empty, Field, Icon, S } from "./theme";
import { ReportPhoto } from "./ReportPhoto";
export function History({ onOpen }: { onOpen: (v: Verification) => void }) {
  const { user } = useStore();
  const isRetailer = ["retailer", "wholesaler"].includes(user!.role);
  const [filter, setFilter] = useState("ALL");
  const [query, setQuery] = useState("");
  const records = useMobileList<Verification>("/api/history", {
    search: query,
    verdict: filter === "ALL" ? "" : filter,
  });
  const list = records.items;
  return (
    <View style={{ gap: 20 }}>
      <Text style={S.h1}>
        {isRetailer
          ? "Your stock\nverification record."
          : "Your checks,\nall in one place."}
      </Text>
      {isRetailer && (
        <Text style={S.text}>
          Review the product codes checked for your business before accepting or
          selling stock.
        </Text>
      )}
      <Field
        label={isRetailer ? "Search stock checks" : "Search verifications"}
        placeholder="Product name or code"
        maxLength={100}
        value={query}
        onChangeText={setQuery}
      />
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {["ALL", "GENUINE", "FAKE", "UNKNOWN"].map((f) => (
          <Pressable
            key={f}
            onPress={() => setFilter(f)}
            style={[S.pill, { backgroundColor: filter === f ? C.ink : C.sand }]}
          >
            <Text
              style={[S.small, { color: filter === f ? "white" : C.muted }]}
            >
              {f}
            </Text>
          </Pressable>
        ))}
      </View>
      {!list.length ? (
        <Empty
          icon="time-outline"
          title={isRetailer ? "No stock checks here yet" : "No checks here yet"}
          body={
            isRetailer
              ? "Verify a product from your stock, or change your search."
              : "Try verifying your first product, or change your search."
          }
        />
      ) : (
        list.map((v) => (
          <Pressable key={v.id} onPress={() => onOpen(v)} style={S.card}>
            <View style={S.between}>
              <Badge text={v.verdict} />
              <Icon name="chevron-forward" size={16} />
            </View>
            <Text style={S.h3}>{v.details?.product.name || v.code}</Text>
            <Text style={S.small}>{v.code}</Text>
            <View style={S.between}>
              <Text style={S.small}>
                {new Date(v.date).toLocaleDateString()}
              </Text>
              <Text style={S.small}>
                {v.chargedKobo ? money(v.chargedKobo) : "Free scan"}
              </Text>
            </View>
          </Pressable>
        ))
      )}
      <MobileListFooter
        list={records}
        label={
          isRetailer ? "Load older stock checks" : "Load older verifications"
        }
      />
    </View>
  );
}
export function Reports({ prefill }: { prefill?: Verification }) {
  const { state, user, request } = useStore();
  const isRetailer = ["retailer", "wholesaler"].includes(user!.role);
  const [product, setProduct] = useState(
    prefill?.details?.product.name ||
      state.products.find((p) => p.id === prefill?.productId)?.name ||
      "",
  );
  const [code, setCode] = useState(prefill?.code || "");
  const [description, setDescription] = useState("");
  const [photo, setPhoto] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [submitError, setSubmitError] = useState("");
  const [validationAttempted, setValidationAttempted] = useState(false);
  const submitting = useRef(false);
  const records = useMobileList<Report>("/api/mobile/reports");
  const attempt = useRef<
    { signature: string; key: string; photoId?: string } | undefined
  >(undefined);
  async function attach(camera: boolean) {
    try {
      const permission = camera
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted)
        return setFeedback(
          "Photo permission was not granted. You can submit without a photo.",
        );
      const result = camera
        ? await ImagePicker.launchCameraAsync({ quality: 0.5 })
        : await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ["images"],
            quality: 0.5,
          });
      if (!result.canceled) setPhoto(result.assets[0].uri);
    } catch {
      setFeedback(
        "Photo capture is unavailable. Choose a photo or submit without one.",
      );
    }
  }
  async function submit() {
    if (submitting.current) return;
    Keyboard.dismiss();
    setValidationAttempted(true);
    setFeedback("");
    setSubmitError("");
    if (!product.trim() || description.trim().length < 10) {
      const message = !product.trim()
        ? "Enter the product name."
        : "Describe what happened using at least 10 characters.";
      setSubmitError(message);
      if (Platform.OS !== "web")
        Alert.alert("Report details required", message);
      return;
    }
    submitting.current = true;
    setBusy(true);
    try {
      const signature = JSON.stringify([
        product.trim(),
        code.trim(),
        description.trim(),
        photo,
      ]);
      if (attempt.current?.signature !== signature)
        attempt.current = { signature, key: uid() };
      const submission = attempt.current!;
      const location = user!.locationEnabled
        ? await bestEffortLocation()
        : undefined;
      if (photo && !submission.photoId)
        submission.photoId = (await uploadPhoto(photo)).photoId;
      const photoId = submission.photoId;
      const report = await request<{ id: string }>("/api/reports", "POST", {
        product: product.trim(),
        code: code.trim(),
        description: description.trim(),
        photoId,
        location,
        idempotencyKey: submission.key,
      });
      setProduct("");
      setCode("");
      setDescription("");
      setPhoto(undefined);
      setValidationAttempted(false);
      attempt.current = undefined;
      const confirmation = `Report submitted for regulator review. Reference: ${report.id.slice(0, 8)}. You can follow its status below.`;
      setFeedback(confirmation);
      if (Platform.OS !== "web") Alert.alert("Report submitted", confirmation);
    } catch (e) {
      setSubmitError((e as Error).message);
      if (Platform.OS !== "web")
        Alert.alert("Report not submitted", (e as Error).message);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }
  return (
    <View style={{ gap: 20 }}>
      <View>
        <Text style={S.eyebrow}>
          {isRetailer
            ? "PROTECT YOUR CUSTOMERS AND YOUR BUSINESS"
            : "HELP PROTECT YOUR COMMUNITY"}
        </Text>
        <Text style={[S.h1, { marginTop: 8 }]}>
          {isRetailer
            ? "Report\nsuspicious stock."
            : "See something?\nSay something."}
        </Text>
      </View>
      <Text style={S.text}>
        {isRetailer
          ? "Tell us which stock looks suspicious. Include the supplier or seller, delivery details and what looked unusual."
          : "Tell us about a suspicious product. Include the seller, location and what looked unusual."}
      </Text>
      <View style={S.card}>
        <Field
          label={
            isRetailer
              ? "Stock / product name (required)"
              : "Product name (required)"
          }
          value={product}
          editable={!busy}
          onChangeText={setProduct}
          maxLength={200}
          style={
            validationAttempted && !product.trim()
              ? { borderColor: C.red }
              : undefined
          }
        />
        {validationAttempted && !product.trim() && (
          <Text accessibilityRole="alert" style={[S.small, { color: C.red }]}>
            Enter the product name.
          </Text>
        )}
        <Field
          label="Product code (optional)"
          value={code}
          editable={!busy}
          onChangeText={setCode}
          maxLength={2048}
        />
        <Field
          label={
            isRetailer
              ? "Stock concern / delivery details (required)"
              : "What happened? (required)"
          }
          multiline
          placeholder={
            isRetailer
              ? "For example: bottles arrived with broken seals. Include the supplier and delivery details."
              : "Describe what looked unusual about the product."
          }
          value={description}
          editable={!busy}
          onChangeText={setDescription}
          maxLength={5000}
          style={
            validationAttempted && description.trim().length < 10
              ? { borderColor: C.red }
              : undefined
          }
        />
        <Text
          style={[
            S.small,
            {
              color:
                validationAttempted && description.trim().length < 10
                  ? C.red
                  : C.muted,
            },
          ]}
        >
          {description.trim().length < 10
            ? `At least 10 characters required (${description.trim().length} entered).`
            : `${description.trim().length}/5000 characters`}
        </Text>
        <View style={S.row}>
          <View style={{ flex: 1 }}>
            <Button
              secondary
              title="Take photo"
              disabled={busy}
              onPress={() => attach(true)}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Button
              secondary
              title="Choose photo"
              disabled={busy}
              onPress={() => attach(false)}
            />
          </View>
        </View>
        {photo && (
          <View style={{ gap: 8 }}>
            <Image
              source={{ uri: photo }}
              style={{ height: 180, borderRadius: 12 }}
            />
            <Pressable disabled={busy} onPress={() => setPhoto(undefined)}>
              <Text style={[S.small, { color: C.red }]}>Remove photo</Text>
            </Pressable>
          </View>
        )}
        {!!submitError && (
          <Text accessibilityRole="alert" style={[S.text, { color: C.red }]}>
            {submitError}
          </Text>
        )}
        {!!feedback && (
          <Text accessibilityRole="alert" style={[S.text, { color: C.green }]}>
            {feedback}
          </Text>
        )}
        <Button
          title={isRetailer ? "Submit stock report" : "Submit report"}
          onPress={submit}
          busy={busy}
        />
        <Text style={S.small}>
          Submitted reports go to regulators and administrators for review.
          Photos are optional. Location is included only when you enable sharing
          in your profile.
        </Text>
      </View>
      <Text style={S.h2}>
        {isRetailer ? "Your stock reports" : "Your reports"}
      </Text>
      {records.items.map((r) => (
        <View key={r.id} style={S.card}>
          <View style={S.between}>
            <Text style={[S.h3, { flex: 1 }]}>{r.product}</Text>
            <Badge text={r.status} />
          </View>
          <Text style={S.text}>{r.description}</Text>
          <ReportHistory report={r} />
          {r.photo && <ReportPhoto uri={r.photo} product={r.product} />}
          <Text style={S.small}>{new Date(r.date).toLocaleString()}</Text>
        </View>
      ))}
      {!records.busy && !records.items.length && (
        <Empty
          icon="flag-outline"
          title="No reports yet"
          body="Your reports and their status will appear here."
        />
      )}
      <MobileListFooter list={records} label="Load older reports" />
    </View>
  );
}
export type MessageContext = {
  manufacturerId: string;
  manufacturerName: string;
  subject: string;
  body: string;
};
export function Messages({ context }: { context?: MessageContext }) {
  const { state, request } = useStore();
  const [selected, setSelected] = useState(context?.manufacturerId || "");
  const [subject, setSubject] = useState(context?.subject || "");
  const [body, setBody] = useState(context?.body || "");
  const [search, setSearch] = useState("");
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const lock = useRef(false);
  const attempt = useRef<{ signature: string; key: string } | undefined>(
    undefined,
  );
  const manufacturers = useMobileList<{ id: string; name: string }>(
    "/api/mobile/manufacturers",
    { search },
  );
  const records = useMobileList<Message & { manufacturerName: string }>(
    "/api/mobile/messages",
  );
  const selectedName =
    manufacturers.items.find((item) => item.id === selected)?.name ||
    state.manufacturers.find((item) => item.id === selected)?.name ||
    (context?.manufacturerId === selected ? context.manufacturerName : "");
  async function send() {
    if (lock.current) return;
    setError("");
    setFeedback("");
    if (!selected || !subject.trim() || !body.trim()) {
      setError("Choose a manufacturer and enter a subject and message.");
      return;
    }
    const signature = JSON.stringify([selected, subject.trim(), body.trim()]);
    if (attempt.current?.signature !== signature)
      attempt.current = { signature, key: uid() };
    lock.current = true;
    setSending(true);
    try {
      await request("/api/messages", "POST", {
        manufacturerId: selected,
        subject: subject.trim(),
        body: body.trim(),
        idempotencyKey: attempt.current!.key,
      });
      setSubject("");
      setBody("");
      attempt.current = undefined;
      setFeedback(
        "Message sent to the manufacturer. Its reply will appear below.",
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      lock.current = false;
      setSending(false);
    }
  }
  return (
    <View style={{ gap: 20 }}>
      <Text style={S.h1}>Talk to the source.</Text>
      <Text style={S.text}>
        Ask about product authenticity, packaging or supplied stock. Your
        enquiry goes directly to the selected company's web inbox.
      </Text>
      <View style={S.card}>
        <Text style={S.h3}>Choose a manufacturer</Text>
        <Field
          label="Find a manufacturer"
          placeholder="Search company name"
          maxLength={100}
          value={search}
          onChangeText={setSearch}
          editable={!sending}
        />
        {!!selectedName && (
          <Text style={[S.small, { color: C.green }]}>
            Sending to: {selectedName}
          </Text>
        )}
        {manufacturers.items.map((item) => (
          <Pressable
            key={item.id}
            accessibilityRole="radio"
            accessibilityState={{ checked: selected === item.id }}
            disabled={sending}
            onPress={() => setSelected(item.id)}
            style={S.row}
          >
            <Icon
              name={
                selected === item.id ? "radio-button-on" : "radio-button-off"
              }
              size={20}
              color={C.red}
            />
            <Text style={[S.text, { flex: 1 }]}>{item.name}</Text>
          </Pressable>
        ))}
        {!manufacturers.busy && !manufacturers.items.length && (
          <Text style={S.text}>
            No approved manufacturers match this search. A company becomes
            available after certifying body approval.
          </Text>
        )}
        <MobileListFooter
          list={manufacturers}
          label="Load more manufacturers"
        />
        <Field
          label="Subject"
          maxLength={200}
          value={subject}
          onChangeText={setSubject}
          editable={!sending}
        />
        <Field
          label="Your message"
          maxLength={5000}
          multiline
          value={body}
          onChangeText={setBody}
          editable={!sending}
        />
        {!!error && (
          <Text accessibilityRole="alert" style={[S.text, { color: C.red }]}>
            {error}
          </Text>
        )}
        {!!feedback && (
          <Text accessibilityRole="alert" style={[S.text, { color: C.green }]}>
            {feedback}
          </Text>
        )}
        <Button
          title="Send message"
          busy={sending}
          disabled={!selected || !subject.trim() || !body.trim()}
          onPress={send}
        />
      </View>
      <Text style={S.h2}>Your conversations</Text>
      {!records.busy && !records.items.length && (
        <Empty
          icon="chatbubbles-outline"
          title="No conversations yet"
          body="Your messages and manufacturer replies will appear here."
        />
      )}
      {records.items.map((item) => (
        <View key={item.id} style={S.card}>
          <View style={S.between}>
            <Text style={[S.h3, { flex: 1 }]}>{item.subject}</Text>
            <Badge text={item.reply ? "Replied" : "Awaiting reply"} />
          </View>
          <Text style={S.small}>{item.manufacturerName}</Text>
          <Text style={S.text}>{item.body}</Text>
          {!!item.reply && (
            <View style={[S.card, { backgroundColor: C.mint }]}>
              <Text style={[S.small, { color: C.green }]}>
                MANUFACTURER REPLY
              </Text>
              <Text style={S.text}>{item.reply}</Text>
            </View>
          )}
          <Text style={S.small}>{new Date(item.date).toLocaleString()}</Text>
        </View>
      ))}
      <MobileListFooter list={records} label="Load older conversations" />
    </View>
  );
}

export function Alerts() {
  const { request, busy } = useStore();
  const records = useMobileList<Notification>("/api/mobile/notifications");
  const [error, setError] = useState("");
  async function read(data: unknown) {
    try {
      await request("/api/notifications/read", "POST", data);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <View style={{ gap: 18 }}>
      <Text style={S.h1}>You’re in the know.</Text>
      <Button
        secondary
        title="Mark all as read"
        busy={busy}
        onPress={() => read({ all: true })}
      />
      {!!error && <Text style={S.text}>{error}</Text>}
      {!records.busy && !records.items.length && (
        <Empty
          icon="notifications-outline"
          title="All quiet for now"
          body="Report updates, manufacturer replies and important news will appear here."
        />
      )}
      {records.items.map((n) => (
        <Pressable
          key={n.id}
          disabled={busy || n.read}
          onPress={() => read({ id: n.id })}
          style={[S.card, { borderColor: n.read ? C.line : "#E1B7A9" }]}
        >
          <View style={S.row}>
            <Icon
              name={n.read ? "mail-open-outline" : "mail-unread-outline"}
              color={n.read ? C.muted : C.red}
            />
            <Text style={[S.h3, { flex: 1 }]}>{n.title}</Text>
            {!n.read && (
              <View
                style={{
                  width: 7,
                  height: 7,
                  borderRadius: 4,
                  backgroundColor: C.red,
                }}
              />
            )}
          </View>
          <Text style={S.text}>{n.body}</Text>
          <Text style={S.small}>{new Date(n.date).toLocaleString()}</Text>
        </Pressable>
      ))}
      <MobileListFooter list={records} label="Load older notifications" />
    </View>
  );
}
export function Profile() {
  const { user, request, logout, busy } = useStore();
  const [name, setName] = useState(user!.name);
  const [address, setAddress] = useState(user!.address);
  const [phone, setPhone] = useState(user!.phone);
  const [company, setCompany] = useState(user!.company || "");
  React.useEffect(() => {
    if (user?.role === "manufacturer") setCompany(user.company || "");
  }, [user?.company, user?.role]);
  const [feedback, setFeedback] = useState("");
  async function save(locationEnabled?: boolean) {
    try {
      await request("/api/profile", "PATCH", {
        name,
        address,
        phone,
        ...(company && user!.role !== "manufacturer" ? { company } : {}),
        ...(locationEnabled !== undefined ? { locationEnabled } : {}),
      });
      setFeedback(
        locationEnabled === undefined
          ? "Profile updated."
          : locationEnabled
            ? "Location sharing enabled."
            : "Location sharing disabled for future scans and reports.",
      );
    } catch (e) {
      setFeedback((e as Error).message);
    }
  }
  async function toggle(value: boolean) {
    if (!value) return save(false);
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.granted) await save(true);
      else
        setFeedback(
          "Location permission declined. You can continue using Verysure.",
        );
    } catch {
      setFeedback("Location is unavailable on this device.");
    }
  }
  return (
    <View style={{ gap: 20 }}>
      <Text style={S.h1}>
        {["retailer", "wholesaler"].includes(user!.role)
          ? "Your business\nprofile."
          : user!.role === "manufacturer"
            ? "Your company\nprofile."
            : user!.role === "monitor"
              ? "Your officer\nprofile."
              : user!.role === "admin"
                ? "Your admin\nprofile."
                : "A little about you."}
      </Text>
      <View style={[S.card, S.row]}>
        <View
          style={[
            S.iconBox,
            {
              backgroundColor: C.rose,
              width: 58,
              height: 58,
              borderRadius: 29,
            },
          ]}
        >
          <Text style={[S.h2, { color: C.red }]}>
            {user!.name
              .split(" ")
              .map((n) => n[0])
              .slice(0, 2)
              .join("")}
          </Text>
        </View>
        <View>
          <Text style={S.h3}>{user!.name}</Text>
          <Text selectable style={S.small}>
            VERYSURE ID · {user!.id}
          </Text>
          <Text style={S.small}>
            {user!.role === "monitor"
              ? `${user!.organization || "REGULATOR"} · OFFICER`
              : user!.role.toUpperCase()}
          </Text>
        </View>
      </View>
      <Field label="Full name" value={name} onChangeText={setName} />
      <Field
        label="Phone number"
        keyboardType="phone-pad"
        value={phone}
        onChangeText={setPhone}
      />
      <Field
        label={
          ["retailer", "wholesaler", "manufacturer"].includes(user!.role)
            ? "Business address"
            : "Address"
        }
        value={address}
        onChangeText={setAddress}
      />
      {["retailer", "wholesaler", "manufacturer"].includes(user!.role) && (
        <Field
          label={
            ["retailer", "wholesaler"].includes(user!.role)
              ? "Shop / distributor name"
              : "Company name"
          }
          value={company}
          onChangeText={setCompany}
          editable={user!.role !== "manufacturer"}
        />
      )}
      <Text style={S.small}>Email · {user!.email}</Text>
      <Button title="Save profile" onPress={() => save()} busy={busy} />
      <ChangePassword />
      <View style={S.card}>
        <View style={S.between}>
          <View style={{ flex: 1 }}>
            <Text style={S.h3}>Location for safer markets</Text>
            <Text style={S.small}>Attach GPS to scans and reports.</Text>
          </View>
          <Switch
            accessibilityLabel="Enable location"
            value={!!user!.locationEnabled}
            disabled={busy}
            trackColor={{ true: C.green, false: C.line }}
            onValueChange={toggle}
          />
        </View>
        <Text style={S.text}>
          Optional. You can verify and report products without sharing your
          location.
        </Text>
      </View>
      {!!feedback && (
        <Text accessibilityRole="alert" style={S.text}>
          {feedback}
        </Text>
      )}
      <Button
        secondary
        title="Sign out"
        onPress={() => logout().catch(() => {})}
      />
      <Text style={S.small}>
        Verysure 1.0.0 · Connected to the Verysure server.
      </Text>
    </View>
  );
}
