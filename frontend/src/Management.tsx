import React, { useState } from "react";
import { Linking, Pressable, Text, View } from "react-native";
import { ReportPhoto } from "./ReportPhoto";
import { QrImage, QrImport, QrExport, type ImportedQr } from "./QrFiles";
import { BatchReview } from "./BatchReview";
import { BatchPayment } from "./BatchPayment";
import { useStore } from "./store";
import { money, type Code, type Product } from "./domain";
import { ProductDetails } from "./ProductDetails";
import { CompanyApplication } from "./CompanyApplication";
import { ReferencePictures, type ReferencePicture } from "./ReferencePictures";
import { ReportHistory } from "./ReportHistory";
import { api } from "./api";
import { Badge, Button, C, Empty, Field, Icon, S } from "./theme";
function Tabs({
  items,
  current,
  onChange,
  disabled = false,
  labels,
}: {
  items: string[];
  current: string;
  onChange: (v: string) => void;
  disabled?: boolean;
  labels?: Record<string, string>;
}) {
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
      {items.map((t) => (
        <Pressable
          key={t}
          accessibilityRole="tab"
          accessibilityLabel={t}
          accessibilityState={{ selected: current === t }}
          disabled={disabled}
          onPress={() => onChange(t)}
          style={[S.pill, { backgroundColor: current === t ? C.ink : C.sand }]}
        >
          <Text style={[S.small, { color: current === t ? "white" : C.ink }]}>
            {labels?.[t] || t}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}
function useActions() {
  const { request, busy } = useStore();
  const [feedback, setFeedback] = useState("");
  async function run(
    path: string,
    method = "POST",
    data?: unknown,
    message = "Saved.",
  ) {
    try {
      await request(path, method, data);
      setFeedback(message);
      return true;
    } catch (e) {
      setFeedback((e as Error).message);
      return false;
    }
  }
  return { run, busy, feedback, setFeedback };
}
export function ReportInbox() {
  const { state, refresh } = useStore();
  const { run, busy, feedback, setFeedback } = useActions();
  const [refreshing, setRefreshing] = useState(false);
  return (
    <View style={{ gap: 16 }}>
      <Button
        secondary
        title="Refresh reports"
        busy={refreshing}
        onPress={async () => {
          setRefreshing(true);
          try {
            await refresh();
            setFeedback("");
          } catch (error) {
            setFeedback((error as Error).message);
          } finally {
            setRefreshing(false);
          }
        }}
      />
      {!!feedback && (
        <Text accessibilityRole="alert" style={S.text}>
          {feedback}
        </Text>
      )}
      {!state.reports.length && (
        <Empty
          icon="flag-outline"
          title="No reports yet"
          body="Submitted consumer and retailer reports appear here for review."
        />
      )}
      {state.reports.map((report) => (
        <View key={report.id} style={S.card}>
          <View style={S.between}>
            <Text style={[S.h3, { flex: 1 }]}>{report.product}</Text>
            <Badge text={report.status} />
          </View>
          <Text selectable style={S.small}>
            Reference {report.id.slice(0, 8)} · Reporter {report.userId}
          </Text>
          {!!report.code && (
            <Text selectable style={S.small}>
              Product code: {report.code}
            </Text>
          )}
          <Text style={S.text}>{report.description}</Text>
          {report.photo ? (
            <ReportPhoto uri={report.photo} product={report.product} />
          ) : (
            <Text style={S.small}>No photo attached to this report.</Text>
          )}
          <Text style={S.small}>{new Date(report.date).toLocaleString()}</Text>
          {report.location && (
            <Button
              secondary
              title="View report location"
              onPress={() =>
                Linking.openURL(
                  `https://www.google.com/maps?q=${report.location!.latitude},${report.location!.longitude}`,
                )
              }
            />
          )}
          <Text style={S.small}>Update investigation status</Text>
          <ReportHistory report={report} />
          <Tabs
            items={["open", "investigating", "resolved"]}
            current={report.status}
            disabled={busy}
            onChange={(status) => {
              if (status !== report.status)
                void run(
                  `/api/reports/${report.id}/status`,
                  "PATCH",
                  { status, expectedStatus: report.status },
                  "Report updated and reporter notified.",
                );
            }}
          />
        </View>
      ))}
    </View>
  );
}
export type ManufacturerTab = "Products" | "Batches" | "Codes";
export function ManufacturerTools({
  initialTab = "Products",
  embedded = false,
  onWallet,
}: {
  initialTab?: ManufacturerTab;
  embedded?: boolean;
  onWallet?: () => void;
}) {
  const { state, user, manufacturerBatchFeeKobo } = useStore();
  const { run, busy, feedback, setFeedback } = useActions();
  const profile = state.manufacturers.find((m) => m.id === user!.id);
  const [tab, setTab] = useState<string>(initialTab);
  const [form, setForm] = useState<Record<string, string>>({
    quantity: "10",
    type: "qr",
  });
  const [opened, setOpened] = useState(false);
  const [editing, setEditing] = useState<string>();
  const [deleting, setDeleting] = useState<string>();
  const [pictures, setPictures] = useState<ReferencePicture[]>([]);
  const [uploading, setUploading] = useState(false);
  const [ingredients, setIngredients] = useState<
    { name: string; quantity: string; unit: string }[]
  >([]);
  function editProduct(product?: Product) {
    setEditing(product?.id);
    setDeleting(undefined);
    setOpened(true);
    setFeedback("");
    setForm(
      product
        ? {
            name: product.name,
            category: product.category,
            unit: product.unit,
            regulatory: product.regulatory,
            description: product.description,
            country: product.country || "",
            sizeValue: product.sizeValue || "1",
            sizeUnit: product.sizeUnit || "units",
            allergens: product.allergens || "",
            specialChemicals: product.specialChemicals || "",
          }
        : { sizeValue: "1", sizeUnit: "units" },
    );
    setIngredients(product?.ingredients || []);
    setPictures(
      (product?.referencePhotoIds || []).map((id, i) => ({
        id,
        uri: product?.referencePhotos?.[i] || "",
      })),
    );
  }
  const [imported, setImported] = useState<ImportedQr[]>([]);
  const [source, setSource] = useState<"generate" | "upload">("generate");
  const products = state.products.filter((p) => p.manufacturerId === user!.id);
  const batches = state.batches.filter((b) =>
    products.some((p) => p.id === b.productId),
  );
  const [loadedCodes, setLoadedCodes] = useState<Code[] | null>(null);
  const [codeCursor, setCodeCursor] = useState<string | null>(null);
  const [loadingCodes, setLoadingCodes] = useState(false);
  const codes = loadedCodes ?? state.codes;
  async function loadCodes(cursor?: string) {
    setLoadingCodes(true);
    try {
      const result = await api<{ items: Code[]; nextCursor: string | null }>(
        `/api/manufacturer/codes${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ""}`,
      );
      setLoadedCodes((prev) =>
        cursor ? [...(prev || []), ...result.items] : result.items,
      );
      setCodeCursor(result.nextCursor);
    } catch (e) {
      setFeedback((e as Error).message);
    } finally {
      setLoadingCodes(false);
    }
  }
  React.useEffect(() => {
    if (tab === "Codes") void loadCodes();
  }, [tab]);
  const field = (key: string, label: string, props = {}) => (
    <Field
      key={key}
      label={label}
      value={form[key] || ""}
      onChangeText={(v) => setForm((f) => ({ ...f, [key]: v }))}
      {...props}
    />
  );
  async function save() {
    if (tab === "Batches" && source === "upload" && !imported.length) {
      setFeedback("Upload at least one QR image first.");
      return;
    }
    const payload =
      tab === "Products"
        ? {
            name: form.name,
            category: form.category,
            unit: form.unit,
            regulatory: form.regulatory,
            description: form.description || "",
            country: form.country || "",
            sizeValue: form.sizeValue || "1",
            sizeUnit: form.sizeUnit || "units",
            ingredients,
            allergens: form.allergens || "",
            specialChemicals: form.specialChemicals || "",
            referencePhotoIds: pictures.map((picture) => picture.id),
          }
        : {
            productId: form.product,
            number: form.batch,
            quantity:
              source === "upload" ? imported.length : Number(form.quantity),
            manufactured: form.manufactured,
            expires: form.expires,
            type: "qr",
            ...(source === "upload"
              ? { codes: imported.map(item => ({value:item.value,type:item.type || "qr",format:item.format || "qrcode",reference:item.reference})) }
              : {}),
          };
    if (
      await run(
        tab === "Products"
          ? `/api/products${editing ? `/${editing}` : ""}`
          : "/api/batches",
        tab === "Products" && editing ? "PATCH" : "POST",
        payload,
        tab === "Products"
          ? "Product registered."
          : "QR batch created using verified product registration. Activate its codes to enable free verification.",
      )
    ) {
      setOpened(false);
      setEditing(undefined);
      setPictures([]);
      setIngredients([]);
      setImported([]);
      setForm({ quantity: "10", type: "qr" });
    }
  }
  if (!profile)
    return (
      <Empty
        icon="business-outline"
        title="Profile unavailable"
        body="Please refresh your account."
      />
    );
  if (profile.status !== "approved")
    return <CompanyApplication key={profile.id} />;
  return (
    <View style={{ gap: 20 }}>
      {!embedded && (
        <>
          <Text style={S.eyebrow}>MANUFACTURER WORKSPACE</Text>
          <Text style={S.h1}>Protect what{"\n"}you make.</Text>
        </>
      )}
      <View style={S.card}>
        <View style={S.between}>
          <Text style={[S.h3, { flex: 1 }]}>{profile.name}</Text>
          <Badge text={profile.status} />
        </View>
        <Text selectable style={S.small}>
          {profile.approval}
        </Text>
      </View>
      {!embedded && (
        <Tabs
          items={["Products", "Batches", "Codes"]}
          current={tab}
          onChange={(t) => {
            setTab(t);
            setOpened(false);
            setFeedback("");
          }}
        />
      )}
      {tab !== "Codes" && (
        <Button
          title={
            tab === "Products" ? "Register a product" : "Create batch & codes"
          }
          icon="add"
          onPress={() => {
            if (tab === "Products") editProduct();
            else {
              setOpened((o) => !o);
              setEditing(undefined);
            }
          }}
        />
      )}
      {!!feedback && (
        <Text accessibilityRole="alert" style={S.text}>
          {feedback}
        </Text>
      )}
      {opened && (
        <View style={S.card}>
          {tab === "Products" ? (
            <>
              {field("name", "Product name")}
              {field("category", "Category")}
              {field("unit", "Unit / pack size")}
              {field(
                "regulatory",
                `${state.manufacturers.find((item) => item.id === user!.id)?.agency || "NAFDAC"} number`,
              )}
              {field("description", "Description", { multiline: true })}
              {field("country", "Country of manufacture")}
              {field("sizeValue", "Size quantity", {
                keyboardType: "decimal-pad",
              })}
              <Text style={S.small}>Size unit</Text>
              <Tabs
                items={["ml", "cl", "l", "g", "kg", "units"]}
                current={form.sizeUnit || "units"}
                onChange={(sizeUnit) => setForm((f) => ({ ...f, sizeUnit }))}
              />
              <Text style={S.h3}>Ingredients and quantities</Text>
              {ingredients.map((ingredient, index) => (
                <View key={index} style={S.card}>
                  {(["name", "quantity", "unit"] as const).map((key) => (
                    <Field
                      key={key}
                      label={
                        key === "name"
                          ? "Ingredient name"
                          : key === "quantity"
                            ? "Quantity"
                            : "Unit (g, ml, %, etc.)"
                      }
                      value={ingredient[key]}
                      onChangeText={(value) =>
                        setIngredients((items) =>
                          items.map((item, i) =>
                            i === index ? { ...item, [key]: value } : item,
                          ),
                        )
                      }
                    />
                  ))}
                  <Button
                    secondary
                    title="Remove ingredient"
                    onPress={() =>
                      setIngredients((items) =>
                        items.filter((_, i) => i !== index),
                      )
                    }
                  />
                </View>
              ))}
              <Button
                secondary
                title="Add ingredient"
                onPress={() =>
                  setIngredients((items) => [
                    ...items,
                    { name: "", quantity: "", unit: "g" },
                  ])
                }
              />
              {field("allergens", "Declared allergens", { multiline: true })}
              {field("specialChemicals", "Declared special chemicals", {
                multiline: true,
              })}
              <Text style={S.h3}>Product, packaging and label pictures</Text>
              <ReferencePictures
                value={pictures}
                onChange={setPictures}
                onBusy={setUploading}
              />
            </>
          ) : (
            <>
              <Text style={S.h3}>Choose product</Text>
              {products.map((p) => (
                <Pressable
                  key={p.id}
                  style={S.row}
                  onPress={() => setForm((f) => ({ ...f, product: p.id }))}
                >
                  <Icon
                    name={
                      form.product === p.id
                        ? "radio-button-on"
                        : "radio-button-off"
                    }
                    size={19}
                    color={C.red}
                  />
                  <Text style={S.text}>{p.name}</Text>
                </Pressable>
              ))}
              {field("batch", "Batch number")}
              {state.issuedBatches.map((b) => (
                <Pressable
                  key={b.id}
                  onPress={() => setForm((f) => ({ ...f, batch: b.number }))}
                >
                  <Text style={[S.small, { color: C.red }]}>
                    Use issued number: {b.number}
                  </Text>
                </Pressable>
              ))}
              {field("quantity", "Quantity (maximum 5,000)", {
                keyboardType: "number-pad",
                editable: source !== "upload",
              })}
              {field("manufactured", "Manufacture date (YYYY-MM-DD)", {
                placeholder: "2026-10-01",
              })}
              {field("expires", "Expiry date (YYYY-MM-DD)", {
                placeholder: "2029-10-01",
              })}
              <Text style={S.h3}>Certifying body: {profile.agency}</Text>
              <Text style={S.small}>
                This agency verifies product registration once; batch creation
                needs no repeat review.
              </Text>
              <Tabs
                items={["Generate new QR codes", "Upload existing QR images"]}
                current={
                  source === "generate"
                    ? "Generate new QR codes"
                    : "Upload existing QR images"
                }
                onChange={(value) =>
                  setSource(
                    value === "Generate new QR codes" ? "generate" : "upload",
                  )
                }
              />
              {source === "upload" && (
                <>
                  <QrImport
                    onCodes={(values) => {
                      setImported(values);
                      setForm((f) => ({
                        ...f,
                        quantity: String(values.length),
                      }));
                    }}
                  />
                  {!!imported.length && (
                    <Text style={S.small}>
                      {imported.length} QR images ready for this batch.
                    </Text>
                  )}
                </>
              )}
              <Text style={S.small}>
                Verified product registration with {profile.agency} covers
                future batches. The manufacturer activation fee is{" "}
                {money(manufacturerBatchFeeKobo)} per batch. Scanning is free
                for everyone else.
              </Text>
            </>
          )}
          <Button
            title={
              tab === "Products"
                ? editing
                  ? "Save product changes"
                  : "Register product"
                : "Create QR batch"
            }
            onPress={save}
            busy={busy}
            disabled={uploading}
          />
        </View>
      )}
      {tab === "Products" &&
        products.map((p) => (
          <View key={p.id} style={S.card}>
            <View style={S.row}>
              <View style={S.iconBox}>
                <Icon name="cube-outline" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={S.h3}>{p.name}</Text>
                <Text style={S.small}>
                  {p.category} · {p.unit}
                </Text>
              </View>
            </View>
            <ProductDetails product={p} />
            <Text style={S.small}>
              {state.manufacturers.find((item) => item.id === p.manufacturerId)
                ?.agency || "NAFDAC"}{" "}
              NUMBER · {p.regulatory}
            </Text>
            {batches.some((batch) => batch.productId === p.id) ? (
              <Text style={S.small}>
                Batch records exist. Register a new product version to change
                its details.
              </Text>
            ) : (
              <>
                <Button
                  secondary
                  title="Edit product"
                  onPress={() => editProduct(p)}
                />
                {deleting === p.id ? (
                  <>
                    <Text style={S.text}>
                      Delete this product? This cannot be undone.
                    </Text>
                    <Button
                      title="Confirm delete"
                      busy={busy}
                      onPress={async () => {
                        if (
                          await run(
                            `/api/products/${p.id}`,
                            "DELETE",
                            undefined,
                            "Product deleted.",
                          )
                        ) {
                          setDeleting(undefined);
                          setOpened(false);
                        }
                      }}
                    />
                    <Button
                      secondary
                      title="Cancel deletion"
                      onPress={() => setDeleting(undefined)}
                    />
                  </>
                ) : (
                  <Button
                    secondary
                    title="Delete product"
                    onPress={() => setDeleting(p.id)}
                  />
                )}
              </>
            )}
          </View>
        ))}
      {tab === "Batches" &&
        batches.map((b) => (
          <View key={b.id} style={S.card}>
            <Badge text={b.status} />
            <Text style={S.h3}>
              {products.find((p) => p.id === b.productId)?.name}
            </Text>
            <Text selectable style={S.small}>
              {b.number}
            </Text>
            <Text style={S.text}>
              {b.quantity} units · {b.manufactured} → {b.expires}
            </Text>
            <View style={S.row}>
              <Badge text={b.approvalStatus} />
              <Text style={S.small}>{b.agency} QR approval</Text>
            </View>
            {!!b.reviewReason && <Text style={S.text}>{b.reviewReason}</Text>}
            <BatchPayment batch={b} onWallet={onWallet} />
            <Button
              secondary
              busy={busy}
              title={
                b.status === "active" ? "Recall batch" : "Reactivate batch"
              }
              onPress={() =>
                run(`/api/batches/${b.id}`, "PATCH", {
                  status: b.status === "active" ? "recalled" : "active",
                })
              }
            />
          </View>
        ))}
      {tab === "Codes" && (
        <>
          <Text style={S.text}>Showing {codes.length} registered codes.</Text>
          <QrExport
            values={codes
              .filter((code) => code.type === "qr")
              .map((code) => code.value)}
            batch="verysure"
          />
          {codes.map((c) => (
            <View key={c.value} style={S.card}>
              <Text selectable style={S.h3}>
                {c.value}
              </Text>
              {c.type === "qr" && <QrImage value={c.value} photo={c.photo} />}
              {batches.some(
                (batch) =>
                  batch.id === c.batchId &&
                  batch.approvalStatus === "approved" &&
                  batch.activationFeeKobo > 0 &&
                  !batch.paidAt,
              ) && <Badge text="Awaiting manufacturer payment" />}
              <Badge
                text={
                  batches.find((batch) => batch.id === c.batchId)
                    ?.approvalStatus || "Approval unavailable"
                }
              />
              <View style={S.between}>
                <Text style={S.small}>{c.type.toUpperCase()}</Text>
                <Badge text={c.blocked ? "Blocked" : "Not blocked"} />
              </View>
              <Text style={S.small}>
                {batches.find((b) => b.id === c.batchId)?.number}
              </Text>
              <Button
                secondary
                busy={busy}
                title={c.blocked ? "Unblock code" : "Block code"}
                onPress={async () => {
                  if (
                    await run(
                      `/api/codes/${encodeURIComponent(c.value)}`,
                      "PATCH",
                      {
                        blocked: !c.blocked,
                      },
                    )
                  )
                    setLoadedCodes(
                      (prev) =>
                        prev?.map((code) =>
                          code.value === c.value
                            ? { ...code, blocked: !c.blocked }
                            : code,
                        ) ?? null,
                    );
                }}
              />
            </View>
          ))}
          {codeCursor && (
            <Button
              secondary
              title="Load more codes"
              busy={loadingCodes}
              onPress={() => loadCodes(codeCursor)}
            />
          )}
        </>
      )}
      {((tab === "Products" && !products.length) ||
        (tab === "Batches" && !batches.length) ||
        (tab === "Codes" && !codes.length)) && (
        <Empty
          icon="cube-outline"
          title={`No ${tab.toLowerCase()} yet`}
          body="Register a product, then create a batch to generate codes."
        />
      )}
    </View>
  );
}
export type MonitorTab =
  | "Applications"
  | "Manufacturers"
  | "Batch register"
  | "QR records"
  | "Sightings"
  | "Reports";
export function MonitorTools({
  initialTab = "Applications",
  embedded = false,
  pendingOnly = false,
}: {
  initialTab?: MonitorTab;
  embedded?: boolean;
  pendingOnly?: boolean;
}) {
  const { state, user } = useStore();
  const { run, busy, feedback } = useActions();
  const [tab, setTab] = useState<string>(initialTab);
  const [reason, setReason] = useState<Record<string, string>>({});
  const [filter, setFilter] = useState("All");
  const [gps, setGps] = useState(false);
  const qrBatches = state.batches.filter(
    (batch) =>
      batch.agency === user?.organization && (batch.qrCount ?? 0) > 0 && true,
  );
  const sightings = state.verifications.filter(
    (v) =>
      v.verdict !== "GENUINE" &&
      (filter === "All" || v.verdict === filter.toUpperCase()) &&
      (!gps || v.location),
  );
  return (
    <View style={{ gap: 20 }}>
      {!embedded && (
        <>
          <Text style={S.eyebrow}>
            {user!.organization || "REGULATOR"} · REGULATORY WORKSPACE
          </Text>
          <Text style={S.h1}>Certifying-body review.</Text>
          <Tabs
            items={[
              "Applications",
              "Manufacturers",
              "Batch register",
              "QR records",
              "Sightings",
              "Reports",
            ]}
            current={tab}
            onChange={setTab}
          />
        </>
      )}
      {!!feedback && (
        <Text accessibilityRole="alert" style={S.text}>
          {feedback}
        </Text>
      )}
      {(tab === "Applications" || tab === "Manufacturers") &&
        state.manufacturers
          .filter((m) =>
            tab === "Applications" ? m.status === "pending" : true,
          )
          .map((m) => (
            <View key={m.id} style={S.card}>
              <View style={S.between}>
                <Text style={[S.h3, { flex: 1 }]}>{m.name}</Text>
                <Badge text={m.status} />
              </View>
              <Text style={S.text}>
                {m.category} · {m.rc}
              </Text>
              {m.documents?.map((uri) => (
                <ReportPhoto
                  key={uri}
                  uri={uri}
                  product={`${m.name} supporting document`}
                />
              ))}
              {m.approval && (
                <Text selectable style={S.small}>
                  {m.approval}
                </Text>
              )}
              {m.status === "pending" && (
                <>
                  <Button
                    title="Approve & issue number"
                    busy={busy}
                    onPress={() =>
                      run(
                        `/api/monitor/manufacturers/${m.id}/review`,
                        "POST",
                        { status: "approved" },
                        "Manufacturer approved and notified.",
                      )
                    }
                  />
                  <Field
                    label="Rejection reason"
                    value={reason[m.id] || ""}
                    onChangeText={(v) =>
                      setReason((r) => ({ ...r, [m.id]: v }))
                    }
                  />
                  <Button
                    secondary
                    title="Reject application"
                    busy={busy}
                    onPress={() =>
                      run(
                        `/api/monitor/manufacturers/${m.id}/review`,
                        "POST",
                        { status: "rejected", reason: reason[m.id] },
                        "Application rejected with your reason.",
                      )
                    }
                  />
                </>
              )}
              {m.status === "approved" && (
                <Button
                  secondary
                  title="Issue official batch number"
                  busy={busy}
                  onPress={() =>
                    run(
                      "/api/monitor/issue-batch",
                      "POST",
                      { manufacturerId: m.id },
                      "Batch number issued and manufacturer notified.",
                    )
                  }
                />
              )}
            </View>
          ))}
      {tab === "Applications" &&
        !state.manufacturers.some((m) => m.status === "pending") && (
          <Empty
            icon="checkmark-done-outline"
            title="All caught up"
            body="There are no applications awaiting review."
          />
        )}
      {tab === "Manufacturers" && !state.manufacturers.length && (
        <Empty
          icon="business-outline"
          title="No manufacturers yet"
          body="Manufacturer registrations will appear here for review."
        />
      )}
      {tab === "Batch register" && (
        <>
          {!state.issuedBatches.length && !state.batches.length && (
            <Empty
              icon="layers-outline"
              title="No batches yet"
              body="Issued batch numbers and registered production batches appear here."
            />
          )}
          {state.issuedBatches.map((b) => (
            <View key={b.id} style={S.card}>
              <Badge text="Issued" />
              <Text selectable style={S.h3}>
                {b.number}
              </Text>
              <Text style={S.text}>
                {
                  state.manufacturers.find((m) => m.id === b.manufacturerId)
                    ?.name
                }
              </Text>
            </View>
          ))}
          {state.batches.map((b) => (
            <View key={b.id} style={S.card}>
              <Badge text={b.status} />
              <Text style={S.h3}>
                {state.products.find((p) => p.id === b.productId)?.name}
              </Text>
              <Text style={S.small}>{b.number}</Text>
              <Text style={S.text}>
                {b.quantity} units · {b.manufactured} → {b.expires}
              </Text>
            </View>
          ))}
        </>
      )}
      {tab === "Sightings" && (
        <>
          <Tabs
            items={["All", "Fake", "Unknown"]}
            current={filter}
            onChange={setFilter}
          />
          <Pressable onPress={() => setGps((v) => !v)} style={S.row}>
            <Icon name={gps ? "checkbox" : "square-outline"} color={C.red} />
            <Text style={S.text}>Only sightings with GPS</Text>
          </Pressable>
          {!sightings.length && (
            <Empty
              icon="location-outline"
              title="No sightings in this view"
              body="Fake and unknown scans appear here. Location is included only with consent."
            />
          )}
          {sightings.map((v) => {
            const scanner = state.users.find((u) => u.id === v.userId);
            return (
              <View key={v.id} style={S.card}>
                <Badge text={v.verdict} />
                <Text selectable style={S.h3}>
                  {v.code}
                </Text>
                <Text style={S.text}>{v.reason}</Text>
                <View style={S.divider} />
                <Text style={S.small}>
                  SCANNER · {scanner?.name} · {scanner?.id}
                </Text>
                <Text style={S.small}>
                  {scanner?.phone} · {scanner?.address}
                </Text>
                <Text style={S.small}>{new Date(v.date).toLocaleString()}</Text>
                {v.location ? (
                  <Button
                    secondary
                    title="View location on map"
                    onPress={() =>
                      Linking.openURL(
                        `https://www.google.com/maps?q=${v.location!.latitude},${v.location!.longitude}`,
                      )
                    }
                  />
                ) : (
                  <Text style={S.small}>No GPS location shared</Text>
                )}
              </View>
            );
          })}
        </>
      )}
      {tab === "Reports" && <ReportInbox />}
      {tab === "QR records" && (
        <>
          <Text style={S.text}>
            Batches assigned to {user!.organization} appear here for oversight.
            Product registration is verified once; individual batches need no
            review.
          </Text>
          {!qrBatches.length && (
            <Empty
              icon="qr-code-outline"
              title={
                pendingOnly ? "No QR batch records" : "No QR batches submitted"
              }
              body={
                pendingOnly
                  ? "New QR batches appear here for oversight."
                  : "Manufacturer submissions for your certifying body will appear here."
              }
            />
          )}
          {qrBatches.map((batch) => (
            <BatchReview key={batch.id} batch={batch} />
          ))}
        </>
      )}
    </View>
  );
}
