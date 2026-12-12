# Wallets and optional paid services

Updated 8 December 2026. Local implementation; not deployed.

| Role                                           | Wallet                                           | Customer subscription                       |
| ---------------------------------------------- | ------------------------------------------------ | ------------------------------------------- |
| Consumer / Retailer                            | No                                               | Verysure Plus, NGN 5,000 per calendar month |
| Wholesaler / Distributor                       | No                                               | Not eligible                                |
| Manufacturer                                   | Company funding and approved QR-batch activation | Not eligible                                |
| Certifying officer (NAFDAC, SON, other bodies) | No                                               | Not eligible                                |
| Admin / Super Admin                            | Manufacturer-wallet oversight                    | Not eligible                                |

## Mobile journey

Open **More → Paid services**, or use **Check allergens and ingredients** after verification. The page lists Allergen checks and Ingredient checks, with Label comparison marked Coming later. There is no subscription-price card or general Subscribe button. Selecting a locked service opens a compact prompt. Continue in browser opens hosted checkout, where the user reviews the amount before payment. On returning to the app, the pending payment is verified and the selected service opens when access is active. The prompt also has an I have completed checkout action for a manual status check. Active subscribers open the service directly.

Access lasts one calendar month from payment, or extends the current expiry by one calendar month for an early renewal. Renewal is manual; no recurring card debit or cancellation fee. The configured provider key controls test or live processing; changing UI copy does not change payment mode. The provider name and mode are not displayed on the service-list page. Standard QR verification and ordinary manufacturer product declarations remain free.

An active member enters a registered QR value and comma-separated allergens/ingredients (for example milk, peanuts, soy). Matching uses the manufacturer's declared ingredients, allergens and special substances, with common aliases for milk, soy, peanut and gluten. Results identify matches, show the declarations and explain that missing matches do not establish safety or rule out cross-contact. This is a declaration lookup, not medical advice or lab testing. Preferences are entered per check, not saved as a medical profile.

Automated product-label image comparison is still pending and explicitly excluded from checkout for now. The earlier planned bundle included it; it must not be advertised as delivered until implemented. No photographs are analysed by this service yet.

## Backend

- GET `/api/services/catalog`: price, test/live mode, active membership/expiry and most recent pending checkout.
- POST `/api/services/checkout`: eligible roles only, server-priced, per-user idempotency key. A dedicated ServiceOrder is separate from manufacturer wallet payments.
- POST `/api/services/orders/:id/verify`: owner-only provider verification. Reference, NGN currency, test/live domain, success and exact amount must match.
- GET `/api/services/callback`: verifies on the server and displays a return instruction.
- POST `/api/payments/paystack/webhook`: signed Paystack events also settle subscription references. Transaction locks prevent duplicate grants and serialize simultaneous renewals.
- POST `/api/services/check`: active membership required; only approved manufacturer/QR-batch records with activated, unblocked codes are accepted.

Paystack configuration stays in backend/.env: PAYMENT_PROVIDER=paystack, PAYSTACK_SECRET_KEY (test key for local acceptance), ALLOW_DEMO_PAYMENTS=false, CUSTOMER_SUBSCRIPTION_PRICE_KOBO=500000. No secret is bundled into the mobile app. PUBLIC_API_URL must be reachable for hosted callbacks; local verification also works through the authenticated Check payment action. A public HTTPS backend is necessary to receive provider webhooks. Never label test payments as live.

## Local sample products

Run from backend: `..\node_modules\.bin\tsx.cmd --env-file=.env scripts/seed-paid-service-products.ts`. It only allows the local verysure database, requires the existing manufacturer.test@verysure.ng company and preserves existing records. This is an explicit test-data helper, separate from the normal one-owner seed.

| Product                      | QR value            | Expected declarations                 |
| ---------------------------- | ------------------- | ------------------------------------- |
| TEST · Oat and milk drink    | VS-TEST-OAT-001     | Milk, oats/gluten, soy                |
| TEST · Peanut wheat biscuits | VS-TEST-BISCUIT-001 | Peanuts, wheat/gluten, milk           |
| TEST · Packaged water        | VS-TEST-WATER-001   | Purified water; no declared allergens |

These are fictional local fixtures with test-only activated batches. They are not real NAFDAC approvals or genuine market product declarations. The actual account and normal batch-approval process are unchanged.

Apply migration 20261208010000_customer_services before using this feature. Existing customer wallets and financial history are preserved but remain hidden; consumer payments do not create wallet credits. Backend/mobile release is still required for hosted clients.
