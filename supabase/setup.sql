create table if not exists public.admin_users (
    user_id uuid primary key references auth.users (id) on delete cascade
);

alter table public.admin_users enable row level security;
revoke all on public.admin_users from public, anon, authenticated;
grant select on public.admin_users to authenticated;

drop policy if exists "Admins can read their own allowlist record" on public.admin_users;
create policy "Admins can read their own allowlist record"
    on public.admin_users
    for select
    to authenticated
    using ((select auth.uid()) = user_id);

create table if not exists public.products (
    id uuid primary key default gen_random_uuid(),
    title text not null check (char_length(title) between 1 and 120),
    description text not null check (char_length(description) between 1 and 2000),
    images text[] not null default '{}',
    sort_order integer not null default 0,
    material_grams numeric(12, 3) not null default 0,
    material_rate numeric(12, 4) not null default 0,
    print_hours numeric(12, 3) not null default 0,
    machine_rate numeric(12, 4) not null default 0,
    electricity_kwh numeric(12, 4) not null default 0,
    electricity_rate numeric(12, 4) not null default 0,
    labor_hours numeric(12, 3) not null default 0,
    labor_rate numeric(12, 4) not null default 0,
    maintenance_cost numeric(12, 2) not null default 0,
    overhead_percent numeric(7, 3) not null default 0,
    markup_percent numeric(7, 3) not null default 0,
    shipping_cost numeric(12, 2) not null default 0,
    created_at timestamptz not null default now(),
    constraint products_require_images check (cardinality(images) > 0),
    constraint products_print_metrics_nonnegative check (
        material_grams >= 0 and material_rate >= 0 and print_hours >= 0 and machine_rate >= 0
        and electricity_kwh >= 0 and electricity_rate >= 0 and labor_hours >= 0 and labor_rate >= 0
        and maintenance_cost >= 0 and overhead_percent between 0 and 1000
        and markup_percent between 0 and 1000 and shipping_cost >= 0
    )
);

alter table public.products enable row level security;
revoke all on public.products from public, anon, authenticated;
grant select (id, title, description, images, sort_order, created_at) on public.products to anon;
grant select, insert, update, delete on public.products to authenticated;

drop policy if exists "Products are publicly readable" on public.products;
drop policy if exists "Products are readable by storefront visitors" on public.products;
create policy "Products are readable by storefront visitors"
    on public.products
    for select
    to anon
    using (true);

drop policy if exists "Admins can read products" on public.products;
create policy "Admins can read products"
    on public.products
    for select
    to authenticated
    using (
        exists (
            select 1
            from public.admin_users
            where admin_users.user_id = (select auth.uid())
        )
    );

drop policy if exists "Admins can add products" on public.products;
create policy "Admins can add products"
    on public.products
    for insert
    to authenticated
    with check (
        exists (
            select 1
            from public.admin_users
            where admin_users.user_id = (select auth.uid())
        )
    );

drop policy if exists "Admins can edit products" on public.products;
create policy "Admins can edit products"
    on public.products
    for update
    to authenticated
    using (
        exists (
            select 1
            from public.admin_users
            where admin_users.user_id = (select auth.uid())
        )
    )
    with check (
        exists (
            select 1
            from public.admin_users
            where admin_users.user_id = (select auth.uid())
        )
    );

drop policy if exists "Admins can delete products" on public.products;
create policy "Admins can delete products"
    on public.products
    for delete
    to authenticated
    using (
        exists (
            select 1
            from public.admin_users
            where admin_users.user_id = (select auth.uid())
        )
    );

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
    'product-images',
    'product-images',
    true,
    52428800,
    array['image/jpeg', 'image/png', 'image/webp', 'video/mp4']::text[]
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Admins can upload product images" on storage.objects;
create policy "Admins can upload product images"
    on storage.objects
    for insert
    to authenticated
    with check (
        bucket_id = 'product-images'
        and exists (
            select 1
            from public.admin_users
            where admin_users.user_id = (select auth.uid())
        )
    );

drop policy if exists "Admins can update product images" on storage.objects;
create policy "Admins can update product images"
    on storage.objects
    for update
    to authenticated
    using (
        bucket_id = 'product-images'
        and exists (
            select 1
            from public.admin_users
            where admin_users.user_id = (select auth.uid())
        )
    )
    with check (
        bucket_id = 'product-images'
        and exists (
            select 1
            from public.admin_users
            where admin_users.user_id = (select auth.uid())
        )
    );

drop policy if exists "Admins can delete product images" on storage.objects;
create policy "Admins can delete product images"
    on storage.objects
    for delete
    to authenticated
    using (
        bucket_id = 'product-images'
        and exists (
            select 1
            from public.admin_users
            where admin_users.user_id = (select auth.uid())
        )
    );

insert into public.products (id, title, description, images, sort_order)
values
    (
        '00000000-0000-4000-8000-000000000001',
        'The KAALAM C-Curve Watch Stand',
        'Ergonomic C-Curve support for metal bracelets and leather straps. Smooth, scratch-free finish protects polished lugs and clasps.',
        array['products/1/1.png', 'products/1/2.png', 'products/1/3.png', 'products/1/4.png'],
        0
    ),
    (
        '00000000-0000-4000-8000-000000000002',
        'Single Watch Desktop Stand',
        'Minimalist, weighted desktop watch display. Keeps watch strap elevated and scratch-free.',
        array['products/2/1.png', 'products/2/2.png'],
        1
    ),
    (
        '00000000-0000-4000-8000-000000000003',
        'Modular EDC Valet Tray',
        'Structured compartments for watches, strap tools, and daily carry items. High-density PLA+ finish.',
        array['products/3/1.png', 'products/3/2.png', 'products/3/3.png', 'products/3/4.png'],
        2
    ),
    (
        '00000000-0000-4000-8000-000000000004',
        'Faceted Watch Case Prototype',
        '38mm unibody watch case prototype printed at 0.2mm precision. High structural strength.',
        array['products/4/1.png', 'products/4/2.png'],
        3
    )
on conflict (id) do nothing;
