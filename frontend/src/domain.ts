export type Role =
  "consumer" | "retailer" | "wholesaler" | "manufacturer" | "monitor" | "admin";
export type Verdict = "GENUINE" | "FAKE" | "UNKNOWN";
export type User = {
  id: string;
  name: string;
  email: string;
  phone: string;
  address: string;
  role: Role;
  company?: string;
  organization?: string;
  locationEnabled?: boolean;
  mustChangePassword?: boolean;
  isSuperAdmin?: boolean;
  status: "active" | "suspended";
};
export type Manufacturer = {
  id: string;
  name: string;
  category: string;
  agency: string;
  rc: string;
  status: "pending" | "approved" | "rejected";
  approval?: string;
  reason?: string;
  documentPhotoIds?: string[];
  documents?: string[];
};
export type Product = {
  id: string;
  manufacturerId: string;
  name: string;
  category: string;
  description: string;
  unit: string;
  regulatory: string;
  registrationStatus?: "pending" | "approved" | "rejected";
  registrationReviewedAt?: string;
  registrationReason?: string;
  sizeValue?: string;
  sizeUnit?: string;
  country?: string;
  ingredients?: { name: string; quantity: string; unit: string }[];
  allergens?: string;
  specialChemicals?: string;
  referencePhotoIds?: string[];
  referencePhotos?: string[];
};
export type Batch = {
  codeLevel?: "batch" | "carton" | "unit";
  cartonCount?: number;
  unitsPerCarton?: number;
  unitCount?: number;
  submissionStatus?: "draft" | "submitted";
  submittedAt?: string;
  id: string;
  productId: string;
  number: string;
  quantity: number;
  manufactured: string;
  expires: string;
  status: "active" | "recalled";
  agency: string;
  approvalStatus: "pending" | "approved" | "rejected";
  codeCount?: number;
  qrCount?: number;
  activationFeeKobo: number;
  paidAt?: string;
  reviewReason?: string;
};
export type Code = {
  format?: string;
  reference?: { source?: string; filename?: string; label?: string };
  photo?: string;
  value: string;
  batchId: string;
  type: "qr" | "serial" | "barcode" | "seal" | "shape";
  blocked: boolean;
};
export type Coordinates = { latitude: number; longitude: number };
export type Verification = {
  productName?: string | null;
  id: string;
  userId: string;
  code: string;
  verdict: Verdict;
  reason: string;
  productId?: string;
  batchId?: string;
  chargedKobo: number;
  date: string;
  location?: Coordinates;
  details?: { product: Product; batch: Batch; manufacturer: Manufacturer };
};
export type Transaction = {
  id: string;
  userId: string;
  type: "topup" | "charge" | "transfer_in" | "transfer_out" | "admin_credit";
  amountKobo: number;
  note: string;
  date: string;
};
export type Report = {
  registration?: {
    number: string;
    agency: string;
    productName: string;
    manufacturer: string;
    batchNumber: string;
  };
  id: string;
  userId: string;
  product: string;
  code: string;
  agency?: string;
  description: string;
  photo?: string;
  location?: Coordinates;
  status: "open" | "investigating" | "resolved";
  assignedToId?: string;
  date: string;
};
export type Message = {
  id: string;
  userId: string;
  manufacturerId: string;
  subject: string;
  body: string;
  reply?: string;
  date: string;
};
export type Notification = {
  id: string;
  userId: string;
  title: string;
  body: string;
  read: boolean;
  date: string;
};
export type Payment = {
  provider: "demo" | "gateway" | "paystack";
  id: string;
  userId: string;
  amountKobo: number;
  method: string;
  status: "pending" | "settled" | "cancelled";
  date: string;
  checkoutUrl?: string;
};
export type State = {
  users: User[];
  manufacturers: Manufacturer[];
  products: Product[];
  batches: Batch[];
  codes: Code[];
  wallets: Record<string, { balanceKobo: number; freeUsed: number }>;
  verifications: Verification[];
  transactions: Transaction[];
  reports: Report[];
  messages: Message[];
  notifications: Notification[];
  payments: Payment[];
  adverts: {
    id: string;
    title: string;
    body: string;
    active: boolean;
    photoId?: string;
    photo?: string;
  }[];
  issuedBatches: { id: string; manufacturerId: string; number: string }[];
};
export const roles: {
  value: Role;
  title: string;
  description: string;
  icon: string;
}[] = [
  {
    value: "consumer",
    title: "Consumer",
    description: "Verify what you’re buying.",
    icon: "person-outline",
  },
  {
    value: "retailer",
    title: "Retailer",
    description: "Verify stock. Protect your customers.",
    icon: "storefront-outline",
  },
  {
    value: "wholesaler",
    title: "Wholesaler / Distributor",
    description: "Check deliveries before supplying your retailers.",
    icon: "layers-outline",
  },
  {
    value: "manufacturer",
    title: "Manufacturer",
    description: "Protect your products and your brand.",
    icon: "cube-outline",
  },
  {
    value: "monitor",
    title: "Certifying body",
    description: "Review manufacturers, QR batches and product reports.",
    icon: "shield-outline",
  },
  {
    value: "admin",
    title: "Admin",
    description: "Manage the Verysure platform.",
    icon: "settings-outline",
  },
];
export const money = (kobo: number) =>
  `₦${(kobo / 100).toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const uid = () =>
  `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
export function amountToKobo(value: string, minimum = 1): number {
  if (!/^\d+(\.\d{1,2})?$/.test(value.trim()))
    throw new Error("Enter a valid amount with up to two decimal places.");
  const kobo = Math.round(Number(value) * 100);
  if (!Number.isSafeInteger(kobo) || kobo < minimum * 100)
    throw new Error(`The minimum amount is ₦${minimum}.`);
  return kobo;
}

export function verificationProductName(
  check: Verification,
  products: Product[] = [],
): string {
  return (
    check.productName ||
    check.details?.product.name ||
    products.find((product) => product.id === check.productId)?.name ||
    (check.verdict === "UNKNOWN" && !check.productId
      ? "Unconfirmed product"
      : "Product record unavailable")
  );
}

// Keep recorded verdicts intact while presenting clear, non-accusatory labels.
export function verificationLabel(value: string): string {
  if (value === "GENUINE") return "Genuine product";
  if (["FAKE", "UNKNOWN", "UNCONFIRMED"].includes(value)) return "Unconfirmed product";
  return value;
}
