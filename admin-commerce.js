const ORDER_STATUSES = ['quoted', 'queued', 'printing', 'complete', 'delivered', 'cancelled'];
const USAGE_FIELDS = [
    ['material_grams', 'Material grams'],
    ['print_hours', 'Print hours'],
    ['electricity_kwh', 'Electricity kWh'],
    ['labor_hours', 'Labor hours']
];
const RATE_FIELDS = [
    ['material_rate', 'Material rate / gram'],
    ['machine_rate', 'Machine rate / hour'],
    ['electricity_rate', 'Electricity tariff / kWh'],
    ['labor_rate', 'Labor rate / hour'],
    ['maintenance_cost', 'Maintenance / print'],
    ['overhead_percent', 'Overhead %'],
    ['markup_percent', 'Markup %'],
    ['shipping_cost', 'Packaging / shipping']
];
const PRODUCT_FIELDS = 'id, title, images, material_grams, material_rate, print_hours, machine_rate, electricity_kwh, electricity_rate, labor_hours, labor_rate, maintenance_cost, overhead_percent, markup_percent, shipping_cost';

let client;
let currentUser;
let customers = [];
let products = [];
let orders = [];
let orderTotals = new Map();
let settings;
let selectedOrderId = '';
let invoiceReviewOpen = false;
let initialized = false;

const pageStatus = document.querySelector('#page-status');
const customerForm = document.querySelector('#customer-form');
const orderForm = document.querySelector('#order-form');
const customerSelect = document.querySelector('#order-customer');
const orderList = document.querySelector('#order-list');
const orderDetail = document.querySelector('#order-detail');
const customerStatus = document.querySelector('#customer-status');
const orderStatus = document.querySelector('#order-status');
const settingsForm = document.querySelector('#settings-form');
const settingsStatus = document.querySelector('#settings-status');

function node(tag, className = '', text = '') {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== '') element.textContent = text;
    return element;
}

async function reloadAfterOrderMutation(orderId, message) {
    try {
        await reloadOrders(orderId);
        status(pageStatus, message, false, true);
    } catch (error) {
        status(pageStatus, `${message} The change was saved, but order details could not be refreshed: ${error.message}`, true);
    }
}

function button(text, className, action) {
    const element = node('button', `button ${className}`, text);
    element.type = 'button';
    element.addEventListener('click', action);
    return element;
}

function status(element, message, isError = false, isSuccess = false) {
    element.textContent = message;
    element.classList.toggle('error', isError);
    element.classList.toggle('success', isSuccess && !isError);
}

function formValue(form, name) {
    return form.elements.namedItem(name).value.trim();
}

function setFormValue(form, name, value) {
    form.elements.namedItem(name).value = String(value ?? '');
}

function money(paise, currency = settings?.currency || 'INR') {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(Number(paise || 0) / 100);
}

function productPhoto(product) {
    return product?.images?.find((source) => {
        try {
            return typeof source === 'string' && !/\.mp4(?:$|[?#])/i.test(new URL(source, window.location.href).pathname);
        } catch {
            return false;
        }
    }) || '';
}

function resolveImage(source) {
    if (!source) return '';
    try {
        const url = new URL(source, window.location.href);
        return ['http:', 'https:'].includes(url.protocol) ? url.href : '';
    } catch {
        return '';
    }
}

function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, (character) => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
    })[character]);
}

function toPaise(value) {
    const amount = Number(value);
    if (!Number.isFinite(amount) || amount <= 0) throw new Error('Enter a payment amount greater than zero.');
    return Math.round(amount * 100);
}

function formatDate(value) {
    if (!value) return 'No date';
    const parsed = new Date(`${value}T00:00:00`);
    return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleDateString();
}

function localDateValue() {
    const date = new Date();
    date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
    return date.toISOString().slice(0, 10);
}

async function checked(query) {
    const { data, error } = await query;
    if (error) throw error;
    return data;
}

function showPanel(viewId) {
    document.querySelectorAll('.admin-view').forEach((view) => {
        view.hidden = view.id !== viewId;
    });
    document.querySelectorAll('[data-admin-view]').forEach((tab) => {
        if (tab.dataset.adminView === viewId) tab.setAttribute('aria-current', 'page');
        else tab.removeAttribute('aria-current');
    });
    if (viewId === 'orders-view' && !orders.length) {
        void reloadOrders().catch((error) => status(pageStatus, `Could not load print orders: ${error.message}`, true));
    }
}

async function loadSettings() {
    settings = await checked(client.from('pricing_settings').select('*').eq('id', true).single());
    document.querySelector('#admin-account-email').textContent = currentUser.email || 'Email unavailable';
    for (const [key, value] of Object.entries(settings)) {
        const input = settingsForm.elements.namedItem(key);
        if (input) input.value = String(value ?? '');
    }
    document.dispatchEvent(new CustomEvent('kaalam:pricing-updated', { detail: settings }));
}

async function loadCustomers() {
    customers = await checked(client.from('customers').select('id, name, email, phone, address').order('name', { ascending: true }));
    customerSelect.replaceChildren(new Option('Walk-in customer', ''));
    customers.forEach((customer) => {
        customerSelect.add(new Option(customer.name, customer.id));
    });
}

async function loadProducts() {
    products = await checked(client.from('products').select(PRODUCT_FIELDS).order('title', { ascending: true }));
}

function orderTotal(orderId) {
    return orderTotals.get(orderId) || { count: 0, total: 0 };
}

async function reloadOrders(preferredId = selectedOrderId) {
    const [orderRows, itemRows] = await Promise.all([
        checked(client.from('orders').select('id, order_number, customer_id, status, due_date, notes, currency, created_at, updated_at').order('created_at', { ascending: false })),
        checked(client.from('order_items').select('order_id, quantity, unit_price_paise'))
    ]);
    orders = orderRows;
    orderTotals = new Map();
    itemRows.forEach((item) => {
        const total = orderTotal(item.order_id);
        total.count += 1;
        total.total += Number(item.unit_price_paise) * Number(item.quantity);
        orderTotals.set(item.order_id, total);
    });
    renderOrderList();
    const targetId = orders.some((order) => order.id === preferredId) ? preferredId : orders[0]?.id || '';
    if (targetId) await selectOrder(targetId);
    else {
        selectedOrderId = '';
        orderDetail.replaceChildren(node('div', 'commerce-empty', 'Create an order to start tracking a print job.'));
    }
}

function renderOrderList() {
    orderList.replaceChildren();
    if (!orders.length) {
        orderList.appendChild(node('div', 'commerce-empty', 'No print orders yet. Create an order above.'));
        return;
    }

    orders.forEach((order) => {
        const customer = customers.find((entry) => entry.id === order.customer_id);
        const summary = orderTotal(order.id);
        const item = node('button', `order-list-button${order.id === selectedOrderId ? ' is-active' : ''}`);
        item.type = 'button';
        const top = node('span', 'order-list-top');
        top.append(node('strong', '', order.order_number), node('span', 'order-status', order.status.replaceAll('_', ' ')));
        const meta = node('span', 'order-list-meta');
        meta.append(
            node('span', '', customer?.name || 'Walk-in customer'),
            node('span', '', `${summary.count} ${summary.count === 1 ? 'item' : 'items'}`),
            node('span', '', money(summary.total, order.currency))
        );
        item.append(top, meta);
        item.addEventListener('click', () => {
            void selectOrder(order.id).catch((error) => status(pageStatus, `Could not load order: ${error.message}`, true));
        });
        orderList.appendChild(item);
    });
}

async function selectOrder(orderId) {
    selectedOrderId = orderId;
    invoiceReviewOpen = false;
    renderOrderList();
    const [order, items, invoices] = await Promise.all([
        checked(client.from('orders').select('*').eq('id', orderId).single()),
        checked(client.from('order_items').select('*').eq('order_id', orderId).order('created_at', { ascending: true })),
        checked(client.from('invoices').select('*').eq('order_id', orderId).order('created_at', { ascending: false }))
    ]);
    const customer = order.customer_id
        ? customers.find((entry) => entry.id === order.customer_id) || null
        : null;
    const invoiceDetails = await Promise.all(invoices.map(async (invoice) => {
        const [invoiceItems, payments] = await Promise.all([
            checked(client.from('invoice_items').select('*').eq('invoice_id', invoice.id)),
            checked(client.from('invoice_payments').select('*').eq('invoice_id', invoice.id).order('paid_on', { ascending: true }))
        ]);
        return { ...invoice, items: invoiceItems, payments };
    }));
    renderOrderDetail({ ...order, customer, items, invoices: invoiceDetails });
}

function appendLine(container, label, value, strong = false) {
    const line = node('div', 'invoice-line');
    line.append(node('span', '', label), node(strong ? 'strong' : 'span', '', value));
    container.appendChild(line);
}

function renderOrderDetail(order) {
    orderDetail.replaceChildren();
    const customer = order.customer;
    const heading = node('div', 'detail-heading');
    heading.append(node('h2', '', `${order.order_number} · Costing`));
    const statusSelect = node('select');
    statusSelect.setAttribute('aria-label', `Status for ${order.order_number}`);
    ORDER_STATUSES.forEach((value) => {
        const option = new Option(value.replaceAll('_', ' '), value, false, value === order.status);
        statusSelect.add(option);
    });
    statusSelect.addEventListener('change', () => {
        void updateOrderStatus(order.id, statusSelect.value);
    });
    heading.appendChild(statusSelect);
    orderDetail.appendChild(heading);

    const summary = node('div', 'commerce-form-grid');
    summary.append(
        node('p', 'commerce-muted', `Customer: ${customer?.name || 'Walk-in customer'}`),
        node('p', 'commerce-muted', `Due: ${formatDate(order.due_date)}`)
    );
    if (order.notes) summary.appendChild(node('p', 'commerce-muted wide', `Notes: ${order.notes}`));
    orderDetail.appendChild(summary);
    orderDetail.appendChild(node('p', 'detail-total', `Quoted total: ${money(orderTotal(order.id).total, order.currency)}`));

    const itemsHeading = node('h3', '', 'Print items');
    orderDetail.appendChild(itemsHeading);
    if (!order.items.length) {
        orderDetail.appendChild(node('div', 'commerce-empty', 'Add an item and its print usage to calculate a quote.'));
    }
    order.items.forEach((item) => {
        const card = node('article', 'commerce-item');
        const top = node('div', 'commerce-item-heading');
        top.append(
            node('strong', '', `${item.description} × ${item.quantity}`),
            node('span', 'commerce-muted', `${money(item.unit_cost_paise, order.currency)} cost · ${money(item.unit_price_paise, order.currency)} price`)
        );
        card.appendChild(top);
        const breakdown = node('div', 'cost-breakdown');
        Object.entries(item.cost_breakdown || {}).filter(([key]) => !['unit_cost', 'unit_price'].includes(key)).forEach(([key, value]) => {
            breakdown.appendChild(node('span', '', `${key.replaceAll('_', ' ')}: ${money(value, order.currency)}`));
        });
        card.appendChild(breakdown);
        orderDetail.appendChild(card);
    });

    orderDetail.appendChild(createOrderItemForm(order));
    orderDetail.appendChild(renderInvoiceArea(order));
}

async function updateOrderStatus(orderId, statusValue) {
    try {
        const updated = await checked(client.from('orders')
            .update({ status: statusValue, updated_at: new Date().toISOString() })
            .eq('id', orderId)
            .select('id')
            .single());
        if (!updated) throw new Error('Order status was not updated.');
    } catch (error) {
        status(pageStatus, `Could not update order status: ${error.message}`, true);
        try {
            await reloadOrders(orderId);
        } catch (reloadError) {
            status(pageStatus, `Could not refresh the order after the status update failed: ${reloadError.message}`, true);
        }
        return;
    }
    try {
        await reloadOrders(orderId);
        status(pageStatus, 'Print order status updated.', false, true);
    } catch (error) {
        status(pageStatus, `Order status was updated, but the order could not be refreshed: ${error.message}`, true);
    }
}

function createOrderItemForm(order) {
    const wrapper = node('section', 'commerce-item');
    wrapper.appendChild(node('h3', '', 'Add print item'));
    const form = node('form', 'commerce-form');
    const productLabel = node('label', '', 'Product preset');
    const productSelect = node('select');
    productSelect.name = 'product_id';
    productSelect.add(new Option('Manual item', ''));
    products.forEach((product) => productSelect.add(new Option(product.title, product.id)));
    productLabel.appendChild(productSelect);
    form.appendChild(productLabel);

    const description = addInput(form, 'Item description', 'description', 'text', { required: true, maxLength: 300, wide: true });
    const quantity = addInput(form, 'Quantity', 'quantity', 'number', { min: 1, step: 1, value: 1, required: true });
    const fields = {};
    USAGE_FIELDS.forEach(([key, label]) => {
        fields[key] = addInput(form, label, key, 'number', { min: 0, step: 'any', value: 0, required: true });
    });
    RATE_FIELDS.forEach(([key, label]) => {
        fields[key] = addInput(form, label, key, 'number', {
            min: 0,
            max: ['overhead_percent', 'markup_percent'].includes(key) ? 1000 : undefined,
            step: 'any',
            value: settings[key],
            required: true
        });
    });
    const electricityAutomatic = node('label', 'wide');
    const autoCheck = node('input');
    autoCheck.type = 'checkbox';
    autoCheck.checked = true;
    autoCheck.name = 'auto_electricity';
    electricityAutomatic.append(autoCheck, document.createTextNode(` Auto-calculate electricity from print hours (${settings.printer_power_watts} W)`));
    form.appendChild(electricityAutomatic);
    const submit = node('button', 'button button-primary', 'Save item & cost');
    submit.type = 'submit';
    form.appendChild(submit);
    wrapper.appendChild(form);

    function updateElectricity() {
        if (autoCheck.checked) {
            const calculated = Number(fields.print_hours.value || 0) * Number(settings.printer_power_watts) / 1000;
            fields.electricity_kwh.value = String(Math.round(calculated * 10000) / 10000);
        }
    }

    fields.print_hours.addEventListener('input', updateElectricity);
    autoCheck.addEventListener('change', () => {
        fields.electricity_kwh.readOnly = autoCheck.checked;
        updateElectricity();
    });
    fields.electricity_kwh.readOnly = true;
    productSelect.addEventListener('change', () => {
        const product = products.find((entry) => entry.id === productSelect.value);
        description.value = product?.title || '';
        USAGE_FIELDS.forEach(([key]) => {
            fields[key].value = String(product?.[key] ?? 0);
        });
        RATE_FIELDS.forEach(([key]) => {
            fields[key].value = String(product?.[key] ?? settings[key]);
        });
        updateElectricity();
    });
    form.addEventListener('submit', async (event) => {
        event.preventDefault();
        submit.disabled = true;
        status(pageStatus, 'Calculating and saving item...');
        try {
            const selected = products.find((entry) => entry.id === productSelect.value);
            const args = {
                p_order_id: order.id,
                p_product_id: productSelect.value || null,
                p_description: description.value.trim(),
                p_quantity: Number(quantity.value),
                p_material_grams: Number(fields.material_grams.value),
                p_material_rate: Number(fields.material_rate.value),
                p_print_hours: Number(fields.print_hours.value),
                p_machine_rate: Number(fields.machine_rate.value),
                p_electricity_kwh: Number(fields.electricity_kwh.value),
                p_electricity_rate: Number(fields.electricity_rate.value),
                p_labor_hours: Number(fields.labor_hours.value),
                p_labor_rate: Number(fields.labor_rate.value),
                p_maintenance_cost: Number(fields.maintenance_cost.value),
                p_overhead_percent: Number(fields.overhead_percent.value),
                p_markup_percent: Number(fields.markup_percent.value),
                p_shipping_cost: Number(fields.shipping_cost.value),
                p_thumbnail_url: selected ? productPhoto(selected) || null : null
            };
            const data = await checked(client.rpc('add_order_item', args));
            if (!data) throw new Error('The print item was not saved.');
            await reloadAfterOrderMutation(order.id, 'Print item saved and cost calculated.');
        } catch (error) {
            status(pageStatus, `Could not save print item: ${error.message}`, true);
        } finally {
            submit.disabled = false;
        }
    });
    return wrapper;
}

function addInput(parent, labelText, name, type, options = {}) {
    const label = node('label', options.wide ? 'wide' : '', labelText);
    const input = node('input');
    input.name = name;
    input.type = type;
    if (options.required) input.required = true;
    if (options.min !== undefined) input.min = String(options.min);
    if (options.max !== undefined) input.max = String(options.max);
    if (options.step !== undefined) input.step = String(options.step);
    if (options.value !== undefined) input.value = String(options.value);
    if (options.maxLength !== undefined) input.maxLength = options.maxLength;
    label.appendChild(input);
    parent.appendChild(label);
    return input;
}

function renderInvoiceArea(order) {
    const area = node('section', 'invoice-card');
    const heading = node('div', 'detail-heading');
    heading.append(node('h3', '', 'Invoices for this order'));
    if (order.items.length > 0) {
        heading.appendChild(button('Review & issue invoice', 'button-primary', () => {
            invoiceReviewOpen = !invoiceReviewOpen;
            renderOrderDetail(order);
        }));
    }
    area.appendChild(heading);
    if (invoiceReviewOpen && order.items.length > 0) {
        area.appendChild(renderInvoiceReview(order));
    }
    if (!order.invoices.length) {
        area.appendChild(node('div', 'commerce-empty', 'No invoices have been issued for this order.'));
    } else {
        order.invoices.forEach((invoice) => area.appendChild(renderInvoiceCard(invoice, order)));
    }
    return area;
}

function renderInvoiceReview(order) {
    const review = node('div', 'commerce-item');
    review.appendChild(node('h3', '', 'Review invoice'));
    const subtotal = order.items.reduce((sum, item) => sum + Number(item.unit_price_paise) * Number(item.quantity), 0);
    const taxField = addInput(review, 'Tax %', 'invoice_tax_percent', 'number', {
        min: 0,
        max: 100,
        step: 'any',
        value: settings.tax_percent,
        required: true
    });
    const amounts = node('div', 'cost-breakdown');
    const updateAmounts = () => {
        const taxPercent = Math.min(100, Math.max(0, Number(taxField.value) || 0));
        const tax = Math.round(subtotal * taxPercent / 100);
        amounts.replaceChildren(
            node('span', '', `Subtotal: ${money(subtotal, order.currency)}`),
            node('span', '', `Tax: ${money(tax, order.currency)}`),
            node('strong', '', `Total: ${money(subtotal + tax, order.currency)}`)
        );
    };
    taxField.addEventListener('input', updateAmounts);
    updateAmounts();
    review.appendChild(amounts);
    review.appendChild(node('p', 'section-note', `Business: ${settings.business_name || 'Business name not set'} · ${settings.business_address || 'Address not set'}`));
    const actions = node('div', 'invoice-actions');
    actions.append(
        button('Cancel', 'button-quiet', () => {
            invoiceReviewOpen = false;
            renderOrderDetail(order);
        }),
        button('Issue invoice', 'button-primary', async (event) => {
            const issueButton = event.currentTarget;
            issueButton.disabled = true;
            try {
                const taxPercent = Number(taxField.value);
                if (!Number.isFinite(taxPercent) || taxPercent < 0 || taxPercent > 100) {
                    throw new Error('Tax percentage must be between 0 and 100.');
                }
                const invoiceId = await checked(client.rpc('create_invoice', {
                    p_order_id: order.id,
                    p_tax_percent: taxPercent,
                    p_issue_now: true
                }));
                if (typeof invoiceId !== 'string') throw new Error('The invoice was not created.');
                invoiceReviewOpen = false;
                await reloadAfterOrderMutation(order.id, 'Invoice issued.');
            } catch (error) {
                status(pageStatus, `Could not issue invoice: ${error.message}`, true);
                issueButton.disabled = false;
            }
        })
    );
    review.appendChild(actions);
    return review;
}

function renderInvoiceCard(invoice, order) {
    const card = node('article', 'commerce-item');
    const heading = node('div', 'detail-heading');
    heading.append(
        node('strong', '', invoice.invoice_number),
        node('span', 'order-status', `${invoice.status.replaceAll('_', ' ')} · ${formatDate(invoice.issue_date)}`)
    );
    card.appendChild(heading);
    const snapshot = invoice.customer_snapshot || {};
    card.appendChild(node('p', 'commerce-muted', `Bill to: ${snapshot.name || 'Walk-in customer'} · ${snapshot.address || 'No billing address'}`));
    invoice.items.forEach((item) => {
        const line = node('div', 'invoice-line');
        line.append(
            node('span', '', `${item.description} × ${item.quantity}`),
            node('strong', '', money(item.line_total_paise, invoice.currency))
        );
        card.appendChild(line);
        if (item.thumbnail_url) {
            const imageUrl = resolveImage(item.thumbnail_url);
            if (imageUrl) {
                const image = node('img', 'product-thumb');
                image.src = imageUrl;
                image.alt = `${item.description} invoice photo`;
                card.appendChild(image);
            }
        } else {
            card.appendChild(createInvoicePhotoPicker(item));
        }
    });
    appendLine(card, 'Subtotal', money(invoice.subtotal_paise, invoice.currency));
    appendLine(card, `Tax (${invoice.tax_percent}%)`, money(invoice.tax_paise, invoice.currency));
    appendLine(card, 'Total', money(invoice.total_paise, invoice.currency), true);
    appendLine(card, 'Paid', money(invoice.paid_paise, invoice.currency));
    appendLine(card, 'Balance', money(invoice.total_paise - invoice.paid_paise, invoice.currency), true);

    invoice.payments.forEach((payment) => {
        card.appendChild(node('p', 'commerce-muted', `${formatDate(payment.paid_on)} · ${payment.note || 'Payment'} · ${money(payment.amount_paise, invoice.currency)}`));
    });

    const actions = node('div', 'invoice-actions');
    if (invoice.status === 'draft') {
        actions.appendChild(button('Issue draft', 'button-primary', async (event) => {
            await runInvoiceAction(event.currentTarget, async () => {
                await checked(client.rpc('issue_invoice', { p_invoice_id: invoice.id }));
                await reloadAfterOrderMutation(order.id, 'Invoice issued.');
            }, 'Could not issue invoice');
        }));
    }
    if (invoice.status !== 'draft') {
        actions.appendChild(button('Print / Save PDF', 'button-quiet', () => printInvoice(invoice)));
    }
    if (!['draft', 'void', 'paid', 'partially_paid'].includes(invoice.status) && Number(invoice.paid_paise) === 0) {
        actions.appendChild(button('Void invoice', 'button-quiet', async (event) => {
            if (!window.confirm(`Void invoice ${invoice.invoice_number}?`)) return;
            await runInvoiceAction(event.currentTarget, async () => {
                await checked(client.rpc('void_invoice', { p_invoice_id: invoice.id }));
                await reloadAfterOrderMutation(order.id, 'Invoice voided.');
            }, 'Could not void invoice');
        }));
    }
    if (invoice.status !== 'draft' && invoice.status !== 'void' && Number(invoice.paid_paise) < Number(invoice.total_paise)) {
        const paymentForm = node('form', 'invoice-payment-form');
        const amount = addInput(paymentForm, 'Record payment', 'amount', 'number', { min: 0.01, step: 0.01, required: true });
        const paidOn = addInput(paymentForm, 'Paid on', 'paid_on', 'date', { value: localDateValue(), required: true });
        const note = addInput(paymentForm, 'Note', 'note', 'text', { maxLength: 1000 });
        const save = node('button', 'button button-primary', 'Save payment');
        save.type = 'submit';
        paymentForm.appendChild(save);
        paymentForm.addEventListener('submit', async (event) => {
            event.preventDefault();
            save.disabled = true;
            try {
                const amountPaise = toPaise(amount.value);
                if (amountPaise > Number(invoice.total_paise) - Number(invoice.paid_paise)) {
                    throw new Error('Payment cannot exceed the outstanding balance.');
                }
                await checked(client.rpc('record_invoice_payment', {
                    p_invoice_id: invoice.id,
                    p_amount_paise: amountPaise,
                    p_paid_on: paidOn.value,
                    p_note: note.value.trim()
                }));
                await reloadAfterOrderMutation(order.id, 'Payment recorded.');
            } catch (error) {
                status(pageStatus, `Could not record payment: ${error.message}`, true);
                save.disabled = false;
            }
        });
        actions.appendChild(paymentForm);
    }
    card.appendChild(actions);
    return card;
}

function createInvoicePhotoPicker(item) {
    const controls = node('div', 'invoice-actions');
    const select = node('select');
    select.setAttribute('aria-label', `Choose product photo for ${item.description}`);
    select.add(new Option('Choose a product photo', ''));
    products.filter((product) => productPhoto(product)).forEach((product) => {
        select.add(new Option(product.title, product.id));
    });
    const apply = button('Use photo', 'button-quiet', async (event) => {
        if (!select.value) return;
        await runInvoiceAction(event.currentTarget, async () => {
            await checked(client.rpc('set_invoice_item_thumbnail', {
                p_invoice_item_id: item.id,
                p_product_id: select.value
            }));
            await reloadAfterOrderMutation(selectedOrderId, 'Invoice photo updated.');
        }, 'Could not set invoice photo');
    });
    apply.disabled = true;
    select.addEventListener('change', () => { apply.disabled = !select.value; });
    controls.append(select, apply);
    return controls;
}

async function runInvoiceAction(actionButton, action, errorLabel) {
    actionButton.disabled = true;
    try {
        await action();
    } catch (error) {
        status(pageStatus, `${errorLabel}: ${error.message}`, true);
        actionButton.disabled = false;
    }
}

function printInvoice(invoice) {
    const snapshot = invoice.customer_snapshot || {};
    const rows = invoice.items.map((item) => {
        const photo = resolveImage(item.thumbnail_url);
        const photoHtml = photo ? `<img class="item-photo" src="${escapeHtml(photo)}" alt="">` : '';
        return `<tr><td>${photoHtml}${escapeHtml(item.description)}</td><td>${Number(item.quantity)}</td><td>${escapeHtml(money(item.unit_price_paise, invoice.currency))}</td><td>${escapeHtml(money(item.line_total_paise, invoice.currency))}</td></tr>`;
    }).join('');
    const safeBanner = escapeHtml(new URL('banner.jpg', window.location.href).href);
    const safeLogo = escapeHtml(new URL('logo.jpg', window.location.href).href);
    const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(invoice.invoice_number)}</title><style>
        *{box-sizing:border-box}body{margin:0;padding:36px;color:#17202b;font:14px Arial,sans-serif}.invoice{max-width:780px;margin:0 auto}
        .banner{width:100%;max-height:150px;object-fit:cover}.head{display:flex;justify-content:space-between;align-items:center;margin:20px 0}
        .logo{width:80px;height:80px;object-fit:cover;border-radius:50%}h1{margin:0 0 6px;font-size:26px}.muted{color:#5d6875;line-height:1.55}
        table{width:100%;margin:24px 0;border-collapse:collapse}th,td{padding:10px 8px;border-bottom:1px solid #d5dbe2;text-align:left;vertical-align:middle}
        th{background:#f1f3f5}td:nth-child(n+2),th:nth-child(n+2){text-align:right}.item-photo{width:42px;height:56px;margin-right:8px;object-fit:cover;vertical-align:middle}
        .totals{width:min(100%,360px);margin-left:auto}.total{font-weight:bold;font-size:17px}.toolbar{margin-bottom:18px}
        @media print{body{padding:0}.toolbar{display:none}.invoice{max-width:none}}
    </style></head><body><main class="invoice"><div class="toolbar"><button onclick="window.print()">Print / Save as PDF</button></div>
    <img class="banner" src="${safeBanner}" alt=""><div class="head"><div><h1>Invoice ${escapeHtml(invoice.invoice_number)}</h1>
    <div class="muted">${escapeHtml(snapshot.business_name || 'Kaalam Watches')}<br>${escapeHtml(snapshot.business_address || '')}</div></div>
    <img class="logo" src="${safeLogo}" alt="KAALAM"></div>
    <p class="muted"><strong>Bill to:</strong> ${escapeHtml(snapshot.name || 'Walk-in customer')}<br>${escapeHtml(snapshot.email || '')}<br>${escapeHtml(snapshot.phone || '')}<br>${escapeHtml(snapshot.address || '')}</p>
    <p class="muted">Issue date: ${escapeHtml(formatDate(invoice.issue_date))} · Due date: ${escapeHtml(formatDate(invoice.due_date))}</p>
    <table><thead><tr><th>Item</th><th>Qty</th><th>Unit price</th><th>Amount</th></tr></thead><tbody>${rows}</tbody></table>
    <div class="totals"><p>Subtotal: ${escapeHtml(money(invoice.subtotal_paise, invoice.currency))}</p>
    <p>Tax (${escapeHtml(invoice.tax_percent)}%): ${escapeHtml(money(invoice.tax_paise, invoice.currency))}</p>
    <p class="total">Total: ${escapeHtml(money(invoice.total_paise, invoice.currency))}</p>
    <p>Paid: ${escapeHtml(money(invoice.paid_paise, invoice.currency))}</p>
    <p>Balance: ${escapeHtml(money(invoice.total_paise - invoice.paid_paise, invoice.currency))}</p></div>
    </main></body></html>`;
    const pdfWindow = window.open('', '_blank');
    if (!pdfWindow) {
        status(pageStatus, 'Allow pop-ups to print or save this invoice as a PDF.', true);
        return;
    }
    pdfWindow.opener = null;
    pdfWindow.document.open();
    pdfWindow.document.write(html);
    pdfWindow.document.close();
}

async function saveCustomer(event) {
    event.preventDefault();
    const submit = customerForm.querySelector('button[type="submit"]');
    submit.disabled = true;
    status(customerStatus, 'Saving customer...');
    try {
        await checked(client.from('customers').insert({
            name: formValue(customerForm, 'name'),
            email: formValue(customerForm, 'email'),
            phone: formValue(customerForm, 'phone'),
            address: formValue(customerForm, 'address')
        }));
        customerForm.reset();
        try {
            await loadCustomers();
        } catch (error) {
            status(customerStatus, `Customer was added, but the list could not be refreshed: ${error.message}`, true);
            return;
        }
        status(customerStatus, 'Customer added.', false, true);
    } catch (error) {
        status(customerStatus, `Could not add customer: ${error.message}`, true);
    } finally {
        submit.disabled = false;
    }
}

async function createOrder(event) {
    event.preventDefault();
    const submit = orderForm.querySelector('button[type="submit"]');
    submit.disabled = true;
    status(orderStatus, 'Creating print order...');
    try {
        const data = await checked(client.rpc('create_print_order', {
            p_customer_id: formValue(orderForm, 'customer_id') || null,
            p_due_date: formValue(orderForm, 'due_date') || null,
            p_notes: formValue(orderForm, 'notes')
        }));
        const created = Array.isArray(data) ? data[0] : data;
        if (!created?.id) throw new Error('The order was not created.');
        orderForm.reset();
        try {
            await reloadOrders(created.id);
        } catch (error) {
            status(orderStatus, `Created ${created.order_number}, but the order list could not be refreshed: ${error.message}`, true);
            return;
        }
        status(orderStatus, `Created ${created.order_number}.`, false, true);
    } catch (error) {
        status(orderStatus, `Could not create order: ${error.message}`, true);
    } finally {
        submit.disabled = false;
    }
}

async function saveSettings(event) {
    event.preventDefault();
    const submit = settingsForm.querySelector('button[type="submit"]');
    submit.disabled = true;
    status(settingsStatus, 'Saving settings...');
    try {
        const values = {
            currency: formValue(settingsForm, 'currency').toUpperCase(),
            tax_percent: Number(formValue(settingsForm, 'tax_percent')),
            business_name: formValue(settingsForm, 'business_name'),
            business_address: formValue(settingsForm, 'business_address'),
            invoice_prefix: formValue(settingsForm, 'invoice_prefix'),
            material_rate: Number(formValue(settingsForm, 'material_rate')),
            machine_rate: Number(formValue(settingsForm, 'machine_rate')),
            electricity_rate: Number(formValue(settingsForm, 'electricity_rate')),
            printer_power_watts: Number(formValue(settingsForm, 'printer_power_watts')),
            labor_rate: Number(formValue(settingsForm, 'labor_rate')),
            maintenance_cost: Number(formValue(settingsForm, 'maintenance_cost')),
            overhead_percent: Number(formValue(settingsForm, 'overhead_percent')),
            markup_percent: Number(formValue(settingsForm, 'markup_percent')),
            shipping_cost: Number(formValue(settingsForm, 'shipping_cost'))
        };
        if (!/^[A-Z]{3}$/.test(values.currency)) throw new Error('Currency must be a three-letter ISO code.');
        new Intl.NumberFormat(undefined, { style: 'currency', currency: values.currency });
        if (!/^[A-Za-z0-9-]{1,12}$/.test(values.invoice_prefix)) throw new Error('Invoice prefix may contain letters, numbers, and hyphens only.');
        Object.entries(values).forEach(([key, value]) => {
            if (typeof value === 'number' && (!Number.isFinite(value) || value < 0)) throw new Error(`${key.replaceAll('_', ' ')} must be a non-negative number.`);
        });
        if (values.tax_percent > 100 || values.overhead_percent > 1000 || values.markup_percent > 1000 || values.printer_power_watts <= 0) {
            throw new Error('Check tax, overhead, markup, and printer power values.');
        }
        const updated = await checked(client.from('pricing_settings')
            .update({ ...values, updated_at: new Date().toISOString() })
            .eq('id', true)
            .select('*')
            .single());
        settings = updated;
        document.dispatchEvent(new CustomEvent('kaalam:pricing-updated', { detail: settings }));
        status(settingsStatus, 'Settings saved. Existing orders and invoices are unchanged.', false, true);
    } catch (error) {
        status(settingsStatus, `Could not save settings: ${error.message}`, true);
    } finally {
        submit.disabled = false;
    }
}

export default async function initializeCommerceAdmin(supabaseClient, adminUser) {
    client = supabaseClient;
    currentUser = adminUser;
    if (!initialized) {
        document.querySelectorAll('[data-admin-view]').forEach((tab) => {
            tab.addEventListener('click', () => showPanel(tab.dataset.adminView));
        });
        customerForm.addEventListener('submit', saveCustomer);
        orderForm.addEventListener('submit', createOrder);
        settingsForm.addEventListener('submit', saveSettings);
        initialized = true;
    }
    await loadSettings();
    await Promise.all([loadCustomers(), loadProducts()]);
    await reloadOrders();
}
