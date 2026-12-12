import React, { useState } from "react";
import QRCode from "qrcode";
import { useStore } from "../store";
import { api } from "../api";
import {
  money,
  type Manufacturer,
  type Product,
  type Batch,
  type Code,
} from "../domain";
import { ReferencePictures, type ReferencePicture } from "../ReferencePictures";
import { ReportPhoto } from "../ReportPhoto";
import { ProductDetails } from "../ProductDetails";
import { BatchReview } from "../BatchReview";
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
  const { request } = useStore();
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("pending");
  const list = useAdminList<Company>("/api/monitor/manufacturers", {
    search: query,
    status,
  });
  const [selected, setSelected] = useState<string>();
  const company = list.items.find((item) => item.id === selected);
  const [reason, setReason] = useState("");
  const [decision, setDecision] = useState<"approved" | "rejected">();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  return (
    <>
      <PageHeading
        title="Company applications"
        description="Inspect company registrations and supporting documents. Approving a company unlocks product registration; QR batches require a separate review."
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
                      {item.status === "pending"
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
              ["Approval number", company.approval],
            ]}
          />
          {!!company.reason && (
            <div className="ad-notice">Previous feedback: {company.reason}</div>
          )}
          <h3>Supporting documents</h3>
          {company.documents?.length ? (
            company.documents.map((uri, index) => (
              <ReportPhoto
                key={index}
                uri={uri}
                product={`${company.name} registration document`}
                onRefresh={list.refresh}
              />
            ))
          ) : (
            <p className="ad-muted">
              No supporting documents were attached. Ask the manufacturer to
              update its application if evidence is required.
            </p>
          )}
          {company.status === "pending" && (
            <div className="ad-form ad-section">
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
                      ? "Approve this company and issue its regulatory approval number?"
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
                            `/api/monitor/manufacturers/${company.id}/review`,
                            "POST",
                            {
                              status: decision,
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
          {company.status === "approved" && (
            <div className="ad-section">
              <h3>Official batch number</h3>
              <p className="ad-muted">
                Issue a number for the manufacturer to use on a production
                batch. This does not approve its QR codes.
              </p>
              <Notice error={error} />
              <button
                className="ad-button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  setError("");
                  try {
                    await request("/api/monitor/issue-batch", "POST", {
                      manufacturerId: company.id,
                    });
                    setSuccess(`A batch number was issued to ${company.name}.`);
                    setSelected(undefined);
                  } catch (e) {
                    setError((e as Error).message);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                Issue official batch number
              </button>
            </div>
          )}
        </Modal>
      )}
    </>
  );
}

type ProductRow = Product & { batchCount: number };
export function PartnerProducts() {
  const { state, user } = useStore();
  const approved =
    state.manufacturers.find((item) => item.id === user!.id)?.status ===
    "approved";
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const list = useAdminList<ProductRow>("/api/workspace/products", {
    search: query,
  });
  const [selected, setSelected] = useState<string>();
  const [editing, setEditing] = useState<ProductRow | "new">();
  const product = list.items.find((item) => item.id === selected);
  return (
    <>
      <PageHeading
        title="Products"
        description="Maintain accurate product details, ingredients and reference pictures before submitting QR batches."
        action={
          <button
            className="ad-button ad-primary"
            disabled={!approved}
            onClick={() => setEditing("new")}
          >
            ＋ Register product
          </button>
        }
      />
      {!approved && (
        <div className="ad-notice">
          Your company must be approved by the certifying body before you can
          register or change products. Check Company & account for review
          feedback.
        </div>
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
        />
        <div className="ad-table-scroll">
          <table className="ad-table">
            <thead>
              <tr>
                <th>Product</th>
                <th>Pack size</th>
                <th>Regulatory number</th>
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
            text="Add your first product after your company has been approved."
            icon="cube-outline"
          />
        )}
        {list.pagination}
      </div>
      {product && (
        <Modal
          title={product.name}
          subtitle="Registered product information"
          onClose={() => setSelected(undefined)}
        >
          <div className="pw-editor">
            <ProductDetails product={product} />
          </div>
          <Info
            rows={[
              ["Regulatory number", product.regulatory],
              ["Pack description", product.unit],
              ["Batch records", product.batchCount],
            ]}
          />
          {!product.batchCount && approved ? (
            <div className="ad-actions">
              <button
                className="ad-button ad-primary"
                onClick={() => {
                  setSelected(undefined);
                  setEditing(product);
                }}
              >
                Edit draft product
              </button>
              <DeleteProduct
                product={product}
                done={async () => {
                  setSelected(undefined);
                  await list.refresh();
                }}
              />
            </div>
          ) : (
            <div className="ad-help">
              Product details are locked once batch records exist. Register a
              new product version to preserve the information the certifying
              body reviewed.
            </div>
          )}
        </Modal>
      )}
      {editing && (
        <ProductEditor
          product={editing === "new" ? undefined : editing}
          close={() => setEditing(undefined)}
          done={async () => {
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
  done: () => Promise<void>;
}) {
  const { request } = useStore();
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
            await request(
              `/api/products${product ? `/${product.id}` : ""}`,
              product ? "PATCH" : "POST",
              {
                ...form,
                ingredients,
                referencePhotoIds: pictures.map((item) => item.id),
              },
            );
            await done();
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="ad-form-grid">
          {field("name", "Product name")}
          {field("category", "Category")}
          {field("unit", "Pack description (e.g. 12 × 50 cl)")}
          {field("regulatory", "Product regulatory number")}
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
            value={form.description}
            onChange={(e) =>
              setForm((prev) => ({ ...prev, description: e.target.value }))
            }
          />
        </label>
        <div className="ad-section">
          <h3>Ingredients & quantities</h3>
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
  const [status, setStatus] = useState(maker ? "" : "pending");
  const list = useAdminList<BatchRow>("/api/workspace/batches", {
    search: query,
    status,
  });
  const [selected, setSelected] = useState<string>();
  const batch = list.items.find((item) => item.id === selected);
  const [creating, setCreating] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <>
      <PageHeading
        title={maker ? "QR batches" : "QR batch reviews"}
        description={
          maker
            ? "Generate new codes or import existing QR images. Every batch is sent to the certifying body for a separate decision."
            : "Inspect complete product and batch records, view QR codes and record your approval decision."
        }
        action={
          maker ? (
            <button
              className="ad-button ad-primary"
              disabled={!approved}
              onClick={() => setCreating(true)}
            >
              ＋ Create QR batch
            </button>
          ) : undefined
        }
      />
      {maker && !approved && (
        <div className="ad-notice">
          the certifying body company approval is required before creating a QR
          batch.
        </div>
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
            aria-label="Batch approval status"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="">All decisions</option>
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
                <th>QR codes</th>
                <th>Expiry</th>
                <th>Approval</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {list.items.map((item) => (
                <tr key={item.id}>
                  <td>
                    <strong>{item.product.name}</strong>
                    <small>{item.number}</small>
                    {item.status === "recalled" && <Status value="recalled" />}
                  </td>
                  {!maker && <td>{item.companyName}</td>}
                  <td>{item.qrCount?.toLocaleString()}</td>
                  <td>{date(item.expires)}</td>
                  <td>
                    <Status value={item.approvalStatus} />
                    {maker &&
                      item.approvalStatus === "approved" &&
                      item.activationFeeKobo > 0 &&
                      !item.paidAt && <small>Awaiting activation</small>}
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
                      {!maker && item.approvalStatus === "pending"
                        ? "Review batch"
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
                : "Manufacturer batch submissions appear here for review."
            }
            icon="qr-code-outline"
          />
        )}
        {list.pagination}
      </div>
      {creating && (
        <BatchEditor
          close={() => setCreating(false)}
          done={async () => {
            setCreating(false);
            await list.refresh();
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
          {maker ? (
            <>
              <Info
                rows={[
                  ["Approval", <Status value={batch.approvalStatus} />],
                  ["Batch status", <Status value={batch.status} />],
                  ["QR codes", batch.qrCount],
                  ["Manufactured", date(batch.manufactured)],
                  ["Expires", date(batch.expires)],
                  ["Review feedback", batch.reviewReason],
                ]}
              />
              <div className="pw-editor">
                <ProductDetails product={batch.product} />
                <BatchPayment batch={batch} onWallet={onWallet} />
              </div>
              <BatchCodes batch={batch} />
              <Notice error={error} />
              <div className="ad-help">
                {confirm ? (
                  <>
                    <p>
                      {batch.status === "active"
                        ? "Recall this batch? Its QR codes will no longer verify as genuine."
                        : "Reactivate this batch? Approval, expiry and activation requirements will still apply."}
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
  close,
  done,
}: {
  close: () => void;
  done: () => Promise<void>;
}) {
  const { request, manufacturerBatchFeeKobo, state, user } = useStore();
  const [search, setSearch] = useState("");
  const products = useAdminList<ProductRow>("/api/workspace/products", {
    search,
  });
  const [product, setProduct] = useState<ProductRow>();
  const [uploadingQr, setUploadingQr] = useState(false);
  const [source, setSource] = useState("generate");
  const [imported, setImported] = useState<ImportedQr[]>([]);
  const [form, setForm] = useState({
    number: "",
    quantity: "10",
    manufactured: "",
    expires: "",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const issued = state.issuedBatches.filter(
    (item) => item.manufacturerId === user!.id,
  );
  return (
    <Modal
      title="Create QR batch"
      subtitle="Submit a product batch for the certifying body approval"
      onClose={() => {
        if (!busy && !uploadingQr) close();
      }}
    >
      <form
        className="ad-form"
        onSubmit={async (e) => {
          e.preventDefault();
          setError("");
          if (!product) {
            setError("Choose a registered product.");
            return;
          }
          if (source === "upload" && !imported.length) {
            setError("Upload at least one readable QR image.");
            return;
          }
          setBusy(true);
          try {
            await request("/api/batches", "POST", {
              productId: product.id,
              number: form.number,
              quantity:
                source === "upload" ? imported.length : Number(form.quantity),
              manufactured: form.manufactured,
              expires: form.expires,
              type: "qr",
              ...(source === "upload"
                ? { qrImageIds: imported.map((item) => item.photoId) }
                : {}),
            });
            await done();
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <label>
          Find a registered product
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
            QR source
            <select
              value={source}
              disabled={busy || uploadingQr}
              onChange={(e) => {
                setSource(e.target.value);
                setImported([]);
              }}
            >
              <option value="generate">Generate new QR codes</option>
              <option value="upload">Upload existing QR images</option>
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
          {source === "generate" && (
            <label>
              Number of QR codes
              <input
                type="number"
                required
                min={1}
                max={5000}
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
            <QrImport onCodes={setImported} onBusy={setUploadingQr} />
            <p className="ad-muted">
              {imported.length} QR images ready for submission.
            </p>
          </div>
        )}
        <div className="ad-help">
          All QR codes in this batch will remain unverified until the certifying
          body approves them.{" "}
          {manufacturerBatchFeeKobo > 0
            ? `Existing manufacturer activation fee: ${money(manufacturerBatchFeeKobo)}, payable after approval.`
            : "No activation fee is configured."}{" "}
          Standard consumer and stock verification is free.
        </div>
        <Notice error={error} />
        <div className="ad-form-footer">
          <button
            type="button"
            className="ad-button"
            disabled={busy || uploadingQr}
            onClick={close}
          >
            Cancel
          </button>
          <button
            className="ad-button ad-primary"
            disabled={busy || uploadingQr || !product}
          >
            {busy
              ? "Submitting batch…"
              : uploadingQr
                ? "Uploading QR images…"
                : "Submit batch to the certifying body"}
          </button>
        </div>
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
          title="QR codes"
          description="Inspect your registered QR values and control individual codes. Batch approval, expiry and activation rules still apply."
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
                <th>QR value</th>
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
                      View QR ↗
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
          <h3>QR code preview</h3>
          <div className="pw-editor" style={{ marginTop: 16 }}>
            <QrImage value={selected.value} photo={selected.photo} />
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
                const uri = await QRCode.toDataURL(selected.value, {
                  width: 1000,
                  margin: 4,
                  errorCorrectionLevel: "M",
                });
                const link = document.createElement("a");
                link.href = uri;
                link.download = "verysure-product-qr.png";
                link.click();
              } catch {
                setError("The QR image could not be generated. Try again.");
              } finally {
                setBusy(false);
              }
            }}
          >
            Download QR as PNG ↗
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
