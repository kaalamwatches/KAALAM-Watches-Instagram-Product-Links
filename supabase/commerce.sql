alter table public.products
    add column if not exists material_grams numeric(12, 3) not null default 0,
    add column if not exists material_rate numeric(12, 4) not null default 0,
    add column if not exists print_hours numeric(12, 3) not null default 0,
    add column if not exists machine_rate numeric(12, 4) not null default 0,
    add column if not exists electricity_kwh numeric(12, 4) not null default 0,
    add column if not exists electricity_rate numeric(12, 4) not null default 0,
    add column if not exists labor_hours numeric(12, 3) not null default 0,
    add column if not exists labor_rate numeric(12, 4) not null default 0,
    add column if not exists maintenance_cost numeric(12, 2) not null default 0,
    add column if not exists overhead_percent numeric(7, 3) not null default 0,
    add column if not exists markup_percent numeric(7, 3) not null default 0,
    add column if not exists shipping_cost numeric(12, 2) not null default 0;

do $$
begin
    if not exists (
        select 1 from pg_constraint
        where conname = 'products_print_metrics_nonnegative'
            and conrelid = 'public.products'::regclass
    ) then
        alter table public.products add constraint products_print_metrics_nonnegative check (
            material_grams >= 0 and material_rate >= 0 and print_hours >= 0 and machine_rate >= 0
            and electricity_kwh >= 0 and electricity_rate >= 0 and labor_hours >= 0 and labor_rate >= 0
            and maintenance_cost >= 0 and overhead_percent between 0 and 1000
            and markup_percent between 0 and 1000 and shipping_cost >= 0
        );
    end if;
end;
$$;

create table if not exists public.customers (
    id uuid primary key default gen_random_uuid(),
    name text not null check (char_length(btrim(name)) between 1 and 160),
    email text not null default '' check (char_length(email) <= 254),
    phone text not null default '' check (char_length(phone) <= 60),
    address text not null default '' check (char_length(address) <= 1000),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create table if not exists public.orders (
    id uuid primary key default gen_random_uuid(),
    order_number text not null unique,
    customer_id uuid references public.customers(id) on delete set null,
    status text not null default 'quoted'
        check (status in ('quoted', 'queued', 'printing', 'complete', 'delivered', 'cancelled')),
    due_date date,
    notes text not null default '' check (char_length(notes) <= 4000),
    currency text not null default 'INR' check (currency ~ '^[A-Z]{3}$'),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create table if not exists public.order_items (
    id uuid primary key default gen_random_uuid(),
    order_id uuid not null references public.orders(id) on delete cascade,
    product_id uuid references public.products(id) on delete set null,
    description text not null check (char_length(btrim(description)) between 1 and 300),
    quantity integer not null check (quantity between 1 and 100000),
    material_grams numeric(12, 3) not null default 0 check (material_grams >= 0),
    material_rate numeric(12, 4) not null default 0 check (material_rate >= 0),
    print_hours numeric(12, 3) not null default 0 check (print_hours >= 0),
    machine_rate numeric(12, 4) not null default 0 check (machine_rate >= 0),
    electricity_kwh numeric(12, 4) not null default 0 check (electricity_kwh >= 0),
    electricity_rate numeric(12, 4) not null default 0 check (electricity_rate >= 0),
    labor_hours numeric(12, 3) not null default 0 check (labor_hours >= 0),
    labor_rate numeric(12, 4) not null default 0 check (labor_rate >= 0),
    maintenance_cost numeric(12, 2) not null default 0 check (maintenance_cost >= 0),
    overhead_percent numeric(7, 3) not null default 0 check (overhead_percent between 0 and 1000),
    markup_percent numeric(7, 3) not null default 0 check (markup_percent between 0 and 1000),
    shipping_cost numeric(12, 2) not null default 0 check (shipping_cost >= 0),
    unit_cost_paise bigint not null check (unit_cost_paise >= 0),
    unit_price_paise bigint not null check (unit_price_paise >= 0),
    cost_breakdown jsonb not null default '{}'::jsonb,
    thumbnail_url text,
    created_at timestamptz not null default now()
);

create table if not exists public.pricing_settings (
    id boolean primary key default true check (id),
    currency text not null default 'INR' check (currency ~ '^[A-Z]{3}$'),
    tax_percent numeric(7, 3) not null default 0 check (tax_percent between 0 and 100),
    business_name text not null default '' check (char_length(business_name) <= 200),
    business_address text not null default '' check (char_length(business_address) <= 1000),
    invoice_prefix text not null default 'INV' check (invoice_prefix ~ '^[A-Za-z0-9-]{1,12}$'),
    material_rate numeric(12, 4) not null default 0 check (material_rate >= 0),
    machine_rate numeric(12, 4) not null default 0 check (machine_rate >= 0),
    electricity_rate numeric(12, 4) not null default 0 check (electricity_rate >= 0),
    printer_power_watts numeric(12, 3) not null default 100 check (printer_power_watts > 0),
    labor_rate numeric(12, 4) not null default 0 check (labor_rate >= 0),
    maintenance_cost numeric(12, 2) not null default 0 check (maintenance_cost >= 0),
    overhead_percent numeric(7, 3) not null default 0 check (overhead_percent between 0 and 1000),
    markup_percent numeric(7, 3) not null default 0 check (markup_percent between 0 and 1000),
    shipping_cost numeric(12, 2) not null default 0 check (shipping_cost >= 0),
    updated_at timestamptz not null default now()
);

insert into public.pricing_settings (
    id, currency, tax_percent, business_name, business_address, invoice_prefix,
    material_rate, machine_rate, electricity_rate, printer_power_watts, labor_rate,
    maintenance_cost, overhead_percent, markup_percent, shipping_cost
)
values (
    true, 'INR', 0, 'Kaalam Watches',
    '4C, 1st Main Road, PTC Quarters, Thoraipakka, Chennai 600097',
    'INV', 0.595, 3, 11.39, 100, 150, 3, 5, 30, 15
)
on conflict (id) do nothing;

update public.products as product
set material_rate = settings.material_rate,
    machine_rate = settings.machine_rate,
    electricity_rate = settings.electricity_rate,
    labor_rate = settings.labor_rate,
    maintenance_cost = settings.maintenance_cost,
    overhead_percent = settings.overhead_percent,
    markup_percent = settings.markup_percent,
    shipping_cost = settings.shipping_cost
from public.pricing_settings as settings
where settings.id = true
    and product.material_rate = 0
    and product.machine_rate = 0
    and product.electricity_rate = 0
    and product.labor_rate = 0
    and product.maintenance_cost = 0
    and product.overhead_percent = 0
    and product.markup_percent = 0
    and product.shipping_cost = 0;

create table if not exists public.invoices (
    id uuid primary key default gen_random_uuid(),
    order_id uuid not null references public.orders(id) on delete restrict,
    invoice_number text not null unique,
    status text not null default 'draft'
        check (status in ('draft', 'issued', 'partially_paid', 'paid', 'void')),
    issue_date date,
    due_date date,
    customer_snapshot jsonb not null,
    currency text not null check (currency ~ '^[A-Z]{3}$'),
    tax_percent numeric(7, 3) not null check (tax_percent between 0 and 100),
    subtotal_paise bigint not null check (subtotal_paise >= 0),
    tax_paise bigint not null check (tax_paise >= 0),
    total_paise bigint not null check (total_paise >= 0),
    paid_paise bigint not null default 0 check (paid_paise >= 0),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create table if not exists public.invoice_items (
    id uuid primary key default gen_random_uuid(),
    invoice_id uuid not null references public.invoices(id) on delete cascade,
    product_id uuid references public.products(id) on delete set null,
    description text not null,
    quantity integer not null check (quantity > 0),
    unit_price_paise bigint not null check (unit_price_paise >= 0),
    line_total_paise bigint not null check (line_total_paise >= 0),
    thumbnail_url text
);

create table if not exists public.invoice_payments (
    id uuid primary key default gen_random_uuid(),
    invoice_id uuid not null references public.invoices(id) on delete cascade,
    amount_paise bigint not null check (amount_paise > 0),
    paid_on date not null default current_date,
    note text not null default '' check (char_length(note) <= 1000)
);

create table if not exists public.invoice_number_sequences (
    prefix text not null,
    invoice_year integer not null,
    last_value bigint not null check (last_value > 0),
    primary key (prefix, invoice_year)
);

create sequence if not exists public.print_order_number_seq;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
    select exists (
        select 1 from public.admin_users where user_id = auth.uid()
    );
$$;

revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

alter table public.customers enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.pricing_settings enable row level security;
alter table public.invoices enable row level security;
alter table public.invoice_items enable row level security;
alter table public.invoice_payments enable row level security;
alter table public.invoice_number_sequences enable row level security;

revoke all on public.customers, public.orders, public.order_items, public.pricing_settings,
    public.invoices, public.invoice_items, public.invoice_payments, public.invoice_number_sequences
    from public, anon, authenticated;
grant select, insert, update, delete on public.customers, public.orders, public.order_items,
    public.invoices, public.invoice_items, public.invoice_payments to authenticated;
grant select, update on public.pricing_settings to authenticated;

drop policy if exists "Admins manage commerce customers" on public.customers;
create policy "Admins manage commerce customers" on public.customers
    for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Admins manage commerce orders" on public.orders;
create policy "Admins manage commerce orders" on public.orders
    for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Admins manage commerce order items" on public.order_items;
create policy "Admins manage commerce order items" on public.order_items
    for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Admins manage commerce pricing settings" on public.pricing_settings;
create policy "Admins manage commerce pricing settings" on public.pricing_settings
    for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Admins manage commerce invoices" on public.invoices;
create policy "Admins manage commerce invoices" on public.invoices
    for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Admins manage commerce invoice items" on public.invoice_items;
create policy "Admins manage commerce invoice items" on public.invoice_items
    for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Admins manage commerce invoice payments" on public.invoice_payments;
create policy "Admins manage commerce invoice payments" on public.invoice_payments
    for all to authenticated using (public.is_admin()) with check (public.is_admin());

revoke all on public.products from public, anon, authenticated;
grant select (id, title, description, images, sort_order, created_at) on public.products to anon;
grant select, insert, update, delete on public.products to authenticated;

drop policy if exists "Products are publicly readable" on public.products;
drop policy if exists "Products are readable by storefront visitors" on public.products;
create policy "Products are readable by storefront visitors" on public.products
    for select to anon using (true);

drop policy if exists "Admins can read products" on public.products;
create policy "Admins can read products" on public.products
    for select to authenticated using (public.is_admin());

drop policy if exists "Admins can add products" on public.products;
create policy "Admins can add products" on public.products
    for insert to authenticated with check (public.is_admin());

drop policy if exists "Admins can edit products" on public.products;
create policy "Admins can edit products" on public.products
    for update to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Admins can delete products" on public.products;
create policy "Admins can delete products" on public.products
    for delete to authenticated using (public.is_admin());

create or replace function public.get_public_product_estimates()
returns table (product_id uuid, estimated_price_paise bigint, currency text)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
    select
        product.id,
        round((
            (
                product.material_grams * settings.material_rate
                + product.print_hours * settings.machine_rate
                + product.print_hours * settings.printer_power_watts / 1000 * settings.electricity_rate
                + product.labor_hours * settings.labor_rate
                + settings.maintenance_cost
            )
            * (1 + settings.overhead_percent / 100)
            * (1 + settings.markup_percent / 100)
            * 100
        ))::bigint,
        settings.currency
    from public.products as product
    cross join public.pricing_settings as settings
    where settings.id = true;
$$;

revoke all on function public.get_public_product_estimates() from public, anon, authenticated;
grant execute on function public.get_public_product_estimates() to anon, authenticated;

create or replace function public.create_print_order(
    p_customer_id uuid,
    p_due_date date,
    p_notes text
)
returns public.orders
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_settings public.pricing_settings%rowtype;
    v_order public.orders%rowtype;
begin
    if not public.is_admin() then
        raise exception 'Administrator access is required.';
    end if;
    if p_customer_id is not null and not exists (
        select 1 from public.customers where id = p_customer_id
    ) then
        raise exception 'Customer not found.';
    end if;

    select * into strict v_settings from public.pricing_settings where id = true;
    insert into public.orders (order_number, customer_id, due_date, notes, currency)
    values (
        'ORD-' || lpad(nextval('public.print_order_number_seq')::text, 6, '0'),
        p_customer_id, p_due_date, coalesce(p_notes, ''), v_settings.currency
    )
    returning * into v_order;
    return v_order;
end;
$$;

create or replace function public.add_order_item(
    p_order_id uuid,
    p_product_id uuid,
    p_description text,
    p_quantity integer,
    p_material_grams numeric,
    p_material_rate numeric,
    p_print_hours numeric,
    p_machine_rate numeric,
    p_electricity_kwh numeric,
    p_electricity_rate numeric,
    p_labor_hours numeric,
    p_labor_rate numeric,
    p_maintenance_cost numeric,
    p_overhead_percent numeric,
    p_markup_percent numeric,
    p_shipping_cost numeric,
    p_thumbnail_url text
)
returns public.order_items
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_item public.order_items%rowtype;
    v_material bigint;
    v_machine bigint;
    v_electricity bigint;
    v_labor bigint;
    v_maintenance bigint;
    v_overhead bigint;
    v_shipping bigint;
    v_unit_cost bigint;
    v_markup bigint;
    v_unit_price bigint;
    v_direct numeric;
begin
    if not public.is_admin() then
        raise exception 'Administrator access is required.';
    end if;
    if p_quantity < 1 or p_quantity > 100000 or char_length(btrim(p_description)) not between 1 and 300 then
        raise exception 'Enter a valid description and quantity.';
    end if;
    if p_material_grams < 0 or p_material_rate < 0 or p_print_hours < 0 or p_machine_rate < 0
        or p_electricity_kwh < 0 or p_electricity_rate < 0 or p_labor_hours < 0 or p_labor_rate < 0
        or p_maintenance_cost < 0 or p_overhead_percent not between 0 and 1000
        or p_markup_percent not between 0 and 1000 or p_shipping_cost < 0 then
        raise exception 'Costing values must be non-negative and percentages within range.';
    end if;

    v_material := round(p_material_grams * p_material_rate * 100)::bigint;
    v_machine := round(p_print_hours * p_machine_rate * 100)::bigint;
    v_electricity := round(p_electricity_kwh * p_electricity_rate * 100)::bigint;
    v_labor := round(p_labor_hours * p_labor_rate * 100)::bigint;
    v_maintenance := round(p_maintenance_cost * 100)::bigint;
    v_direct := p_material_grams * p_material_rate + p_print_hours * p_machine_rate
        + p_electricity_kwh * p_electricity_rate + p_labor_hours * p_labor_rate + p_maintenance_cost;
    v_overhead := round(v_direct * p_overhead_percent)::bigint;
    v_shipping := round(p_shipping_cost * 100)::bigint;
    v_unit_cost := round((v_direct + v_direct * p_overhead_percent / 100 + p_shipping_cost) * 100)::bigint;
    v_markup := round(v_unit_cost * p_markup_percent / 100)::bigint;
    v_unit_price := v_unit_cost + v_markup;

    insert into public.order_items (
        order_id, product_id, description, quantity, material_grams, material_rate, print_hours,
        machine_rate, electricity_kwh, electricity_rate, labor_hours, labor_rate, maintenance_cost,
        overhead_percent, markup_percent, shipping_cost, unit_cost_paise, unit_price_paise,
        cost_breakdown, thumbnail_url
    )
    values (
        p_order_id, p_product_id, btrim(p_description), p_quantity, p_material_grams, p_material_rate,
        p_print_hours, p_machine_rate, p_electricity_kwh, p_electricity_rate, p_labor_hours, p_labor_rate,
        p_maintenance_cost, p_overhead_percent, p_markup_percent, p_shipping_cost, v_unit_cost,
        v_unit_price,
        jsonb_build_object(
            'material', v_material, 'machine', v_machine, 'electricity', v_electricity,
            'labor', v_labor, 'maintenance', v_maintenance, 'overhead', v_overhead,
            'shipping', v_shipping, 'unit_cost', v_unit_cost, 'markup', v_markup, 'unit_price', v_unit_price
        ),
        p_thumbnail_url
    )
    returning * into v_item;

    update public.orders set updated_at = now() where id = p_order_id;
    return v_item;
end;
$$;

create or replace function public.create_invoice(
    p_order_id uuid,
    p_tax_percent numeric,
    p_issue_now boolean
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_order public.orders%rowtype;
    v_settings public.pricing_settings%rowtype;
    v_customer_snapshot jsonb;
    v_item_count bigint;
    v_subtotal bigint;
    v_tax_percent numeric;
    v_tax bigint;
    v_total bigint;
    v_invoice_id uuid;
    v_year integer := extract(year from current_date)::integer;
    v_sequence bigint;
    v_invoice_number text;
begin
    if not public.is_admin() then
        raise exception 'Administrator access is required.';
    end if;
    select * into v_order from public.orders where id = p_order_id;
    if not found then
        raise exception 'Order not found.';
    end if;
    select * into strict v_settings from public.pricing_settings where id = true;
    select count(*), coalesce(sum(unit_price_paise * quantity), 0)
        into v_item_count, v_subtotal
        from public.order_items where order_id = p_order_id;
    if v_item_count = 0 then
        raise exception 'Add at least one priced item before invoicing.';
    end if;
    v_tax_percent := coalesce(p_tax_percent, v_settings.tax_percent);
    if v_tax_percent < 0 or v_tax_percent > 100 then
        raise exception 'Tax percentage must be between 0 and 100.';
    end if;
    v_tax := round(v_subtotal * v_tax_percent / 100)::bigint;
    v_total := v_subtotal + v_tax;

    select jsonb_build_object(
        'name', coalesce(c.name, 'Walk-in customer'),
        'email', coalesce(c.email, ''),
        'phone', coalesce(c.phone, ''),
        'address', coalesce(c.address, ''),
        'business_name', v_settings.business_name,
        'business_address', v_settings.business_address
    )
    into v_customer_snapshot
    from (select 1) source
    left join public.customers c on c.id = v_order.customer_id;

    insert into public.invoice_number_sequences as sequence_row (prefix, invoice_year, last_value)
    values (v_settings.invoice_prefix, v_year, 1)
    on conflict (prefix, invoice_year)
    do update set last_value = sequence_row.last_value + 1
    returning last_value into v_sequence;
    v_invoice_number := v_settings.invoice_prefix || '-' || v_year::text || '-' || lpad(v_sequence::text, 5, '0');

    insert into public.invoices (
        order_id, invoice_number, status, issue_date, due_date, customer_snapshot, currency,
        tax_percent, subtotal_paise, tax_paise, total_paise
    )
    values (
        p_order_id, v_invoice_number,
        case when coalesce(p_issue_now, true) then 'issued' else 'draft' end,
        case when coalesce(p_issue_now, true) then current_date else null end,
        v_order.due_date, v_customer_snapshot, v_order.currency,
        v_tax_percent, v_subtotal, v_tax, v_total
    )
    returning id into v_invoice_id;

    insert into public.invoice_items (
        invoice_id, product_id, description, quantity, unit_price_paise, line_total_paise, thumbnail_url
    )
    select v_invoice_id, product_id, description, quantity, unit_price_paise,
        unit_price_paise * quantity, thumbnail_url
    from public.order_items
    where order_id = p_order_id
    order by created_at, id;

    return v_invoice_id;
end;
$$;

create or replace function public.issue_invoice(p_invoice_id uuid)
returns public.invoices
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_invoice public.invoices%rowtype;
begin
    if not public.is_admin() then
        raise exception 'Administrator access is required.';
    end if;
    update public.invoices
    set status = 'issued', issue_date = current_date, updated_at = now()
    where id = p_invoice_id and status = 'draft'
    returning * into v_invoice;
    if not found then
        raise exception 'Invoice not found or is not a draft.';
    end if;
    return v_invoice;
end;
$$;

create or replace function public.record_invoice_payment(
    p_invoice_id uuid,
    p_amount_paise bigint,
    p_paid_on date,
    p_note text
)
returns public.invoice_payments
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_invoice public.invoices%rowtype;
    v_payment public.invoice_payments%rowtype;
    v_paid bigint;
begin
    if not public.is_admin() then
        raise exception 'Administrator access is required.';
    end if;
    select * into v_invoice from public.invoices where id = p_invoice_id for update;
    if not found then
        raise exception 'Invoice not found.';
    end if;
    if v_invoice.status in ('draft', 'void') then
        raise exception 'Payments can only be recorded on issued invoices.';
    end if;
    if p_amount_paise is null or p_amount_paise <= 0
        or p_amount_paise > v_invoice.total_paise - v_invoice.paid_paise then
        raise exception 'Payment must be positive and cannot exceed the outstanding balance.';
    end if;
    v_paid := v_invoice.paid_paise + p_amount_paise;
    insert into public.invoice_payments (invoice_id, amount_paise, paid_on, note)
    values (p_invoice_id, p_amount_paise, coalesce(p_paid_on, current_date), coalesce(p_note, ''))
    returning * into v_payment;
    update public.invoices
    set paid_paise = v_paid,
        status = case when v_paid = total_paise then 'paid' else 'partially_paid' end,
        updated_at = now()
    where id = p_invoice_id;
    return v_payment;
end;
$$;

create or replace function public.void_invoice(p_invoice_id uuid)
returns public.invoices
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_invoice public.invoices%rowtype;
begin
    if not public.is_admin() then
        raise exception 'Administrator access is required.';
    end if;
    select * into v_invoice from public.invoices where id = p_invoice_id for update;
    if not found then
        raise exception 'Invoice not found.';
    end if;
    if v_invoice.paid_paise > 0 or v_invoice.status in ('paid', 'partially_paid') then
        raise exception 'Refund or reconcile payments before voiding this invoice.';
    end if;
    update public.invoices set status = 'void', updated_at = now()
    where id = p_invoice_id returning * into v_invoice;
    return v_invoice;
end;
$$;

create or replace function public.set_invoice_item_thumbnail(
    p_invoice_item_id uuid,
    p_product_id uuid
)
returns public.invoice_items
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_thumbnail text;
    v_item public.invoice_items%rowtype;
begin
    if not public.is_admin() then
        raise exception 'Administrator access is required.';
    end if;
    select image into v_thumbnail
    from public.products p
    cross join lateral unnest(p.images) with ordinality as media(image, ordinal)
    where p.id = p_product_id and image !~* '\.mp4($|[?#])'
    order by ordinal
    limit 1;
    if v_thumbnail is null then
        raise exception 'The selected product has no photo.';
    end if;
    update public.invoice_items
    set product_id = p_product_id, thumbnail_url = v_thumbnail
    where id = p_invoice_item_id returning * into v_item;
    if not found then
        raise exception 'Invoice item not found.';
    end if;
    return v_item;
end;
$$;

revoke all on function public.create_print_order(uuid, date, text) from public, anon;
revoke all on function public.add_order_item(uuid, uuid, text, integer, numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric, text) from public, anon;
revoke all on function public.create_invoice(uuid, numeric, boolean) from public, anon;
revoke all on function public.issue_invoice(uuid) from public, anon;
revoke all on function public.record_invoice_payment(uuid, bigint, date, text) from public, anon;
revoke all on function public.void_invoice(uuid) from public, anon;
revoke all on function public.set_invoice_item_thumbnail(uuid, uuid) from public, anon;
grant execute on function public.create_print_order(uuid, date, text) to authenticated;
grant execute on function public.add_order_item(uuid, uuid, text, integer, numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric, text) to authenticated;
grant execute on function public.create_invoice(uuid, numeric, boolean) to authenticated;
grant execute on function public.issue_invoice(uuid) to authenticated;
grant execute on function public.record_invoice_payment(uuid, bigint, date, text) to authenticated;
grant execute on function public.void_invoice(uuid) to authenticated;
grant execute on function public.set_invoice_item_thumbnail(uuid, uuid) to authenticated;
