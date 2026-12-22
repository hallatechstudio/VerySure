# Manufacturer onboarding and paid batch submissions

Current local workflow, updated from the 17 December 2026 recordings. This replaces the earlier officer-approval and automatically eligible new-batch workflow. All approvals below are internal Verysure decisions, not NAFDAC or SON certificates.

## Manufacturer journey

1. Register a company account on the web with contact details, company name, CAC / RC number and category. No certifying-body selection is required at signup.
2. Receive and enter the email OTP. Account creation is separate from regulatory approval.
3. Open Company & account. Upload existing CAC / RC evidence and other supporting documents, then submit the company application to Admin.
4. Admin opens Manufacturers, reads the application and its private documents, assigns the product oversight body, and approves or rejects with feedback. Product operations remain restricted until company approval.
5. The manufacturer creates a product with its registration number, description, ingredients, size, country and reference pictures. Admin reviews the registration against official evidence. The official NAFDAC lookup is linked for manual checks; automated official lookup is not implemented.
6. For an approved product, create a QR batch draft. The form displays wallet balance and the configured batch fee. Existing unique QR images/values can be registered without replacing printed labels; generating codes remains optional.
7. Save the draft. Codes are stored but cannot verify as genuine yet. Batch number and dates can be corrected while in draft.
8. Add funds from Wallet using secure checkout. Wallet balance changes only after server-verified settlement.
9. Pay and submit the batch. Insufficient balance leaves the draft untouched. The quoted fee is deducted once inside the same transaction that submits the draft. Repeated submissions cannot duplicate the charge.
10. Admin opens QR batches and reviews the paid submission. Unpaid drafts are not in the Admin queue. Approval makes eligible codes available; rejected submissions return to draft with feedback. Correct and resubmit a paid draft without paying twice.
11. Consumer and retailer QR verification remains free. Expiry, recalls, blocked codes, inactive accounts and product registration checks still apply.

## Roles

- Admin: company, product and paid batch decisions; documents; platform administration and audit history.
- Manufacturer: own application, products, batches, codes, wallet and company analytics.
- NAFDAC / SON: read-only assigned manufacturers, product details, registration numbers and customer reports. No company/product/batch approvals, commercial analytics, scan exports, company document access or other users' payments.
- Consumer / Retailer: mobile self-signup with email OTP, free verification and reports; optional paid services remain separate.

## Private uploads

Set PHOTO_STORAGE=cloudinary and configure CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET in backend/.env. Credentials are server-only. Supporting documents accept PDF, JPEG, PNG and WebP, up to six attached files, 10 MB each. Image-only reference/report uploads remain image-only.

Cloudinary assets are uploaded as authenticated raw resources and served through Verysure's expiring signed file route. Company documents can be renewed only by their owner and Admin after attachment. Before attachment, uploads are private to their owner. Existing database/local files remain readable. A failed database write removes its new remote asset.

## Relevant API

- POST /api/auth/request-code and POST /api/auth/register: email verification and account creation.
- POST /api/manufacturer/documents: authenticated PDF/image upload.
- POST /api/manufacturer/application: attach owned documents and submit company details.
- POST /api/admin/manufacturers/:id/review: Admin company decision and optional oversight-body assignment before products exist.
- POST /api/admin/products/:id/review: Admin registration decision.
- POST /api/batches: save draft and register its unique QR values.
- PATCH /api/manufacturer/batches/:id/draft: correct a draft's batch number and dates; submitted records are locked.
- POST /api/manufacturer/batches/:id/submit: atomically pay the stored fee if unpaid and submit to Admin.
- POST /api/admin/batches/:id/review: approve or return a submitted paid batch.
- POST /api/manufacturer/batches/:id/pay: retained payment endpoint; payment alone does not approve a new draft.
- GET /api/workspace/products and /api/workspace/batches: owner/Admin/assigned-body scoped; oversight receives no batch payment metadata.

Prior approved records are preserved. New batches follow the draft/payment/Admin-review sequence. Live Paystack activation and deployment remain separate release tasks.


## QR codes, barcodes and batch/carton tracking (20 December 2026)

Manufacturers sign up on the web, verify their email and submit company/product information. Retailers use mobile onboarding with their business details. Additional Admins and certifying-body officers use emailed invitations; Super Admin controls administrator invitations. Officers can be suspended/reactivated from their body’s officer directory.

In the web workspace open **Batches → Create batch**. Select an approved product and choose **Shared across this batch** or **One code per carton**. Enter cartons and units per carton separately. For example, 150 cartons × 24 units = 3,600 physical units; a shared batch needs one generated identifier, while carton-level generation creates 150 identifiers. The quantity of stored code values is separate from physical stock. Existing item-level records retain their previous interpretation.

Choose QR or barcode, then generate new identifiers, paste/import values, or decode images already on packaging. Generated barcodes use Code 128; officially assigned retail EAN/UPC values must be imported, not invented. QR, Code 128, EAN-13, EAN-8, UPC-A, UPC-E, Code 39 and Data Matrix image formats are supported. Common UPC-A/leading-zero EAN-13 representations resolve to the same barcode.

New image imports keep the decoded value, format and source filename; the original code image is not stored. Preview/download images are generated when requested. Product reference photos and company documents remain separate uploads. Legacy QR-image records remain readable for compatibility.

The old 30-image selection cap is removed. Files are decoded sequentially, duplicates within a selection are kept once, progress is shown and rate-limit responses pause/retry processing. Each image retains a 5 MB processing limit. Value lists support up to 100,000 distinct symbols per request (10 MB input file / 12 MB API body); database writes and conflict checks are chunked. These protect processing resources rather than limiting the number of physical units represented by one batch code.

The existing configured per-batch fee and payment/Admin-review flow remain. Carton and physical-unit counts are retained for manufacturer/Admin tracking and future pricing rules; certifying-body responses omit these commercial counts and payment information.

An ordinary retail barcode shared across different production lots cannot prove which lot/expiry a shopper holds. A registered value remains tied to one batch. Reusing it in a different batch is rejected with guidance to reuse the existing record or use a distinct batch/carton identifier. Repeated scans of a shared code are permitted and do not imply counterfeiting or identify individual units.
