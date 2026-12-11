# Secure store and workshop admin setup

The site remains hosted on GitHub Pages. Supabase provides password authentication, the storefront catalogue and watch collection, print products and costing presets, customer/order/invoice records, and photo storage. The browser uses only the Supabase project URL and its public publishable/anon key; never put a `service_role` or secret key in this repository.

## 1. Create and configure Supabase

1. Create a Supabase project and open its SQL Editor.
2. Run [`supabase/setup.sql`](./supabase/setup.sql). It creates the storefront products table, administrator allowlist, row-level security policies, public product-media bucket, and the four starter catalogue products.
3. Run [`supabase/commerce.sql`](./supabase/commerce.sql) in the Supabase SQL Editor. It extends existing products with print usage and costing metrics, creates the customer, order, settings, invoice, and payment tables, seeds the workshop defaults, and adds admin-only policies and database operations for order numbers, costing, invoice issue, payments, and voiding. It also provides a public RPC that returns only the computed product estimate and currency; print metrics and rate details remain private. Both scripts are safe to rerun. Existing catalogue records and admin accounts are preserved. This migrates the legacy commerce schema and workflows only; it does not import local SQLite records or create the legacy 3D workspace tables. If commerce was already set up, run this updated script again to add the product-estimate RPC.
4. Run [`supabase/watch-collection.sql`](./supabase/watch-collection.sql). It creates the Watch Collection table, admin-only write policies, public reads limited to published listings and storefront-safe columns, and 20 unpublished drafts from the supplied CSV. Purchase costs stay admin-only. Only values from explicit affiliate-link columns are imported; review and add clean HTTPS affiliate links in the admin before publishing. Do not copy purchase/order tracking URLs from the source sheet into public listings. This script can be rerun without duplicating its imported rows.
5. Run [`supabase/visitor-analytics.sql`](./supabase/visitor-analytics.sql) in the SQL Editor. It creates private daily visitor tables and an admin-only count function.
6. To enable visitor tracking, link the Supabase CLI to this project and deploy the Edge Function with `supabase functions deploy track-visitor`. The function uses Supabase's server-side service-role secret; do not copy that key into the website or repository.
7. If the admin reports that `video/mp4` is not supported, run [`supabase/enable-mp4-uploads.sql`](./supabase/enable-mp4-uploads.sql) in the Supabase SQL Editor to update the existing bucket.
8. In Supabase Authentication settings, disable public sign-ups. Create your administrator account yourself in the Supabase dashboard, using a strong unique password.
9. Find that account's user ID in **Authentication → Users**. In the SQL Editor, allowlist only that user:

   ```sql
   insert into public.admin_users (user_id)
   values ('PASTE-THE-USER-UUID-HERE');
   ```

10. From the project's API settings, copy the project URL and the public publishable key (or legacy anon key). Replace the two placeholders in [`supabase-config.js`](./supabase-config.js). These two values are public; database and storage access is restricted by the SQL row-level security policies.

## 2. Use the admin

After the updated site is deployed, open `admin.html` and sign in with the allowlisted account. In **Products**, manage the existing storefront listing and media while filling product-specific material grams, print hours, and labor hours. Electricity kWh is calculated from print hours and the printer power configured in **Settings**. The product's cost rates are copied from **Settings**, where you can configure currency, tax, business identity, invoice prefix, default print rates, and printer power. The signed-in Supabase email is shown read-only. Estimated product prices use the current Settings rates, include overhead and markup, exclude shipping and tax, and appear in the admin catalogue and storefront. The public storefront receives only the final estimate and currency, not the underlying cost metrics.

In **Watches**, manage your personal collection's brand, title, description, photos, display order, and Amazon, Flipkart, or Myntra affiliate URLs. Purchase cost is available only in the authenticated admin view. Imported CSV records start as drafts; add a photo and description before publishing. Only HTTPS affiliate URLs are displayed to visitors, and a retailer with no affiliate URL has no marketplace button. Review retailer URLs before saving and never paste order-specific or personal tracking URLs.

In **Print Orders**, add customers and sequentially numbered orders, choose a product preset or enter a manual item, review the saved cost breakdown, and update the print-job status. Invoices are managed inside the selected order: issue invoices from order items, review invoice snapshots, record partial or final payments, void unpaid invoices, and print/save an issued invoice as PDF using the browser's print dialog. Settings provide the current product rate defaults and rates for new order items; saved order and invoice amounts are not recalculated.

The **Visitors** admin section shows daily unique visitors by UTC date (the same IP is counted once per day). Select **Exclude my current IP** while connected to your own network to remove that network from historical and future totals; anyone sharing that public IP is excluded too. A changed public IP must be excluded again. Visitor IP addresses are HMAC-hashed server-side and are never stored as raw addresses.

Select up to 8 product media files total at a time: JPEG, PNG, or WebP images (8 MB each maximum) and MP4 videos (50 MB each maximum). Position and zoom each image in the 3:4 crop tool; cropped images are saved at 900 × 1200 pixels. Videos are added directly. Use the carousel media arrows to arrange or remove items; the first item is shown first on the product card. Reorder products with **Move up** and **Move down**. Existing catalogue photos continue to load from the repository until replaced.

The public storefront receives only the storefront product columns plus the computed price estimate and currency from the RPC. For watches, it can read published listing details, photos, and affiliate URLs; purchase costs remain admin-only. Print metrics and all other commerce data are protected by row-level security and are accessible only to signed-in users listed in `admin_users`; visitor counts are returned only to an authorized admin. `admin.html` is not a substitute for authentication: do not add Supabase secret/service-role keys or passwords to the repository.

The URL and public anon/publishable key are safe to publish. Do not commit passwords, access tokens, or Supabase secret/service-role keys. To remove an administrator, delete their row from `public.admin_users` and disable/delete their Supabase Auth account.

## 3. Search and campaign measurement

After deploying the storefront, verify the site in Google Search Console and submit `https://kaalamwatches.github.io/KAALAM-Watches-Instagram-Product-Links/sitemap.xml`. The sitemap currently lists only the public storefront homepage; `admin.html` is marked `noindex`.

Use stable, lowercase campaign tags on shared storefront links. For example, an Instagram profile link can use `?utm_source=instagram&utm_medium=social&utm_campaign=profile_bio`. Product-specific enquiry links retain only `utm_source`, `utm_medium`, and `utm_campaign`, so unrelated query parameters are not passed into the Instagram message. Do not put customer or other personal identifiers in campaign URLs. Treat enquiry clicks as intent; record confirmed orders separately.
