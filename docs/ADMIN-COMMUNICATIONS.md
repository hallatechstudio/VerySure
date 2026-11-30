# Admin adverts and notifications

Updated 30 November 2026. Local changes only; no hosted deployment or external campaign was sent. Existing user-started services are left running.

## Send a notification

1. Sign in at http://localhost:8081/admin and open Operations → Notifications.
2. In New notification, write a title and message. Select one or more categories: Consumer, Retailer, Wholesaler/Distributor, Manufacturer, NAFDAC or Admin. Alternatively choose Everyone.
3. Inspect the preview and active-account counts. Suspended accounts and unsupported legacy regulator accounts are excluded. Everyone means all supported active categories, including Admin.
4. Choose Review notification, then Confirm & send. Counts are checked again when sending. The message is delivered to each selected account's in-app inbox; there is no SMS, email or operating-system push delivery.
5. Sent history lists audience, actual recipient count, read count, author and date. Open a row to read the sent message. Refresh to update read counts. Only Admin can preview audiences, send campaigns or view this history.
6. Recipients see messages after refreshing/reopening their connected app or web dashboard. Web inboxes and mobile inboxes support older-page loading. Admin's own inbox is a tab within Notifications; there is no header notification bell.

Delivery targets accounts active at send time; future signups do not receive previous broadcasts. Sends are atomic and use a request key to prevent duplicate delivery on retry. Sent content cannot be edited or recalled. A failed transaction does not leave a partial campaign.

## Add an advert picture

1. Open Adverts → New advert, or Edit on an existing advert.
2. Enter the title/message and optionally select one PNG, JPEG or WebP picture, up to 5 MB.
3. Inspect the image and text preview. Upload another picture to replace it, or choose Remove picture to return to a text-only advert.
4. Publish/save, then refresh the mobile Home screen. The image appears with the advert and can be enlarged. Hide removes the advert from users' feeds; republish makes it visible again.

Images use the existing validated upload pipeline and signed links. New images must belong to the uploading Admin; another Admin can retain an existing advert picture while editing text. Hidden pictures cannot receive fresh viewer links. Previously issued signed links expire normally, rather than being instantly revoked.

## Database and verification

Migration 20261130000000_admin_communications adds broadcast history/delivery links and optional advert pictures. It was applied only to the local database. Normal deployment still needs prisma migrate deploy when release is authorised; no database reset is needed.

The isolated tests cover role targeting/everyone, permissions, duplicate sends, private inboxes/read counts, image ownership, replacement/removal and hide/publish. No real-user campaign or sample advert was inserted into the main database during verification. Device/browser visual acceptance remains with the user; no app or emulator was opened.

Validation: 29 backend tests and 2 frontend tests passed. TypeScript checks, backend compilation, web export and Android/Hermes export passed. The existing local backend health check returned HTTP 200. No live broadcast or advert was sent during testing.
