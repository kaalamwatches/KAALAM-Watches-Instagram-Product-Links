# Secure product admin setup

The site remains hosted on GitHub Pages. Supabase provides password authentication, the product database, and photo storage. The browser uses only the Supabase project URL and its public publishable/anon key; never put a `service_role` or secret key in this repository.

## 1. Create and configure Supabase

1. Create a Supabase project and open its SQL Editor.
2. Run [`supabase/setup.sql`](./supabase/setup.sql). It creates the products table, an administrator allowlist, row-level security policies, a public product-media bucket allowing images up to 8 MB and MP4 videos up to 50 MB, and the four existing catalogue products. If you already ran an earlier version of this script, run the updated script again to enable administrator product and media deletion and allow video uploads. If the admin reports that `video/mp4` is not supported, run [`supabase/enable-mp4-uploads.sql`](./supabase/enable-mp4-uploads.sql) in the Supabase SQL Editor to update the existing bucket.
3. In Supabase Authentication settings, disable public sign-ups. Create your administrator account yourself in the Supabase dashboard, using a strong unique password.
4. Find that account's user ID in **Authentication → Users**. In the SQL Editor, allowlist only that user:

   ```sql
   insert into public.admin_users (user_id)
   values ('PASTE-THE-USER-UUID-HERE');
   ```

5. From the project's API settings, copy the project URL and the public publishable key (or legacy anon key). Replace the two placeholders in [`supabase-config.js`](./supabase-config.js). These two values are public; database and storage access is restricted by the SQL row-level security policies.

## 2. Use the admin

After the updated site is deployed, open `admin.html`, sign in with the allowlisted account, and add or edit products. Select up to 8 media files total at a time: JPEG, PNG, or WebP images (8 MB each maximum) and MP4 videos (50 MB each maximum). Position and zoom each image in the 3:4 crop tool; cropped images are saved at 900 × 1200 pixels. Videos are added directly and play muted when their slide is in view; customers can use the video controls for playback and sound. Use the carousel media arrows to arrange or remove items; the first item is shown first on the product card. Reorder products with **Move up** and **Move down**, or remove a product with **Delete** and confirm the prompt. Deleting a product also removes its uploaded media when it is not shared by another product. Product details, media order, and product order are saved to Supabase.

For existing products, edit a product to reorder, crop, or remove photos, or select additional photos and videos to add to its carousel. The original catalogue photos continue to load from the repository until replaced. `admin.html` is not a substitute for authentication: writes and uploads are also denied by Supabase unless the signed-in user is in `admin_users`.

The URL and public anon/publishable key are safe to publish. Do not commit passwords, access tokens, or Supabase secret/service-role keys. To remove an administrator, delete their row from `public.admin_users` and disable/delete their Supabase Auth account.
