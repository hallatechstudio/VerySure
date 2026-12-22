import { BatchDraftList, useBatchDraft, type EditorDraft } from "./BatchDrafts";
import { AdminBatchDecision } from "./AdminBatchDecision";
import { DocumentLinks } from "../CompanyDocuments";
import React, { useEffect, useState } from "react";
import QRCode from "qrcode";
import { useStore } from "../store";
import { api } from "../api";
import {
  type Manufacturer,
  type Product,
  type Batch,
  type Code,
} from "../domain";
import { ReferencePictures, type ReferencePicture } from "../ReferencePictures";
import { ProductDetails } from "../ProductDetails";
import { ProductRegistrationReview } from "../ProductRegistrationReview";
import { BatchReview } from "../BatchReview";
import { ExistingQrCodes } from "./ExistingQrCodes";
import { BatchPayment } from "../BatchPayment";
import { QrImage, QrImport, QrExport, type ImportedQr } from "../QrFiles";
import {
  Empty,
  Info,
  ListToolbar,
  Modal,
  Notice,
  PageHeading,
  Status,
  date,
  useAdminList,
} from "./AdminUI";

type Company = Manufacturer & {
  _count: { products: number };
  user: {
    name: string;
    email: string;
    phone: string;
    address: string;
    status: string;
  };
};
export function PartnerCompanies() {
  const { request, user } = useStore();
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState(user?.role === "admin" ? "pending" : "");
  const list = useAdminList<Company>(
    user?.role === "admin"
      ? "/api/admin/manufacturers"
      : "/api/monitor/manufacturers",
    {
      search: query,
      status,
    },
  );
  const [selected, setSelected] = useState<string>();
  const company = list.items.find((item) => item.id === selected);
  const [agency, setAgency] = useState("NAFDAC");
  const [bodies, setBodies] = useState<{ code: string; name: string }[]>([]);
  useEffect(() => {
    if (user?.role === "admin")
      void api<{ items: typeof bodies }>("/api/certifying-bodies")
        .then((data) => setBodies(data.items))
        .catch(() => {});
  }, [user?.role]);
  useEffect(() => {
    if (company) setAgency(company.agency);
  }, [company?.id]);
  const [reason, setReason] = useState("");
  const [decision, setDecision] = useState<"approved" | "rejected">();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  return (
    <>
      <PageHeading
        title={
          user?.role === "admin" ? "Company applications" : "Manufacturers"
        }
        description="Company registration information. Admin handles company approval; certifying bodies have read-only oversight."
      />
      <Notice error={list.error} success={success} />
      <div className="ad-panel">
        <ListToolbar
          search={search}
          onSearch={setSearch}
          onSubmit={() => {
            setQuery(search);
            if (search === query) void list.refresh();
          }}
          busy={list.busy}
        >
          <select
            aria-label="Company review status"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="">All companies</option>
            {["pending", "approved", "rejected"].map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </ListToolbar>
        <div className="ad-table-scroll">
          <table className="ad-table">
            <thead>
              <tr>
                <th>Company</th>
                <th>RC number</th>
                <th>Products</th>
                <th>Review</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {list.items.map((item) => (
                <tr key={item.id}>
                  <td>
                    <strong>{item.name}</strong>
                    <small>{item.category}</small>
                  </td>
                  <td>{item.rc}</td>
                  <td>{item._count.products}</td>
                  <td>
                    <Status value={item.status} />
                  </td>
                  <td>
                    <button
                      className="ad-text-button"
                      onClick={() => {
                        setSelected(item.id);
                        setReason("");
                        setDecision(undefined);
                        setError("");
                      }}
                    >
                      {item.status === "pending" && user?.role === "admin"
                        ? "Review application"
                        : "View company"}{" "}
                      ↗
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!list.items.length && (
          <Empty
            title={
              list.busy ? "Loading applications" : "No companies in this view"
            }
            text="Manufacturer applications appear here after registration."
            icon="business-outline"
          />
        )}
        {list.pagination}
      </div>
      {company && (
        <Modal
          title={company.name}
          subtitle="Company registration review"
          onClose={() => {
            if (!busy) setSelected(undefined);
          }}
        >
          <Info
            rows={[
              ["Review", <Status value={company.status} />],
              ["RC number", company.rc],
              ["Category", company.category],
              ["Contact", company.user.name],
              ["Email", company.user.email],
              ["Phone", company.user.phone],
              ["Address", company.user.address],
              ["Account access", <Status value={company.user.status} />],
              ["Verysure approval", company.approval],
            ]}
          />
          {!!company.reason && (
            <div className="ad-notice">Previous feedback: {company.reason}</div>
          )}
          <h3>Supporting documents</h3>
          {company.documents?.length ? (
            <DocumentLinks urls={company.documents} />
          ) : (
            <p className="ad-muted">
              No supporting documents were attached. Ask the manufacturer to
              update its application if evidence is required.
            </p>
          )}
          {user?.role === "admin" && company.status === "pending" && (
            <div className="ad-form ad-section">
              <label>
                Product oversight body
                <select
                  value={agency}
                  disabled={company._count.products > 0}
                  onChange={(event) => setAgency(event.target.value)}
                >
                  {!bodies.some((body) => body.code === agency) && (
                    <option value={agency}>{agency}</option>
                  )}
                  {bodies.map((body) => (
                    <option key={body.code} value={body.code}>
                      {body.name} ({body.code})
                    </option>
                  ))}
                </select>
                <small>
                  This routes product information and reports. Admin still makes
                  the approval decision.
                </small>
              </label>
              <label>
                Reason if rejecting
                <textarea
                  maxLength={2000}
                  value={reason}
                  onChange={(e) => {
                    setReason(e.target.value);
                    setDecision(undefined);
                  }}
                  placeholder="Explain what the company needs to correct…"
                />
              </label>
              <Notice error={error} />
              {decision ? (
                <div className="ad-help">
                  <strong>
                    {decision === "approved"
                      ? "Approve this company for use of Verysure? This does not issue a regulatory certificate."
                      : "Reject this application and send your reason to the manufacturer?"}
                  </strong>
                  <div className="ad-actions" style={{ marginTop: 12 }}>
                    <button
                      className="ad-button ad-primary"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        setError("");
                        try {
                          await request(
                            `/api/admin/manufacturers/${company.id}/review`,
                            "POST",
                            {
                              status: decision,
                              agency,
                              ...(decision === "rejected"
                                ? { reason: reason.trim() }
                                : {}),
                            },
                          );
                          setSuccess(
                            `${company.name}: application ${decision}. The manufacturer has been notified.`,
                          );
                          setSelected(undefined);
                          await list.refresh();
                        } catch (e) {
                          setError((e as Error).message);
                        } finally {
                          setBusy(false);
                        }
                      }}
                    >
                      {busy ? "Saving decision…" : "Confirm decision"}
                    </button>
                    <button
                      className="ad-button"
                      disabled={busy}
                      onClick={() => setDecision(undefined)}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <div className="ad-actions">
                  <button
                    className="ad-button ad-primary"
                    disabled={busy || company.user.status !== "active"}
                    onClick={() => setDecision("approved")}
                  >
                    Approve company
                  </button>
                  <button
                    className="ad-button"
                    disabled={busy}
                    onClick={() => {
                      if (!reason.trim())
                        setError("Enter a rejection reason first.");
                      else {
                        setError("");
                        setDecision("rejected");
                      }
                    }}
                  >
                    Reject application
                  </button>
                </div>
              )}
            </div>
          )}
        </Modal>
      )}
    </>
  );
}

type ProductRow = Product & { batchCount: number };
export function PartnerProducts({
  onBatches,
}: { onBatches?: () => void } = {}) {
  const { state, user } = useStore();
  const maker = user!.role === "manufacturer";
  const numberLabel = `${(maker ? state.manufacturers.find((item) => item.id === user!.id)?.agency : user?.organization) || "NAFDAC"} number`;
  const approved =
    state.manufacturers.find((item) => item.id === user!.id)?.status ===
    "approved";
  const [status, setStatus] = useState(user?.role === "admin" ? "pending" : "");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const list = useAdminList<ProductRow>("/api/workspace/products", {
    search: query,
    registrationStatus: status,
  });
  const [selected, setSelected] = useState<string>();
  const [editing, setEditing] = useState<ProductRow | "new">();
  const product = list.items.find((item) => item.id === selected);
  const [registered, setRegistered] = useState<Product>();
  return (
    <>
      <PageHeading
        title={maker ? "Products" : "Product registrations"}
        description="Admin reviews product registrations. Paid batch submissions are reviewed separately before QR codes become available."
        action={
          maker ? (
            <button
              className="ad-button ad-primary"
              disabled={!approved}
              onClick={() => setEditing("new")}
            >
              ＋ Register product
            </button>
          ) : undefined
        }
      />
      {maker && !approved && (
        <div className="ad-notice">
          Your company must be approved by Admin before you can register or
          change products. Check Company & account for review feedback.
        </div>
      )}
      {registered && (
        <section
          className="ad-panel ad-padded"
          style={{ marginBottom: 24 }}
          role="status"
        >
          <h2>Product submitted for review</h2>
          <p>
            <strong>{registered.name}</strong> · {numberLabel}:{" "}
            {registered.regulatory}
          </p>
          <p className="ad-muted">
            Admin will review the registration details. Once verified, open QR
            batches, create a batch and click Next to review its fee and your
            wallet balance. You can then make payment or top up your wallet.
          </p>
          {onBatches && (
            <button className="ad-button" onClick={onBatches}>
              View batches
            </button>
          )}
        </section>
      )}
      <Notice error={list.error} />
      <div className="ad-panel">
        <ListToolbar
          search={search}
          onSearch={setSearch}
          onSubmit={() => {
            setQuery(search);
            if (search === query) void list.refresh();
          }}
          busy={list.busy}
        >
          <select
            aria-label="Product registration status"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="">All registrations</option>
            <option value="pending">Pending verification</option>
            <option value="approved">Verified</option>
            <option value="rejected">Rejected</option>
          </select>
        </ListToolbar>
        <div className="ad-table-scroll">
          <table className="ad-table">
            <thead>
              <tr>
                <th>Product</th>
                <th>Pack size</th>
                <th>{numberLabel}</th>
                <th>Registration</th>
                <th>Batches</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {list.items.map((item) => (
                <tr key={item.id}>
                  <td>
                    <strong>{item.name}</strong>
                    <small>{item.category}</small>
                  </td>
                  <td>
                    {item.sizeValue} {item.sizeUnit}
                    <small>{item.unit}</small>
                  </td>
                  <td>{item.regulatory}</td>
                  <td>
                    <Status value={item.registrationStatus || "pending"} />
                  </td>
                  <td>{item.batchCount}</td>
                  <td>
                    <button
                      className="ad-text-button"
                      onClick={() => setSelected(item.id)}
                    >
                      View product ↗
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!list.items.length && (
          <Empty
            title={list.busy ? "Loading products" : "No products registered"}
            text={
              maker
                ? "Register a product after company approval, then have its registration verified once."
                : "Product registrations assigned to your agency appear here."
            }
            icon="cube-outline"
          />
        )}
        {list.pagination}
      </div>
      {product && (
        <Modal
          title={product.name}
          subtitle="Product registration and declared information"
          onClose={() => setSelected(undefined)}
        >
          <div className="pw-editor">
            <ProductDetails product={product} />
          </div>
          <Info
            rows={[
              [numberLabel, product.regulatory],
              [
                "Registration",
                <Status value={product.registrationStatus || "pending"} />,
              ],
              ["Registration feedback", product.registrationReason],
              ["Pack description", product.unit],
              ["Batch records", product.batchCount],
            ]}
          />
          {user?.role === "admin" && (
            <ProductRegistrationReview
              product={product}
              onReviewed={async () => {
                setSelected(undefined);
                await list.refresh();
              }}
            />
          )}
          {maker && !product.batchCount && approved ? (
            <div className="ad-actions">
              <button
                className="ad-button ad-primary"
                onClick={() => {
                  setSelected(undefined);
                  setEditing(product);
                }}
              >
                Edit product details
              </button>
              <DeleteProduct
                product={product}
                done={async () => {
                  setSelected(undefined);
                  await list.refresh();
                }}
              />
            </div>
          ) : maker && product.batchCount > 0 ? (
            <div className="ad-help">
              Product details are locked once batch records exist. Register a
              new product version to preserve the verified product information.
            </div>
          ) : null}
          {maker &&
            !product.batchCount &&
            product.registrationStatus === "approved" && (
              <div className="ad-help">
                Editing verified product details requires a new registration
                check before creating batches.
              </div>
            )}
        </Modal>
      )}
      {editing && (
        <ProductEditor
          product={editing === "new" ? undefined : editing}
          close={() => setEditing(undefined)}
          done={async (saved) => {
            if (editing === "new") setRegistered(saved);
            setEditing(undefined);
            await list.refresh();
          }}
        />
      )}
    </>
  );
}
function DeleteProduct({
  product,
  done,
}: {
  product: Product;
  done: () => Promise<void>;
}) {
  const { request } = useStore();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <div>
      <Notice error={error} />
      {confirm ? (
        <div className="ad-actions">
          <span className="ad-muted">Delete this draft permanently?</span>
          <button
            className="ad-button"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await request(`/api/products/${product.id}`, "DELETE");
                await done();
              } catch (e) {
                setError((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            Confirm delete
          </button>
          <button
            className="ad-text-button"
            disabled={busy}
            onClick={() => setConfirm(false)}
          >
            Cancel
          </button>
        </div>
      ) : (
        <button className="ad-text-button" onClick={() => setConfirm(true)}>
          Delete draft
        </button>
      )}
    </div>
  );
}
function ProductEditor({
  product,
  close,
  done,
}: {
  product?: Product;
  close: () => void;
  done: (saved: Product) => Promise<void>;
}) {
  const { request, state, user } = useStore();
  const agency =
    state.manufacturers.find((item) => item.id === user?.id)?.agency ||
    "NAFDAC";
  const [form, setForm] = useState({
    name: product?.name || "",
    category: product?.category || "",
    unit: product?.unit || "",
    regulatory: product?.regulatory || "",
    description: product?.description || "",
    sizeValue: product?.sizeValue || "1",
    sizeUnit: product?.sizeUnit || "units",
    country: product?.country || "",
    allergens: product?.allergens || "",
    specialChemicals: product?.specialChemicals || "",
  });
  const [ingredients, setIngredients] = useState(product?.ingredients || []);
  const [pictures, setPictures] = useState<ReferencePicture[]>(
    (product?.referencePhotoIds || []).map((id, index) => ({
      id,
      uri: product?.referencePhotos?.[index] || "",
    })),
  );
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  function field(key: keyof typeof form, label: string, required = true) {
    return (
      <label>
        {label}
        <input
          required={required}
          maxLength={200}
          placeholder={key === "name" ? "e.g. Nestlé bottled water" : key === "category" ? "e.g. Bottled water, soft drinks or dairy products" : undefined}
          list={key === "category" ? "product-category-examples" : undefined}
          value={form[key]}
          onChange={(e) =>
            setForm((prev) => ({ ...prev, [key]: e.target.value }))
          }
        />
      </label>
    );
  }
  return (
    <Modal
      title={product ? "Edit product" : "Register a product"}
      subtitle="Product details and reference information"
      onClose={() => {
        if (!busy && !uploading) close();
      }}
    >
      <form
        className="ad-form"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError("");
          try {
            const saved = await request<Product>(
              `/api/products${product ? `/${product.id}` : ""}`,
              product ? "PATCH" : "POST",
              {
                ...form,
                ingredients,
                referencePhotoIds: pictures.map((item) => item.id),
              },
            );
            await done(saved);
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <section className="ad-help" style={{ display: "grid", gap: 10 }}>
          <h3 style={{ margin: 0 }}>Product registration</h3>
          <label htmlFor="product-regulatory-number">
            {agency} number <span aria-hidden="true">*</span>
          </label>
          <input
            id="product-regulatory-number"
            required
            maxLength={200}
            value={form.regulatory}
            placeholder={
              agency === "NAFDAC"
                ? "e.g. A4-0123"
                : "Enter the product’s certifying body number"
            }
            aria-describedby="registration-number-help"
            onChange={(e) =>
              setForm((prev) => ({ ...prev, regulatory: e.target.value }))
            }
          />
          <small id="registration-number-help">
            Use the number printed on the product label or its registration
            certificate. This is different from a production batch number. The
            registration is reviewed before you can create QR batches.
          </small>
        </section>
        <div className="ad-form-grid">
          {field("name", "Product name")}
          {field("category", "Product category")}
          <datalist id="product-category-examples">
            {["Bottled water", "Soft drinks", "Dairy products", "Packaged foods", "Medicines", "Cosmetics", "Household products"].map(category => <option key={category} value={category} />)}
          </datalist>
          {field("unit", "Pack description (e.g. one 50 cL bottle or 12 × 50 cL)")}
          <label>
            Size per unit
            <input
              required
              inputMode="decimal"
              pattern="[0-9]+([.][0-9]+)?"
              value={form.sizeValue}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, sizeValue: e.target.value }))
              }
            />
          </label>
          <label>
            Size unit
            <select
              value={form.sizeUnit}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, sizeUnit: e.target.value }))
              }
            >
              {["ml", "cl", "l", "g", "kg", "units"].map((unit) => (
                <option key={unit}>{unit}</option>
              ))}
            </select>
          </label>
          {field("country", "Country of manufacture", false)}
        </div>
        <label>
          Description
          <textarea
            maxLength={5000}
            placeholder="e.g. A 50 cL bottle of Nestlé drinking water. Describe the product and its intended use."
            value={form.description}
            onChange={(e) =>
              setForm((prev) => ({ ...prev, description: e.target.value }))
            }
          />
        </label>
        <div className="ad-section">
          <h3>Ingredients & quantities</h3>
          <p className="ad-muted">Add ingredients one at a time in the order shown on the label. These details appear when customers look up the product.</p>
          <div className="ad-form">
            {ingredients.map((item, index) => (
              <div className="pw-ingredient" key={index}>
                {(["name", "quantity", "unit"] as const).map((key) => (
                  <label key={key}>
                    {key === "name"
                      ? "Ingredient"
                      : key === "quantity"
                        ? "Quantity"
                        : "Unit"}
                    <input
                      required
                      value={item[key]}
                      inputMode={key === "quantity" ? "decimal" : undefined}
                      onChange={(e) =>
                        setIngredients((prev) =>
                          prev.map((row, i) =>
                            i === index
                              ? { ...row, [key]: e.target.value }
                              : row,
                          ),
                        )
                      }
                    />
                  </label>
                ))}
                <button
                  type="button"
                  className="ad-button"
                  aria-label={`Remove ingredient ${index + 1}`}
                  onClick={() =>
                    setIngredients((prev) => prev.filter((_, i) => i !== index))
                  }
                >
                  Remove
                </button>
              </div>
            ))}
            <button
              type="button"
              className="ad-button"
              disabled={ingredients.length >= 100}
              onClick={() =>
                setIngredients((prev) => [
                  ...prev,
                  { name: "", quantity: "", unit: "" },
                ])
              }
            >
              ＋ Add ingredient
            </button>
          </div>
        </div>
        <div className="ad-form-grid">
          <label>
            Declared allergens
            <textarea
              maxLength={2000}
              value={form.allergens}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, allergens: e.target.value }))
              }
            />
          </label>
          <label>
            Special chemicals
            <textarea
              maxLength={2000}
              value={form.specialChemicals}
              onChange={(e) =>
                setForm((prev) => ({
                  ...prev,
                  specialChemicals: e.target.value,
                }))
              }
            />
          </label>
        </div>
        <h3>Reference product pictures</h3>
        <div className="pw-editor">
          <ReferencePictures
            value={pictures}
            onChange={setPictures}
            onBusy={setUploading}
          />
        </div>
        <Notice error={error} />
        <div className="ad-form-footer">
          <button
            type="button"
            className="ad-button"
            disabled={busy || uploading}
            onClick={close}
          >
            Cancel
          </button>
          <button className="ad-button ad-primary" disabled={busy || uploading}>
            {busy
              ? "Saving product…"
              : uploading
                ? "Uploading pictures…"
                : product
                  ? "Save product"
                  : "Register product"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

type BatchRow = Batch & { product: Product; companyName: string };
export function PartnerBatches({ onWallet }: { onWallet: () => void }) {
  const { state, user, request } = useStore();
  const maker = user!.role === "manufacturer";
  const approved =
    state.manufacturers.find((item) => item.id === user!.id)?.status ===
    "approved";
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const list = useAdminList<BatchRow>("/api/workspace/batches", {
    search: query,
    status,
  });
  const [selected, setSelected] = useState<string>();
  const batch = list.items.find((item) => item.id === selected);
  const [creating, setCreating] = useState(false);
  const [draftRevision, setDraftRevision] = useState(0);
  const [editorDraft, setEditorDraft] = useState<EditorDraft>();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <>
      <PageHeading
        title="Batches"
        description={
          maker
            ? "Create or resume a batch, then review payment in the next step."
            : "Inspect submitted product batches and review their QR codes."
        }
        action={
          maker ? (
            <button
              className="ad-button ad-primary"
              disabled={!approved}
              onClick={() => {
                setEditorDraft(undefined);
                setCreating(true);
              }}
            >
              ＋ Create batch
            </button>
          ) : undefined
        }
      />
      {maker && !approved && (
        <div className="ad-notice">
          Company approval is required before creating a QR batch.
        </div>
      )}
      {maker && (
        <BatchDraftList
          revision={draftRevision}
          onResume={(draft) => {
            setEditorDraft(draft);
            setCreating(true);
          }}
        />
      )}
      <Notice error={list.error} />
      <div className="ad-panel">
        <ListToolbar
          search={search}
          onSearch={setSearch}
          busy={list.busy}
          onSubmit={() => {
            setQuery(search);
            if (search === query) void list.refresh();
          }}
        >
          <select
            aria-label="Batch eligibility status"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="">All eligibility states</option>
            {["pending", "approved", "rejected"].map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </ListToolbar>
        <div className="ad-table-scroll">
          <table className="ad-table">
            <thead>
              <tr>
                <th>Product / batch</th>
                {!maker && <th>Manufacturer</th>}
                <th>Codes</th>
                <th>Expiry</th>
                <th>Eligibility</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {list.items.map((item) => (
                <tr key={item.id}>
                  <td>
                    <strong>{item.product.name}</strong>
                    <small>{item.number}</small>
                    {(maker || user?.role === "admin") &&
                      !!item.cartonCount && (
                        <small>
                          {item.cartonCount.toLocaleString()} cartons ·{" "}
                          {(item.unitCount || 0).toLocaleString()} units
                        </small>
                      )}
                    {item.status === "recalled" && <Status value="recalled" />}
                  </td>
                  {!maker && <td>{item.companyName}</td>}
                  <td>{item.qrCount?.toLocaleString()}</td>
                  <td>{date(item.expires)}</td>
                  <td>
                    <Status
                      value={
                        item.submissionStatus === "draft"
                          ? "draft"
                          : maker &&
                              item.approvalStatus === "approved" &&
                              item.activationFeeKobo > 0 &&
                              !item.paidAt
                            ? "payment_pending"
                            : item.approvalStatus
                      }
                    />
                  </td>
                  <td>
                    <button
                      className="ad-text-button"
                      onClick={() => {
                        setSelected(item.id);
                        setConfirm(false);
                        setError("");
                      }}
                    >
                      {maker &&
                      (item.submissionStatus === "draft" ||
                        (item.activationFeeKobo > 0 && !item.paidAt))
                        ? "Continue to payment"
                        : "View batch"}{" "}
                      ↗
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!list.items.length && (
          <Empty
            title={list.busy ? "Loading batches" : "No batches in this view"}
            text={
              maker
                ? "Register a product and submit its first QR batch."
                : "Manufacturer batches appear here for oversight."
            }
            icon="qr-code-outline"
          />
        )}
        {list.pagination}
      </div>
      {creating && (
        <BatchEditor
          key={editorDraft?.id || "new"}
          initial={editorDraft}
          onWallet={onWallet}
          close={() => {
            setCreating(false);
            setDraftRevision((v) => v + 1);
            void list.refresh();
          }}
        />
      )}
      {batch && (
        <Modal
          title={batch.number}
          subtitle={batch.product.name}
          onClose={() => {
            if (!busy) setSelected(undefined);
          }}
        >
          {user?.role === "admin" && (
            <AdminBatchDecision
              batch={batch}
              onReviewed={async () => {
                setSelected(undefined);
                await list.refresh();
              }}
            />
          )}
          {maker ? (
            <>
              <Info
                rows={[
                  ["Eligibility", <Status value={batch.approvalStatus} />],
                  ["Batch status", <Status value={batch.status} />],
                  ["Product codes", batch.qrCount],
                  ["Manufactured", date(batch.manufactured)],
                  ["Expires", date(batch.expires)],
                  ["Eligibility notes", batch.reviewReason],
                ]}
              />
              <div className="pw-editor">
                <ProductDetails product={batch.product} />
                <BatchPayment
                  batch={batch}
                  onWallet={onWallet}
                  onUpdated={list.refresh}
                />
              </div>
              {batch.submissionStatus === "draft" && !batch.paidAt && (
                <button
                  className="ad-text-button"
                  disabled={busy}
                  onClick={async () => {
                    if (
                      !window.confirm(
                        "Delete this unpaid batch draft and its QR codes?",
                      )
                    )
                      return;
                    setBusy(true);
                    setError("");
                    try {
                      await request(
                        `/api/manufacturer/batches/${batch.id}/draft`,
                        "DELETE",
                      );
                      setSelected(undefined);
                      await list.refresh();
                    } catch (e) {
                      setError((e as Error).message);
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  Delete draft
                </button>
              )}
              <BatchCodes batch={batch} />
              <Notice error={error} />
              <div className="ad-help">
                {confirm ? (
                  <>
                    <p>
                      {batch.status === "active"
                        ? "Recall this batch? Its QR codes will no longer verify as genuine."
                        : "Reactivate this batch? Product registration, expiry and activation requirements will still apply."}
                    </p>
                    <div className="ad-actions" style={{ marginTop: 12 }}>
                      <button
                        className="ad-button ad-primary"
                        disabled={busy}
                        onClick={async () => {
                          setBusy(true);
                          setError("");
                          try {
                            await request(`/api/batches/${batch.id}`, "PATCH", {
                              status:
                                batch.status === "active"
                                  ? "recalled"
                                  : "active",
                            });
                            setConfirm(false);
                            await list.refresh();
                          } catch (e) {
                            setError((e as Error).message);
                          } finally {
                            setBusy(false);
                          }
                        }}
                      >
                        Confirm{" "}
                        {batch.status === "active" ? "recall" : "reactivation"}
                      </button>
                      <button
                        className="ad-button"
                        disabled={busy}
                        onClick={() => setConfirm(false)}
                      >
                        Cancel
                      </button>
                    </div>
                  </>
                ) : (
                  <button
                    className="ad-text-button"
                    onClick={() => setConfirm(true)}
                  >
                    {batch.status === "active"
                      ? "Recall batch"
                      : "Reactivate batch"}
                  </button>
                )}
              </div>
            </>
          ) : (
            <div className="pw-editor">
              <BatchReview
                batch={batch}
                productOverride={batch.product}
                companyName={batch.companyName}
                onReviewed={async () => {
                  setSelected(undefined);
                  await list.refresh();
                }}
              />
            </div>
          )}
        </Modal>
      )}
    </>
  );
}
function BatchEditor({
  initial,
  close,
  onWallet,
}: {
  initial?: EditorDraft;
  close: () => void;
  onWallet: () => void;
}) {
  const { request, state, user } = useStore();
  const [search, setSearch] = useState(initial?.data.search || "");
  const products = useAdminList<ProductRow>("/api/workspace/products", {
    search,
    registrationStatus: "approved",
  });
  const [product, setProduct] = useState<ProductRow | undefined>(
    initial?.data.product,
  );
  const [codeLevel, setCodeLevel] = useState<"batch" | "carton" | "unit">(
    initial?.data.codeLevel || "batch",
  );
  const [codeType, setCodeType] = useState<"qr" | "barcode">(
    initial?.data.codeType || "qr",
  );
  const [codeFormat, setCodeFormat] = useState(
    initial?.data.codeFormat || "code128",
  );
  const [uploadingQr, setUploadingQr] = useState(false);
  const [source, setSource] = useState(initial?.data.source || "upload");
  const [existingCodes, setExistingCodes] = useState<string[]>(
    initial?.data.existingCodes || [],
  );
  const [imported, setImported] = useState<ImportedQr[]>(
    initial?.data.imported || [],
  );
  const [form, setForm] = useState({
    number: "",
    quantity: "1",
    manufactured: "",
    expires: "",
    cartonCount: "1",
    unitsPerCarton: "1",
    ...initial?.data.form,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [draftId] = useState(() => initial?.id || crypto.randomUUID());
  const [rawCodes, setRawCodes] = useState(initial?.data.rawCodes || "");
  const [paymentBatch, setPaymentBatch] = useState<Batch>();
  const autosave = useBatchDraft(draftId, {
    product,
    codeLevel,
    codeType,
    codeFormat,
    form,
    source,
    imported,
    existingCodes,
    rawCodes,
    search,
  });
  if (paymentBatch)
    return (
      <Modal
        title="Batch payment"
        subtitle="Step 2 of 2 · Review and pay"
        onClose={close}
      >
        <div className="ad-help" style={{ marginBottom: 20 }}>
          <strong>{product?.name}</strong>
          <p>
            {paymentBatch.number} · {paymentBatch.quantity} codes ·{" "}
            {paymentBatch.cartonCount} cartons · {paymentBatch.unitCount} units
          </p>
        </div>
        <div className="pw-editor">
          <BatchPayment
            batch={paymentBatch}
            onWallet={() => {
              close();
              onWallet();
            }}
            onUpdated={async () => {}}
          />
        </div>
        <button
          className="ad-text-button"
          style={{ marginTop: 20 }}
          onClick={close}
        >
          Back to QR batches
        </button>
      </Modal>
    );
  const issued = state.issuedBatches.filter(
    (item) => item.manufacturerId === user!.id,
  );
  return (
    <Modal
      title="Create batch"
      subtitle="Step 1 of 2 · Batch details"
      onClose={() => {
        if (!busy && !uploadingQr) {
          if (autosave.hasContent) void autosave.save().catch(() => {});
          close();
        }
      }}
    >
      <p className="ad-muted" role="status">
        {autosave.status}
      </p>
      <form
        className="ad-form"
        onSubmit={async (e) => {
          e.preventDefault();
          setError("");
          if (!product) {
            setError("Choose a product with verified registration.");
            return;
          }
          if (source === "upload" && !imported.length) {
            setError("Import at least one readable QR code or barcode.");
            return;
          }
          if (source === "values" && !existingCodes.length) {
            setError("Paste valid QR values or import a TXT/CSV list first.");
            return;
          }
          setBusy(true);
          try {
            await autosave.save();
            const saved = await request<Batch>("/api/batches", "POST", {
              draftId,
              productId: product.id,
              number: form.number,
              quantity:
                source === "upload"
                  ? imported.length
                  : source === "values"
                    ? existingCodes.length
                    : Number(form.quantity),
              manufactured: form.manufactured,
              expires: form.expires,
              codeLevel,
              cartonCount: Number(form.cartonCount),
              unitsPerCarton: Number(form.unitsPerCarton),
              type: codeType,
              format: codeType === "qr" ? "qrcode" : codeFormat,
              ...(source === "values" ? { existingCodes } : {}),
              ...(source === "upload"
                ? {
                    codes: imported.map((item) => ({
                      value: item.value,
                      type: item.type || "qr",
                      format: item.format || "qrcode",
                      reference: item.reference,
                    })),
                  }
                : {}),
            });
            autosave.finish();
            setPaymentBatch(saved);
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <fieldset
          disabled={busy}
          style={{
            border: 0,
            padding: 0,
            margin: 0,
            minWidth: 0,
            display: "grid",
            gap: 20,
          }}
        >
          <label>
            Find a verified product
            <input
              type="search"
              placeholder="Search product name…"
              maxLength={100}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
          <Notice error={products.error} />
          <label>
            Product
            <select
              required
              value={product?.id || ""}
              onChange={(e) =>
                setProduct(
                  products.items.find((item) => item.id === e.target.value),
                )
              }
            >
              <option value="">Choose a product</option>
              {product &&
                !products.items.some((item) => item.id === product.id) && (
                  <option value={product.id}>{product.name}</option>
                )}
              {products.items.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name} · {item.unit}
                </option>
              ))}
            </select>
          </label>
          {products.pagination}
          <div className="ad-form-grid">
            <label>
              Production batch number
              <input
                required
                maxLength={200}
                value={form.number}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, number: e.target.value }))
                }
                list="issued-batch-numbers"
              />
              <datalist id="issued-batch-numbers">
                {issued.map((item) => (
                  <option key={item.id} value={item.number} />
                ))}
              </datalist>
            </label>
            <label>
              Code level
              <select
                value={codeLevel}
                onChange={(e) =>
                  setCodeLevel(e.target.value as "batch" | "carton" | "unit")
                }
              >
                <option value="batch">Shared across this batch</option>
                <option value="carton">One code per carton</option>
                {codeLevel === "unit" && (
                  <option value="unit">Legacy item-level coding</option>
                )}
              </select>
            </label>
            <label>
              Number of cartons
              <input
                required
                type="number"
                min={1}
                step={1}
                value={form.cartonCount}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, cartonCount: e.target.value }))
                }
              />
            </label>
            <label>
              Units per carton
              <input
                required
                type="number"
                min={1}
                step={1}
                value={form.unitsPerCarton}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    unitsPerCarton: e.target.value,
                  }))
                }
              />
            </label>
            <label>
              Code type for pasted or generated values
              <select
                value={codeType}
                onChange={(e) =>
                  setCodeType(e.target.value as "qr" | "barcode")
                }
              >
                <option value="qr">QR code</option>
                <option value="barcode">Barcode</option>
              </select>
            </label>
            {codeType === "barcode" && (
              <label>
                Barcode format
                <select
                  value={codeFormat}
                  onChange={(e) => setCodeFormat(e.target.value)}
                >
                  <option value="code128">
                    Code 128 (generated batch/carton codes)
                  </option>
                  {source !== "generate" && (
                    <>
                      <option value="ean13">EAN-13</option>
                      <option value="ean8">EAN-8</option>
                      <option value="upca">UPC-A</option>
                      <option value="upce">UPC-E</option>
                      <option value="code39">Code 39</option>
                      <option value="datamatrix">Data Matrix</option>
                    </>
                  )}
                </select>
              </label>
            )}
            <label>
              Code source
              <select
                value={source}
                disabled={busy || uploadingQr}
                onChange={(e) => {
                  setSource(e.target.value);
                  if (e.target.value === "generate") setCodeFormat("code128");
                  setImported([]);
                  setExistingCodes([]);
                  setRawCodes("");
                }}
              >
                <option value="upload">
                  Import QR / barcode images already on packaging
                </option>
                <option value="values">
                  Paste / import existing code values
                </option>
                <option value="generate">
                  Generate new batch / carton codes
                </option>
              </select>
            </label>
            <label>
              Manufacture date
              <input
                type="date"
                required
                value={form.manufactured}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, manufactured: e.target.value }))
                }
              />
            </label>
            <label>
              Expiry date
              <input
                type="date"
                required
                min={form.manufactured || undefined}
                value={form.expires}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, expires: e.target.value }))
                }
              />
            </label>
            {source === "generate" && codeLevel === "unit" && (
              <label>
                Number of QR codes
                <input
                  type="number"
                  required
                  min={1}
                  max={100000}
                  value={form.quantity}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, quantity: e.target.value }))
                  }
                />
              </label>
            )}
          </div>
          {source === "upload" && (
            <div className="pw-editor">
              <QrImport
                key={source}
                initialCodes={imported}
                onCodes={setImported}
                onBusy={setUploadingQr}
              />
              <p className="ad-muted">
                {imported.length} decoded codes saved with this draft.
              </p>
              {imported.slice(0, 5).map((item) => (
                <p
                  key={item.value}
                  className="ad-muted"
                  style={{ overflowWrap: "anywhere" }}
                >
                  {item.value}
                </p>
              ))}
            </div>
          )}
          {source === "values" && (
            <ExistingQrCodes
              initialRaw={rawCodes || existingCodes.join("\n")}
              onRawChange={setRawCodes}
              onCodes={setExistingCodes}
              onBusy={setUploadingQr}
            />
          )}
          {source !== "generate" && (
            <div className="ad-help">
              Keep the codes already printed on your packaging. Verysure
              registers their existing values; you do not need to reprint or
              replace them.
            </div>
          )}
          <div className="ad-help">
            {codeLevel === "batch"
              ? "One generated code represents this entire production batch and can appear on all its cartons and units."
              : "One generated code represents each carton; the products inside do not need individual codes."}{" "}
            Tracking: {Number(form.cartonCount || 0).toLocaleString()} cartons ·{" "}
            {(
              Number(form.cartonCount || 0) * Number(form.unitsPerCarton || 0)
            ).toLocaleString()}{" "}
            units.
          </div>
          <Notice error={error} />
          <div className="ad-form-footer">
            <button
              type="button"
              className="ad-button"
              disabled={busy || uploadingQr}
              onClick={async () => {
                if (autosave.hasContent) {
                  try {
                    await autosave.save();
                  } catch (e) {
                    setError((e as Error).message);
                    return;
                  }
                }
                close();
              }}
            >
              Save and close
            </button>
            <button
              className="ad-button ad-primary"
              disabled={
                busy ||
                uploadingQr ||
                !product ||
                (source === "upload" && !imported.length) ||
                (source === "values" && !existingCodes.length)
              }
            >
              {busy
                ? "Saving draft…"
                : uploadingQr
                  ? "Uploading QR images…"
                  : "Next"}
            </button>
          </div>
        </fieldset>
      </form>
    </Modal>
  );
}

function BatchCodes({ batch }: { batch: Batch }) {
  return <PartnerCodes batchId={batch.id} embedded />;
}
export function PartnerCodes({
  batchId,
  embedded = false,
}: {
  batchId?: string;
  embedded?: boolean;
}) {
  const { request, state, user } = useStore();
  const [codes, setCodes] = useState<Code[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [cursor, setCursor] = useState<string>();
  const [history, setHistory] = useState<(string | undefined)[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<Code>();
  const [confirm, setConfirm] = useState(false);
  const approved =
    state.manufacturers.find((item) => item.id === user!.id)?.status ===
    "approved";
  async function load(target?: string, direction = "reset") {
    setBusy(true);
    setError("");
    try {
      const params = new URLSearchParams();
      if (batchId) params.set("batchId", batchId);
      if (target) params.set("cursor", target);
      const result = await api<{ items: Code[]; nextCursor: string | null }>(
        `/api/manufacturer/codes?${params}`,
      );
      setCodes(result.items);
      setNext(result.nextCursor);
      setCursor(target);
      if (direction === "next") setHistory((prev) => [...prev, cursor]);
      else if (direction === "previous")
        setHistory((prev) => prev.slice(0, -1));
      else if (direction === "reset") setHistory([]);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  React.useEffect(() => {
    if (approved) void load();
  }, [batchId, approved]);
  return (
    <>
      {!embedded && (
        <PageHeading
          title="Product codes"
          description="Inspect your registered QR and barcode values and control individual codes. Product registration, expiry and activation rules still apply."
          action={
            <button
              className="ad-button"
              disabled={busy || !approved}
              onClick={() => load()}
            >
              Refresh codes
            </button>
          }
        />
      )}
      <Notice error={error} />
      {!approved && (
        <div className="ad-notice">
          QR codes become available after company approval and batch creation.
        </div>
      )}
      <div className="ad-panel">
        <div className="ad-panel-heading">
          <div>
            <h2>{embedded ? "Batch QR codes" : "Registered codes"}</h2>
            <p>Page {history.length + 1} · up to 100 codes per page</p>
          </div>
        </div>
        <div className="ad-table-scroll">
          <table className="ad-table">
            <thead>
              <tr>
                <th>Code value</th>
                <th>Code access</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {codes.map((code) => (
                <tr key={code.value}>
                  <td>
                    <span className="ad-code">{code.value}</span>
                  </td>
                  <td>
                    <Status value={code.blocked ? "blocked" : "active"} />
                  </td>
                  <td>
                    <button
                      className="ad-text-button"
                      onClick={() => {
                        setSelected(code);
                        setConfirm(false);
                      }}
                    >
                      View code ↗
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!codes.length && (
          <Empty
            title={busy ? "Loading codes" : "No QR codes yet"}
            text="Generated and imported QR codes appear after batch submission."
            icon="qr-code-outline"
          />
        )}
        <div className="ad-pagination">
          <span>{codes.length} codes on this page</span>
          <div>
            <button
              className="ad-button"
              disabled={busy || !history.length}
              onClick={() => load(history[history.length - 1], "previous")}
            >
              ← Previous
            </button>
            <button
              className="ad-button"
              disabled={busy || !next}
              onClick={() => {
                if (next) void load(next, "next");
              }}
            >
              Next →
            </button>
          </div>
        </div>
      </div>
      {!!codes.length && (
        <div className="pw-editor">
          <p className="ad-muted">
            Export includes the {codes.length} codes on this page. Use Next to
            access more codes.
          </p>
          <QrExport
            values={codes.map((code) => code.value)}
            batch={batchId || "verysure-page"}
          />
        </div>
      )}
      {selected && (
        <div className="ad-panel ad-padded">
          <h3>Code preview</h3>
          <div className="pw-editor" style={{ marginTop: 16 }}>
            <QrImage
              value={selected.value}
              photo={selected.photo}
              type={selected.type}
              format={selected.format}
            />
          </div>
          <p className="ad-code" style={{ marginBlock: 15 }}>
            {selected.value}
          </p>
          <button
            className="ad-button"
            disabled={busy}
            style={{ marginBottom: 14 }}
            onClick={async () => {
              setBusy(true);
              setError("");
              try {
                const uri =
                  selected.type === "barcode"
                    ? (
                        await api<{ dataUrl: string }>(
                          `/api/manufacturer/code-render?value=${encodeURIComponent(selected.value)}`,
                        )
                      ).dataUrl
                    : await QRCode.toDataURL(selected.value, {
                        width: 1000,
                        margin: 4,
                        errorCorrectionLevel: "M",
                      });
                const link = document.createElement("a");
                link.href = uri;
                link.download = "verysure-product-code.png";
                link.click();
              } catch {
                setError("The QR image could not be generated. Try again.");
              } finally {
                setBusy(false);
              }
            }}
          >
            Download code as PNG ↗
          </button>
          <div className="ad-help">
            {confirm ? (
              <>
                <p>
                  {selected.blocked
                    ? "Unblock this QR code? Batch rules will still apply."
                    : "Block this QR code? It will no longer verify as genuine."}
                </p>
                <div className="ad-actions" style={{ marginTop: 10 }}>
                  <button
                    className="ad-button ad-primary"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      setError("");
                      try {
                        await request(
                          `/api/codes/${encodeURIComponent(selected.value)}`,
                          "PATCH",
                          { blocked: !selected.blocked },
                        );
                        setSelected(undefined);
                        setConfirm(false);
                        await load(cursor, "stay");
                      } catch (e) {
                        setError((e as Error).message);
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    Confirm {selected.blocked ? "unblock" : "block"}
                  </button>
                  <button
                    className="ad-button"
                    disabled={busy}
                    onClick={() => setConfirm(false)}
                  >
                    Cancel
                  </button>
                </div>
              </>
            ) : (
              <div className="ad-actions">
                <button className="ad-button" onClick={() => setConfirm(true)}>
                  {selected.blocked ? "Unblock code" : "Block code"}
                </button>
                <button
                  className="ad-text-button"
                  onClick={() => setSelected(undefined)}
                >
                  Close preview
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}

type Enquiry = {
  id: string;
  subject: string;
  body: string;
  reply?: string;
  createdAt: string;
  user: { name: string };
};
export function PartnerInbox() {
  const { request } = useStore();
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("unanswered");
  const list = useAdminList<Enquiry>("/api/manufacturer/messages", {
    search: query,
    status,
  });
  const [selected, setSelected] = useState<Enquiry>();
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  return (
    <>
      <PageHeading
        title="Customer inbox"
        description="Reply to enquiries sent to your company from the mobile app. Replies appear in the customer's messages and notifications."
      />
      <Notice error={list.error} success={success} />
      <div className="ad-panel">
        <ListToolbar
          search={search}
          onSearch={setSearch}
          busy={list.busy}
          onSubmit={() => {
            setQuery(search);
            if (search === query) void list.refresh();
          }}
        >
          <select
            aria-label="Enquiry reply status"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="">All enquiries</option>
            <option value="unanswered">Awaiting reply</option>
            <option value="replied">Replied</option>
          </select>
        </ListToolbar>
        <div className="ad-table-scroll">
          <table className="ad-table">
            <thead>
              <tr>
                <th>Subject</th>
                <th>From</th>
                <th>Received</th>
                <th>Reply</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {list.items.map((item) => (
                <tr key={item.id}>
                  <td>
                    <strong>{item.subject}</strong>
                  </td>
                  <td>{item.user.name}</td>
                  <td>{date(item.createdAt)}</td>
                  <td>
                    <Status value={item.reply ? "replied" : "pending"} />
                  </td>
                  <td>
                    <button
                      className="ad-text-button"
                      onClick={() => {
                        setSelected(item);
                        setReply(item.reply || "");
                        setError("");
                      }}
                    >
                      Open enquiry ↗
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!list.items.length && (
          <Empty
            title={
              list.busy ? "Loading enquiries" : "No enquiries in this view"
            }
            text="Messages sent to your company appear here."
            icon="chatbubbles-outline"
          />
        )}
        {list.pagination}
      </div>
      {selected && (
        <Modal
          title={selected.subject}
          subtitle={`From ${selected.user.name} · ${date(selected.createdAt)}`}
          onClose={() => {
            if (!busy) setSelected(undefined);
          }}
        >
          <h3>Customer's message</h3>
          <p className="ad-description">{selected.body}</p>
          <form
            className="ad-form ad-section"
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              setError("");
              try {
                await request(`/api/messages/${selected.id}/reply`, "POST", {
                  reply,
                });
                setSelected(undefined);
                setSuccess("Reply sent. The customer has been notified.");
                await list.refresh();
              } catch (e) {
                setError((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            <label>
              Your reply
              <textarea
                required
                maxLength={5000}
                value={reply}
                onChange={(e) => setReply(e.target.value)}
              />
            </label>
            <Notice error={error} />
            <button
              className="ad-button ad-primary"
              disabled={busy || !reply.trim()}
            >
              {busy
                ? "Sending reply…"
                : selected.reply
                  ? "Update reply"
                  : "Send reply"}
            </button>
          </form>
        </Modal>
      )}
    </>
  );
}
