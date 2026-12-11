create table if not exists public.watch_collection (
    id uuid primary key default gen_random_uuid(),
    brand text not null check (char_length(brand) between 1 and 80),
    title text not null check (char_length(title) between 1 and 180),
    description text not null default '' check (char_length(description) <= 2000),
    images text[] not null default '{}' check (cardinality(images) <= 8),
    purchase_cost numeric(12, 2) check (purchase_cost is null or purchase_cost >= 0),
    amazon_affiliate_url text check (
        amazon_affiliate_url is null or lower(amazon_affiliate_url) like 'https://%'
    ),
    flipkart_affiliate_url text check (
        flipkart_affiliate_url is null or lower(flipkart_affiliate_url) like 'https://%'
    ),
    myntra_affiliate_url text check (
        myntra_affiliate_url is null or lower(myntra_affiliate_url) like 'https://%'
    ),
    is_published boolean not null default false,
    sort_order integer not null default 0 check (sort_order >= 0),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint watch_collection_brand_nonempty check (char_length(trim(brand)) > 0),
    constraint watch_collection_title_nonempty check (char_length(trim(title)) > 0),
    constraint watch_collection_publication_ready check (
        not is_published
        or (char_length(trim(description)) > 0 and cardinality(images) > 0)
    )
);

alter table public.watch_collection enable row level security;
revoke all on public.watch_collection from public, anon, authenticated;
grant select (
    id, brand, title, description, images,
    amazon_affiliate_url, flipkart_affiliate_url, myntra_affiliate_url,
    is_published, sort_order, created_at, updated_at
) on public.watch_collection to anon;
grant select, insert, update, delete on public.watch_collection to authenticated;

drop policy if exists "Published watches are publicly readable" on public.watch_collection;
create policy "Published watches are publicly readable"
    on public.watch_collection
    for select
    to anon
    using (
        is_published
        and char_length(trim(description)) > 0
        and cardinality(images) > 0
    );

drop policy if exists "Admins can read watch collection" on public.watch_collection;
create policy "Admins can read watch collection"
    on public.watch_collection
    for select
    to authenticated
    using (
        exists (
            select 1
            from public.admin_users
            where admin_users.user_id = (select auth.uid())
        )
    );

drop policy if exists "Admins can add watches" on public.watch_collection;
create policy "Admins can add watches"
    on public.watch_collection
    for insert
    to authenticated
    with check (
        exists (
            select 1
            from public.admin_users
            where admin_users.user_id = (select auth.uid())
        )
    );

drop policy if exists "Admins can edit watches" on public.watch_collection;
create policy "Admins can edit watches"
    on public.watch_collection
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

drop policy if exists "Admins can delete watches" on public.watch_collection;
create policy "Admins can delete watches"
    on public.watch_collection
    for delete
    to authenticated
    using (
        exists (
            select 1
            from public.admin_users
            where admin_users.user_id = (select auth.uid())
        )
    );

insert into public.watch_collection (
    id, brand, title, purchase_cost, amazon_affiliate_url, sort_order
)
values
    ('10000000-0000-4000-8000-000000000001', 'Casio', 'Casio Youth Series Digital Black Dial Unisex Watch - F-91W-1Q (D002)', 1295, 'https://link.amazon/B0gSaI5tx', 0),
    ('10000000-0000-4000-8000-000000000002', 'Casio', 'CASIO MTP-V005 Analog Watch - For Men A2036 (MTP-V005L-2B4UDF)', 1209, null, 1),
    ('10000000-0000-4000-8000-000000000003', 'Casio', 'Casio Youth Series Analog Black Dial Men''s Watch - MRW-200H-3BVDF (A743)', 2195, 'https://link.amazon/B0gDL7nmR', 2),
    ('10000000-0000-4000-8000-000000000004', 'Casio', 'Casio Vintage A-158WA-1Q Digital Grey Dial Unisex Watch Silver Metal Strap (D011)', 1894, 'https://link.amazon/B05wEkGvt', 3),
    ('10000000-0000-4000-8000-000000000005', 'Fastrack', 'Vyb Arcane By Fastrack Quartz Analog Purple Dial Black Stainless Steel Strap Watch For Guys', 1925, 'https://link.amazon/B005yOrMG', 4),
    ('10000000-0000-4000-8000-000000000006', 'Fastrack', 'Fastrack Chrono Upgrade Smart Analog Watch - For Men NS3072SM04', 5993, null, 5),
    ('10000000-0000-4000-8000-000000000007', 'Fastrack', 'Fastrack Motorheads Quartz Analog Red Dial Leather Strap Watch for Guys NK3150KL02', 2810, null, 6),
    ('10000000-0000-4000-8000-000000000008', 'Fastrack', 'Fastrack Analog Watch - For Women 6057SL03, 750PP01J | 750PP01 | 750PP01J', 1190, null, 7),
    ('10000000-0000-4000-8000-000000000009', 'Fastrack', 'Fastrack Analog Watch - For Men & Women PL14790JSR02M, 9948PP06CJ', 690, null, 8),
    ('10000000-0000-4000-8000-000000000010', 'Fastrack', 'Fastrack Quartz Analog Watch - For Women NP9735NL01', 2334, null, 9),
    ('10000000-0000-4000-8000-000000000011', 'Fastrack', 'Women White Dial Watch 2298SM02', 1650, null, 10),
    ('10000000-0000-4000-8000-000000000012', 'Sonata', 'Sonata Poze 8 Quartz Analog Northern Lights Inspired Watch for Unisex with Blue Luminous Dial & Black Leather Strap - SP70100SL02W', 1295, 'https://link.amazon/B07JtGXIT', 11),
    ('10000000-0000-4000-8000-000000000013', 'Timex', 'Timex Men''s Expedition Metal Field 39mm Watch', 3520, 'https://link.amazon/B0fJQVXQF', 12),
    ('10000000-0000-4000-8000-000000000014', 'Timex', 'Timex Multifunction (Moon Phase) Dial Men Watch - TWEG19608', 1739, 'https://link.amazon/B0gBjeOAg', 13),
    ('10000000-0000-4000-8000-000000000015', 'Timex', 'Timex Men Brass Dial & Stainless Steel Bracelet Style Straps Analogue Watch - TWTG10418', 1482, null, 14),
    ('10000000-0000-4000-8000-000000000016', 'Timex', 'TIMEX Classics Analog Watch for Men with Round Dial & Water Resistant Man''s Wrist Watches TW00ZR261E', 1049, 'https://link.amazon/B0ametnhK', 15),
    ('10000000-0000-4000-8000-000000000017', 'Titan', 'Titan Karishma Zing Quartz Analog Blue Dial Leather Strap Watch for Men - 1648SL01', 1695, 'https://link.amazon/B0j7Ojaeq', 16),
    ('10000000-0000-4000-8000-000000000018', 'Titan', 'Titan Braille Quartz Analog With White Dial Watch For Men - NR1854SL01', 1995, null, 17),
    ('10000000-0000-4000-8000-000000000019', 'Titan', 'Zoop Transparent Digital Watch with Black Dial & White Strap for Girls Kids, from House of Titan - 16049PP04', 1195, 'https://link.amazon/B01PZF2uN', 18),
    ('10000000-0000-4000-8000-000000000020', 'Time Up', 'Time Up', 561, null, 19)
on conflict (id) do nothing;
