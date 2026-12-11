import { isSupabaseConfigured, SUPABASE_ANON_KEY, SUPABASE_URL } from './supabase-config.js';
import initializeCommerceAdmin from './admin-commerce.js';
import initializeWatchAdmin from './admin-watch.js';

const loginPanel = document.querySelector('#login-panel');
const loginForm = document.querySelector('#login-form');
const loginStatus = document.querySelector('#login-status');
const dashboard = document.querySelector('#dashboard');
const pageStatus = document.querySelector('#page-status');
const productForm = document.querySelector('#product-form');
const formStatus = document.querySelector('#form-status');
const productList = document.querySelector('#product-list');
const titleInput = document.querySelector('#title');
const descriptionInput = document.querySelector('#description');
const imagesInput = document.querySelector('#images');
const imageGallery = document.querySelector('#image-gallery');
const galleryCount = document.querySelector('#gallery-count');
const saveButton = document.querySelector('#save-product');
const formHeading = document.querySelector('#form-heading');
const formSubheading = document.querySelector('#form-subheading');
const formMode = document.querySelector('#form-mode');
const cancelEditButton = document.querySelector('#cancel-edit');
const signOutButton = document.querySelector('#sign-out');
const productCount = document.querySelector('#product-count');
const todayVisitors = document.querySelector('#today-visitors');
const visitorCountList = document.querySelector('#visitor-count-list');
const visitorRefreshButton = document.querySelector('#visitor-refresh');
const excludeVisitorIpButton = document.querySelector('#exclude-visitor-ip');
const visitorStatus = document.querySelector('#visitor-status');
const cropDialog = document.querySelector('#crop-dialog');
const cropDialogHeading = document.querySelector('#crop-dialog-heading');
const cropCanvas = document.querySelector('#crop-canvas');
const cropContext = cropCanvas.getContext('2d');
const cropZoomInput = document.querySelector('#crop-zoom');
const cropZoomValue = document.querySelector('#crop-zoom-value');
const cropQueueCount = document.querySelector('#crop-queue-count');
const cropStatus = document.querySelector('#crop-status');
const cropConfirmButton = document.querySelector('#crop-confirm');
const productMetricFields = [
    'material_grams',
    'material_rate',
    'print_hours',
    'machine_rate',
    'electricity_kwh',
    'electricity_rate',
    'labor_hours',
    'labor_rate',
    'maintenance_cost',
    'overhead_percent',
    'markup_percent',
    'shipping_cost'
];
const productRateFields = [
    'material_rate',
    'machine_rate',
    'electricity_rate',
    'labor_rate',
    'maintenance_cost',
    'overhead_percent',
    'markup_percent',
    'shipping_cost'
];

let client;
let currentUser;
let products = [];
let pricingSettings = null;
let editingProductId = null;
let productRateDefaults = Object.fromEntries(productRateFields.map((field) => [field, 0]));
let printerPowerWatts = 100;
let galleryItems = [];
let cropQueue = [];
let currentCropTask = null;
let currentCropImage = null;
let currentCropUrl = null;
let cropZoom = 1;
let cropOffsetX = 0;
let cropOffsetY = 0;
let cropDrag = null;

const cropWidth = 300;
const cropHeight = 400;
const outputWidth = 900;
const outputHeight = 1200;
const maxImageSize = 8 * 1024 * 1024;
const maxVideoSize = 50 * 1024 * 1024;
const allowedImageTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);

function isVideoSource(source) {
    try {
        return /\.mp4$/i.test(new URL(source, window.location.href).pathname);
    } catch {
        return false;
    }
}

function isVideoFile(file) {
    return file.type === 'video/mp4';
}

function setStatus(element, message, isError = false, isSuccess = false) {
    element.textContent = message;
    element.classList.toggle('error', isError);
    element.classList.toggle('success', isSuccess && !isError);
}

function formatCurrencyAmount(amount, currency) {
    return new Intl.NumberFormat(undefined, {
        style: 'currency',
        currency,
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    }).format(amount);
}

function formatDuration(hours) {
    const totalMinutes = Math.round(hours * 60);
    const wholeHours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    return [wholeHours ? `${wholeHours}h` : '', minutes ? `${minutes}m` : '']
        .filter(Boolean)
        .join(' ') || '0m';
}

function calculateProductCostBreakdown(product) {
    if (!pricingSettings) return null;

    const values = [
        product.material_grams,
        product.print_hours,
        product.labor_hours,
        pricingSettings.material_rate,
        pricingSettings.machine_rate,
        pricingSettings.electricity_rate,
        pricingSettings.labor_rate,
        pricingSettings.maintenance_cost,
        pricingSettings.overhead_percent,
        pricingSettings.markup_percent,
        pricingSettings.shipping_cost,
        pricingSettings.printer_power_watts
    ].map(Number);
    if (values.some((value) => !Number.isFinite(value) || value < 0)) return null;

    const [
        materialGrams,
        printHours,
        laborHours,
        materialRate,
        machineRate,
        electricityRate,
        laborRate,
        maintenance,
        overheadPercent,
        markupPercent,
        shipping,
        printerPowerWatts
    ] = values;
    if (!pricingSettings.currency || printerPowerWatts === 0) return null;

    const material = materialGrams * materialRate;
    const machine = printHours * machineRate;
    const electricityKwh = printHours * printerPowerWatts / 1000;
    const electricity = electricityKwh * electricityRate;
    const labor = laborHours * laborRate;
    const directCost = material + machine + electricity + labor + maintenance;
    const overhead = directCost * overheadPercent / 100;
    const margin = (directCost + overhead) * markupPercent / 100;
    const estimatedPrice = Math.round((directCost + overhead + margin) * 100) / 100;

    return {
        currency: pricingSettings.currency,
        lines: [
            ['Material', material],
            [`Machine (${formatDuration(printHours)})`, machine],
            [`EB (${electricityKwh.toFixed(3)} kWh)`, electricity],
            [`Man-hours (${formatDuration(laborHours)})`, labor],
            ['Maintenance', maintenance],
            [`Overhead (${overheadPercent}%)`, overhead],
            ['Packaging / shipping', shipping],
            [`Margin / markup (${markupPercent}%)`, margin]
        ],
        estimatedPrice
    };
}

function showLogin(message = '') {
    loginPanel.hidden = false;
    dashboard.hidden = true;
    signOutButton.hidden = true;
    setStatus(loginStatus, message);
}

function showDashboard() {
    loginPanel.hidden = true;
    dashboard.hidden = false;
    signOutButton.hidden = false;
    setStatus(pageStatus, '');
}

function applyProductRateDefaults(values = productRateDefaults) {
    productRateFields.forEach((field) => {
        const input = productForm.elements.namedItem(field);
        input.value = String(values[field] ?? 0);
    });
    productForm.elements.namedItem('printer_power_watts').value = String(values.printer_power_watts ?? printerPowerWatts);
}

function getDurationControls(field) {
    return {
        hours: document.querySelector(`#${field.replace('_', '-')}`),
        minutes: document.querySelector(`#${field.replace('_', '-')}-minutes`)
    };
}

function syncDurationField(field) {
    const controls = getDurationControls(field);
    const hours = Number(controls.hours.value || 0);
    const minutes = Number(controls.minutes.value || 0);
    const totalHours = hours + minutes / 60;
    productForm.elements.namedItem(field).value = String(Number(totalHours.toFixed(3)));
}

function setDurationField(field, value) {
    const totalMinutes = Math.round(Number(value || 0) * 60);
    const controls = getDurationControls(field);
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    const minuteValue = String(minutes);

    controls.hours.value = String(hours);
    if (!Array.from(controls.minutes.options).some((option) => option.value === minuteValue)) {
        controls.minutes.add(new Option(`${minuteValue.padStart(2, '0')} min`, minuteValue));
    }
    controls.minutes.value = minuteValue;
    syncDurationField(field);
}

function updateProductElectricity() {
    const printHours = Number(productForm.elements.namedItem('print_hours').value || 0);
    const electricityKwh = printHours * printerPowerWatts / 1000;
    productForm.elements.namedItem('electricity_kwh').value = String(Math.round(electricityKwh * 10000) / 10000);
}

async function verifyAdministrator(user) {
    const { data, error } = await client
        .from('admin_users')
        .select('user_id')
        .eq('user_id', user.id)
        .maybeSingle();

    if (error) throw error;
    if (!data) {
        await client.auth.signOut();
        showLogin('This account is not authorized to manage products.');
        return false;
    }

    currentUser = user;
    showDashboard();
    try {
        await initializeCommerceAdmin(client, user);
        await loadProducts();
        await initializeWatchAdmin(client, user);
    } catch (loadError) {
        console.error('Unable to load admin data for this administrator.', loadError);
        setStatus(pageStatus, `Could not load admin data: ${loadError.message}`, true);
    }
    return true;
}

function renderVisitorCounts(rows) {
    const today = new Date().toISOString().slice(0, 10);
    const todayRow = rows.find((row) => row.visit_date === today);
    todayVisitors.textContent = String(todayRow ? todayRow.visitors : 0);
    visitorCountList.replaceChildren();

    if (rows.length === 0) {
        const emptyState = document.createElement('p');
        emptyState.className = 'commerce-empty';
        emptyState.textContent = 'No visitor data is available yet.';
        visitorCountList.appendChild(emptyState);
        return;
    }

    const dateFormatter = new Intl.DateTimeFormat(undefined, {
        weekday: 'short',
        year: 'numeric',
        month: 'short',
        day: 'numeric'
    });
    rows.forEach((row) => {
        const item = document.createElement('div');
        item.className = 'visitor-day-row';
        const date = document.createElement('span');
        date.textContent = dateFormatter.format(new Date(`${row.visit_date}T12:00:00`));
        const count = document.createElement('strong');
        count.textContent = String(row.visitors);
        item.append(date, count);
        visitorCountList.appendChild(item);
    });
}

async function loadVisitorCounts() {
    setStatus(visitorStatus, 'Loading visitor counts...');
    const { data, error } = await client.rpc('get_daily_visitor_counts', { p_days: 30 });
    if (error) throw error;
    renderVisitorCounts(data);
    setStatus(visitorStatus, '');
}

async function sendVisitorAction(action, accessToken) {
    const response = await fetch(`${SUPABASE_URL}/functions/v1/track-visitor`, {
        method: 'POST',
        headers: {
            apikey: SUPABASE_ANON_KEY,
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json'
        },
        body: JSON.stringify({ action })
    });
    let result = null;
    try {
        result = await response.json();
    } catch (error) {
        console.error('Visitor analytics returned an unreadable response.', error);
    }
    if (!response.ok) {
        throw new Error(result?.error || `Visitor analytics request failed (HTTP ${response.status}).`);
    }
    return result;
}

async function excludeCurrentVisitorIp() {
    excludeVisitorIpButton.disabled = true;
    setStatus(visitorStatus, 'Excluding your current network...');
    try {
        const { data, error } = await client.auth.getSession();
        if (error) throw error;
        if (!data.session) throw new Error('Your admin session has expired. Sign in again.');
        await sendVisitorAction('exclude', data.session.access_token);
        await loadVisitorCounts();
        setStatus(visitorStatus, 'This network is excluded from daily visitor totals.', false, true);
    } catch (error) {
        console.error('Unable to exclude the current network from visitor counts.', error);
        setStatus(visitorStatus, `Could not exclude this network: ${error.message}`, true);
    } finally {
        excludeVisitorIpButton.disabled = false;
    }
}

async function loadProducts() {
    setStatus(pageStatus, 'Loading products...');
    const { data, error } = await client
        .from('products')
        .select('id, title, description, images, sort_order, material_grams, material_rate, print_hours, machine_rate, electricity_kwh, electricity_rate, labor_hours, labor_rate, maintenance_cost, overhead_percent, markup_percent, shipping_cost')
        .order('sort_order', { ascending: true });

    if (error) throw error;
    products = data;
    renderProductList();
    setStatus(pageStatus, '');
}

function renderProductList() {
    productList.replaceChildren();
    productCount.textContent = String(products.length);

    if (products.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'empty-state';
        const icon = document.createElement('span');
        icon.className = 'empty-state-icon';
        icon.setAttribute('aria-hidden', 'true');
        icon.textContent = '＋';
        const message = document.createElement('p');
        message.textContent = 'Your catalogue is empty. Add your first product to get started.';
        empty.append(icon, message);
        productList.appendChild(empty);
        return;
    }

    products.forEach((product, index) => {
        const row = document.createElement('div');
        row.className = 'product-row';
        if (product.id === editingProductId) row.classList.add('is-editing');

        const position = document.createElement('span');
        position.className = 'product-position';
        position.textContent = String(index + 1).padStart(2, '0');
        position.setAttribute('aria-label', `Position ${index + 1}`);

        let thumbnail;
        if (product.images.length > 0) {
            const isVideo = isVideoSource(product.images[0]);
            thumbnail = document.createElement(isVideo ? 'video' : 'img');
            thumbnail.className = 'product-thumb';
            thumbnail.src = product.images[0];
            if (isVideo) {
                thumbnail.muted = true;
                thumbnail.playsInline = true;
                thumbnail.preload = 'metadata';
                thumbnail.setAttribute('aria-label', `${product.title} video thumbnail`);
            } else {
                thumbnail.alt = `${product.title} thumbnail`;
                thumbnail.loading = 'lazy';
            }
            thumbnail.addEventListener('error', () => {
                const placeholder = document.createElement('span');
                placeholder.className = 'product-thumb product-thumb-placeholder';
                placeholder.setAttribute('aria-label', 'Product media unavailable');
                placeholder.textContent = '◇';
                thumbnail.replaceWith(placeholder);
            }, { once: true });
        } else {
            thumbnail = document.createElement('span');
            thumbnail.className = 'product-thumb product-thumb-placeholder';
            thumbnail.setAttribute('aria-label', 'No product image');
            thumbnail.textContent = '◇';
        }

        const info = document.createElement('div');
        info.className = 'product-info';
        const name = document.createElement('span');
        name.className = 'product-row-title';
        name.textContent = product.title;

        const meta = document.createElement('div');
        meta.className = 'product-meta';
        const imageCount = document.createElement('span');
        imageCount.textContent = `${product.images.length} ${product.images.length === 1 ? 'item' : 'items'}`;
        meta.appendChild(imageCount);
        info.append(name, meta);

        const breakdown = document.createElement('div');
        breakdown.className = 'product-cost-breakdown';
        const costData = calculateProductCostBreakdown(product);
        if (costData) {
            costData.lines.forEach(([label, amount]) => {
                const item = document.createElement('span');
                item.className = 'product-cost-item';
                const costLabel = document.createElement('span');
                costLabel.className = 'product-cost-label';
                costLabel.textContent = label;
                const costAmount = document.createElement('strong');
                costAmount.textContent = formatCurrencyAmount(amount, costData.currency);
                item.append(costLabel, costAmount);
                breakdown.appendChild(item);
            });
            const total = document.createElement('span');
            total.className = 'product-cost-total';
            total.textContent = `Estimated price (excl. shipping): ${formatCurrencyAmount(costData.estimatedPrice, costData.currency)}`;
            breakdown.appendChild(total);
        } else {
            breakdown.textContent = 'Cost breakdown unavailable';
        }
        info.appendChild(breakdown);

        const actions = document.createElement('div');
        actions.className = 'product-actions';
        const up = document.createElement('button');
        up.type = 'button';
        up.className = 'button button-icon';
        up.textContent = '↑';
        up.setAttribute('aria-label', `Move ${product.title} up`);
        up.title = 'Move up';
        up.disabled = index === 0;
        up.addEventListener('click', () => moveProduct(index, -1));

        const down = document.createElement('button');
        down.type = 'button';
        down.className = 'button button-icon';
        down.textContent = '↓';
        down.setAttribute('aria-label', `Move ${product.title} down`);
        down.title = 'Move down';
        down.disabled = index === products.length - 1;
        down.addEventListener('click', () => moveProduct(index, 1));

        const edit = document.createElement('button');
        edit.type = 'button';
        edit.className = 'button edit-button';
        edit.textContent = 'Edit';
        edit.addEventListener('click', () => startEditing(product));

        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'button delete-button';
        remove.textContent = 'Delete';
        remove.setAttribute('aria-label', `Delete ${product.title}`);
        remove.addEventListener('click', () => deleteProduct(product, remove));

        actions.append(up, down, edit, remove);
        row.append(position, thumbnail, info, actions);
        productList.appendChild(row);
    });
}

function releaseGalleryPreviews() {
    galleryItems.forEach((item) => {
        if (item.previewUrl && item.previewUrl.startsWith('blob:')) URL.revokeObjectURL(item.previewUrl);
    });
}

function renderGallery() {
    imageGallery.replaceChildren();
    galleryCount.textContent = `Carousel order (${galleryItems.length})`;

    if (galleryItems.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'gallery-empty';
        empty.textContent = 'No media yet. Choose photos or videos above to start your carousel.';
        imageGallery.appendChild(empty);
        return;
    }

    galleryItems.forEach((item, index) => {
        const row = document.createElement('div');
        row.className = 'gallery-item';

        const position = document.createElement('span');
        position.className = 'gallery-position';
        position.textContent = String(index + 1).padStart(2, '0');
        position.setAttribute('aria-label', `Carousel position ${index + 1}`);

        const isVideo = item.kind === 'video';
        const thumbnail = document.createElement(isVideo ? 'video' : 'img');
        thumbnail.className = 'gallery-thumb';
        thumbnail.src = item.previewUrl;
        if (isVideo) {
            thumbnail.muted = true;
            thumbnail.playsInline = true;
            thumbnail.preload = 'metadata';
            thumbnail.setAttribute('aria-label', `Video ${index + 1} preview`);
        } else {
            thumbnail.alt = `Photo ${index + 1} preview`;
            thumbnail.loading = 'lazy';
        }

        const info = document.createElement('div');
        info.className = 'gallery-info';
        const name = document.createElement('span');
        name.className = 'gallery-name';
        name.textContent = isVideo ? 'MP4 video' : item.file ? 'Cropped photo' : `Photo ${index + 1}`;
        const ratio = document.createElement('span');
        ratio.className = 'gallery-ratio';
        ratio.textContent = isVideo ? 'Video' : item.file ? '3:4 crop' : 'Existing photo';
        info.append(name, ratio);

        const actions = document.createElement('div');
        actions.className = 'gallery-actions';
        const up = document.createElement('button');
        up.type = 'button';
        up.className = 'button';
        up.textContent = '↑';
        up.title = 'Move photo earlier in carousel';
        up.setAttribute('aria-label', `Move photo ${index + 1} earlier`);
        up.disabled = index === 0;
        up.addEventListener('click', () => moveGalleryImage(index, -1));

        const down = document.createElement('button');
        down.type = 'button';
        down.className = 'button';
        down.textContent = '↓';
        down.title = 'Move photo later in carousel';
        down.setAttribute('aria-label', `Move photo ${index + 1} later`);
        down.disabled = index === galleryItems.length - 1;
        down.addEventListener('click', () => moveGalleryImage(index, 1));

        if (!isVideo) {
            const crop = document.createElement('button');
            crop.type = 'button';
            crop.className = 'button crop-button';
            crop.textContent = 'Crop';
            crop.setAttribute('aria-label', `Crop photo ${index + 1} to 3 by 4`);
            crop.addEventListener('click', () => recropGalleryImage(item));
            actions.appendChild(crop);
        }

        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'button remove-image';
        remove.textContent = '×';
        remove.setAttribute('aria-label', `Remove photo ${index + 1}`);
        remove.addEventListener('click', () => removeGalleryImage(index));

        actions.prepend(up, down);
        actions.appendChild(remove);
        row.append(position, thumbnail, info, actions);
        imageGallery.appendChild(row);
    });
}

function moveGalleryImage(index, direction) {
    const nextIndex = index + direction;
    if (nextIndex < 0 || nextIndex >= galleryItems.length) return;

    const [item] = galleryItems.splice(index, 1);
    galleryItems.splice(nextIndex, 0, item);
    renderGallery();
}

function removeGalleryImage(index) {
    const [item] = galleryItems.splice(index, 1);
    if (item.previewUrl && item.previewUrl.startsWith('blob:')) URL.revokeObjectURL(item.previewUrl);
    renderGallery();
}

function cropTransform() {
    if (!currentCropImage || !currentCropImage.naturalWidth || !currentCropImage.naturalHeight) return null;

    const scale = Math.max(
        cropWidth / currentCropImage.naturalWidth,
        cropHeight / currentCropImage.naturalHeight
    ) * cropZoom;
    const width = currentCropImage.naturalWidth * scale;
    const height = currentCropImage.naturalHeight * scale;
    const x = Math.min(0, Math.max(cropWidth - width, (cropWidth - width) / 2 + cropOffsetX));
    const y = Math.min(0, Math.max(cropHeight - height, (cropHeight - height) / 2 + cropOffsetY));
    return { x, y, width, height };
}

function drawCropPreview() {
    const transform = cropTransform();
    if (!transform) return;

    cropContext.clearRect(0, 0, cropWidth, cropHeight);
    cropContext.drawImage(currentCropImage, transform.x, transform.y, transform.width, transform.height);
    cropContext.save();
    cropContext.strokeStyle = 'rgba(255, 255, 255, 0.42)';
    cropContext.lineWidth = 1;
    for (let third = 1; third < 3; third += 1) {
        const x = cropWidth * third / 3;
        const y = cropHeight * third / 3;
        cropContext.beginPath();
        cropContext.moveTo(x, 0);
        cropContext.lineTo(x, cropHeight);
        cropContext.moveTo(0, y);
        cropContext.lineTo(cropWidth, y);
        cropContext.stroke();
    }
    cropContext.restore();
}

function updateCropZoom() {
    cropZoom = Number(cropZoomInput.value);
    cropZoomValue.value = `${cropZoom.toFixed(1)}×`;
    cropZoomValue.textContent = cropZoomValue.value;
    drawCropPreview();
}

function closeCropFlow(message = '') {
    cropQueue = [];
    currentCropTask = null;
    currentCropImage = null;
    cropDrag = null;
    if (currentCropUrl) URL.revokeObjectURL(currentCropUrl);
    currentCropUrl = null;
    if (cropDialog.open) cropDialog.close();
    cropConfirmButton.disabled = false;
    setStatus(cropStatus, '');
    cropQueueCount.textContent = '';
    if (message) setStatus(formStatus, message);
}

function openNextCrop() {
    if (currentCropUrl) URL.revokeObjectURL(currentCropUrl);
    currentCropUrl = null;

    if (cropQueue.length === 0) {
        closeCropFlow();
        renderGallery();
        setStatus(formStatus, 'Media is ready. Arrange the carousel order, then save.');
        return;
    }

    currentCropTask = cropQueue.shift();
    if (currentCropTask.kind === 'video') {
        galleryItems.push({
            id: crypto.randomUUID(),
            file: currentCropTask.file,
            source: null,
            previewUrl: URL.createObjectURL(currentCropTask.file),
            kind: 'video'
        });
        renderGallery();
        openNextCrop();
        return;
    }

    currentCropUrl = URL.createObjectURL(currentCropTask.file);
    currentCropImage = new Image();
    cropZoom = 1;
    cropOffsetX = 0;
    cropOffsetY = 0;
    cropZoomInput.value = '1';
    updateCropZoom();
    cropDialogHeading.textContent = currentCropTask.replaceId ? 'Re-crop product photo' : 'Crop product photo';
    cropQueueCount.textContent = `${cropQueue.length + 1} item${cropQueue.length === 0 ? '' : 's'} remaining`;
    cropConfirmButton.disabled = true;
    setStatus(cropStatus, 'Loading photo...');

    currentCropImage.onload = () => {
        cropConfirmButton.disabled = false;
        setStatus(cropStatus, 'Drag the photo to adjust the crop.');
        drawCropPreview();
    };
    currentCropImage.onerror = () => {
        closeCropFlow();
        setStatus(formStatus, 'Could not open that image. Choose a JPEG, PNG, or WebP photo.', true);
    };
    currentCropImage.src = currentCropUrl;
}

function startCropFlow(tasks) {
    cropQueue = tasks;
    if (cropQueue.some((task) => task.kind !== 'video') && !cropDialog.open) cropDialog.showModal();
    openNextCrop();
}

function cancelCropFlow() {
    closeCropFlow('Cropping cancelled. Media already added to the list is kept.');
}

function exportCroppedPhoto() {
    return new Promise((resolve, reject) => {
        const transform = cropTransform();
        if (!transform) {
            reject(new Error('Wait for the photo to finish loading.'));
            return;
        }

        const output = document.createElement('canvas');
        output.width = outputWidth;
        output.height = outputHeight;
        const context = output.getContext('2d');
        if (!context) {
            reject(new Error('Your browser could not prepare the cropped image.'));
            return;
        }

        const outputScale = outputWidth / cropWidth;
        context.drawImage(
            currentCropImage,
            transform.x * outputScale,
            transform.y * outputScale,
            transform.width * outputScale,
            transform.height * outputScale
        );
        output.toBlob((blob) => {
            if (!blob) {
                reject(new Error('Could not create the cropped photo.'));
            } else if (!allowedImageTypes.has(blob.type)) {
                reject(new Error('Your browser could not export a supported image format.'));
            } else {
                resolve(blob);
            }
        }, 'image/webp', 0.9);
    });
}

async function confirmCrop() {
    if (!currentCropTask || !currentCropImage) return;
    const cropTask = currentCropTask;
    cropConfirmButton.disabled = true;
    setStatus(cropStatus, 'Preparing 3:4 image...');

    try {
        const blob = await exportCroppedPhoto();
        if (currentCropTask !== cropTask) return;
        if (blob.size > maxImageSize) throw new Error('The cropped photo is larger than 8 MB.');

        const baseName = cropTask.file.name.replace(/\.[^.]+$/, '') || 'product-photo';
        const extension = blob.type === 'image/png' ? 'png' : 'webp';
        const file = new File([blob], `${baseName}.${extension}`, { type: blob.type });
        const previewUrl = URL.createObjectURL(file);
        if (cropTask.replaceId) {
            const index = galleryItems.findIndex((item) => item.id === cropTask.replaceId);
            if (index === -1) {
                URL.revokeObjectURL(previewUrl);
                throw new Error('The photo being edited is no longer in the carousel.');
            }
            const previous = galleryItems[index];
            if (previous.previewUrl && previous.previewUrl.startsWith('blob:')) URL.revokeObjectURL(previous.previewUrl);
            galleryItems[index] = { ...previous, file, source: null, previewUrl, kind: 'image' };
        } else {
            galleryItems.push({ id: crypto.randomUUID(), file, source: null, previewUrl, kind: 'image' });
        }

        openNextCrop();
    } catch (error) {
        console.error('Unable to crop product photo.', error);
        cropConfirmButton.disabled = false;
        setStatus(cropStatus, error.message, true);
    }
}

function onMediaFilesSelected() {
    const files = Array.from(imagesInput.files || []);
    imagesInput.value = '';
    if (files.length === 0) return;

    try {
        validateFiles(files);
        startCropFlow(files.map((file) => ({
            file,
            replaceId: null,
            kind: isVideoFile(file) ? 'video' : 'image'
        })));
    } catch (error) {
        setStatus(formStatus, error.message, true);
    }
}

async function recropGalleryImage(item) {
    try {
        let file = item.file;
        if (!file) {
            const response = await fetch(item.source);
            if (!response.ok) throw new Error(`Could not load this photo for cropping (${response.status}).`);
            const blob = await response.blob();
            const type = blob.type.split(';')[0];
            if (!allowedImageTypes.has(type)) throw new Error('This photo cannot be cropped in the browser.');
            const name = item.source.split(/[?#]/)[0].split('/').pop() || 'product-photo';
            file = new File([blob], name, { type });
        }
        startCropFlow([{ file, replaceId: item.id }]);
    } catch (error) {
        console.error('Unable to load photo for recropping.', error);
        setStatus(formStatus, `Could not open photo cropper: ${error.message}`, true);
    }
}

function resetForm() {
    closeCropFlow();
    releaseGalleryPreviews();
    galleryItems = [];
    editingProductId = null;
    productForm.reset();
    setDurationField('print_hours', 0);
    setDurationField('labor_hours', 0);
    applyProductRateDefaults();
    updateProductElectricity();
    renderGallery();
    formHeading.textContent = 'Add a product';
    formSubheading.textContent = 'Add the details customers need to know.';
    formMode.textContent = '✦ New listing';
    saveButton.textContent = 'Add product';
    cancelEditButton.hidden = true;
    setStatus(formStatus, '');
    renderProductList();
}

function startEditing(product) {
    closeCropFlow();
    releaseGalleryPreviews();
    editingProductId = product.id;
    galleryItems = product.images.map((source) => ({
        id: crypto.randomUUID(),
        source,
        file: null,
        previewUrl: source,
        kind: isVideoSource(source) ? 'video' : 'image'
    }));
    titleInput.value = product.title;
    descriptionInput.value = product.description;
    productMetricFields.forEach((field) => {
        const input = productForm.elements.namedItem(field);
        input.value = String(product[field] ?? 0);
    });
    applyProductRateDefaults();
    setDurationField('print_hours', product.print_hours ?? 0);
    setDurationField('labor_hours', product.labor_hours ?? 0);
    updateProductElectricity();
    imagesInput.value = '';
    renderGallery();
    formHeading.textContent = 'Edit product';
    formSubheading.textContent = 'Update details, crop photos, or change carousel order.';
    formMode.textContent = '✎ Editing listing';
    saveButton.textContent = 'Save changes';
    cancelEditButton.hidden = false;
    setStatus(formStatus, 'Use the arrows to arrange the carousel. New photos are cropped to 3:4; MP4 videos are added directly.');
    renderProductList();
    productForm.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

async function moveProduct(index, direction) {
    const nextIndex = index + direction;
    if (nextIndex < 0 || nextIndex >= products.length) return;

    [products[index], products[nextIndex]] = [products[nextIndex], products[index]];
    renderProductList();
    setStatus(pageStatus, 'Saving product order...');

    try {
        const updates = products.map((product, sortOrder) =>
            client.from('products').update({ sort_order: sortOrder }).eq('id', product.id)
        );
        const results = await Promise.all(updates);
        const failed = results.find((result) => result.error);
        if (failed) throw failed.error;
        products = products.map((product, sortOrder) => ({ ...product, sort_order: sortOrder }));
        setStatus(pageStatus, 'Product order saved.', false, true);
    } catch (error) {
        console.error('Unable to save product order.', error);
        setStatus(pageStatus, `Could not save product order: ${error.message}`, true);
        try {
            await loadProducts();
        } catch (loadError) {
            console.error('Unable to reload product order.', loadError);
            setStatus(pageStatus, `Could not reload products: ${loadError.message}`, true);
        }
    }
}

function getStoredMediaPaths(images) {
    const projectOrigin = new URL(SUPABASE_URL).origin;
    const storagePrefix = '/storage/v1/object/public/product-images/';

    return images.flatMap((image) => {
        let url;
        try {
            url = new URL(image);
        } catch {
            return [];
        }

        if (url.origin !== projectOrigin || !url.pathname.startsWith(storagePrefix)) return [];
        const path = url.pathname.slice(storagePrefix.length);
        return path ? [path] : [];
    });
}

async function deleteProduct(product, button) {
    if (!window.confirm(`Delete "${product.title}" from your catalogue? This cannot be undone.`)) return;

    button.disabled = true;
    setStatus(pageStatus, `Deleting "${product.title}"...`);

    try {
        const { data, error } = await client
            .from('products')
            .delete()
            .eq('id', product.id)
            .select('id')
            .single();
        if (error) throw error;
        if (!data) throw new Error('The product was not deleted. Refresh the list and try again.');

        const remainingProducts = products.filter((item) => item.id !== product.id);
        products = remainingProducts;
        if (editingProductId === product.id) {
            resetForm();
        } else {
            renderProductList();
        }

        const remainingImages = new Set(remainingProducts.flatMap((item) => item.images));
        const unsharedImages = product.images.filter((image) => !remainingImages.has(image));
        let referencedMedia = new Set();
        if (unsharedImages.length > 0) {
            try {
                const [orderReferences, invoiceReferences] = await Promise.all([
                    client.from('order_items').select('thumbnail_url').in('thumbnail_url', unsharedImages),
                    client.from('invoice_items').select('thumbnail_url').in('thumbnail_url', unsharedImages)
                ]);
                if (orderReferences.error) throw orderReferences.error;
                if (invoiceReferences.error) throw invoiceReferences.error;
                referencedMedia = new Set([
                    ...orderReferences.data.map((item) => item.thumbnail_url),
                    ...invoiceReferences.data.map((item) => item.thumbnail_url)
                ]);
            } catch (referenceError) {
                console.error('Product was deleted, but referenced media could not be checked.', referenceError);
                setStatus(pageStatus, `Product deleted, but stored media was retained because order references could not be checked: ${referenceError.message}`, true);
                return;
            }
        }
        const pathsToRemove = getStoredMediaPaths(
            unsharedImages.filter((image) => !referencedMedia.has(image))
        );
        try {
            if (pathsToRemove.length > 0) {
                const { error: storageError } = await client.storage.from('product-images').remove(pathsToRemove);
                if (storageError) throw storageError;
            }
        } catch (storageError) {
            console.error('Product was deleted, but its stored photos could not be fully removed.', storageError);
            setStatus(pageStatus, `Product deleted, but some stored media could not be removed: ${storageError.message}`, true);
            return;
        }

        setStatus(pageStatus, 'Product deleted.', false, true);
    } catch (error) {
        console.error('Unable to delete product.', error);
        setStatus(pageStatus, `Could not delete product: ${error.message}`, true);
    } finally {
        button.disabled = false;
    }
}

function validateFiles(files) {
    if (files.length > 8) throw new Error('Choose no more than 8 media files at a time.');

    files.forEach((file) => {
        if (!allowedImageTypes.has(file.type) && !isVideoFile(file)) {
            throw new Error(`${file.name} is not a JPEG, PNG, WebP image, or MP4 video.`);
        }
        const maxSize = isVideoFile(file) ? maxVideoSize : maxImageSize;
        if (file.size > maxSize) {
            const sizeLimit = isVideoFile(file) ? '50 MB' : '8 MB';
            throw new Error(`${file.name} is larger than ${sizeLimit}.`);
        }
    });
}

async function saveGalleryMedia() {
    const mediaUrls = [];

    for (const item of galleryItems) {
        if (!item.file) {
            if (!item.source) throw new Error('A carousel item is missing its media data.');
            mediaUrls.push(item.source);
            continue;
        }

        const contentType = item.kind === 'video' ? 'video/mp4' : item.file.type;
        const extension = item.kind === 'video'
            ? 'mp4'
            : item.file.type === 'image/png' ? 'png' : 'webp';
        const path = `${currentUser.id}/${crypto.randomUUID()}.${extension}`;
        const { error } = await client.storage
            .from('product-images')
            .upload(path, item.file, { contentType, cacheControl: '31536000', upsert: false });

        if (error) {
            if (item.kind === 'video' && error.message.toLowerCase().includes('mime type video/mp4 is not supported')) {
                throw new Error('Supabase is still blocking MP4 uploads. Run supabase/enable-mp4-uploads.sql in your project SQL Editor, then try again.');
            }
            throw error;
        }
        const { data } = client.storage.from('product-images').getPublicUrl(path);
        mediaUrls.push(data.publicUrl);
    }

    return mediaUrls;
}

async function saveProduct(event) {
    event.preventDefault();
    const title = titleInput.value.trim();
    const description = descriptionInput.value.trim();

    try {
        if (!title || !description) throw new Error('Enter a product title and description.');
        if (galleryItems.length === 0) throw new Error('Add at least one photo to the carousel.');
        syncDurationField('print_hours');
        syncDurationField('labor_hours');
        updateProductElectricity();
        const metrics = {};
        productMetricFields.forEach((field) => {
            const value = Number(productForm.elements.namedItem(field).value);
            if (!Number.isFinite(value) || value < 0 || (['overhead_percent', 'markup_percent'].includes(field) && value > 1000)) {
                throw new Error(`Enter a valid non-negative value for ${field.replaceAll('_', ' ')}.`);
            }
            metrics[field] = value;
        });
        const existingProduct = products.find((product) => product.id === editingProductId);

        saveButton.disabled = true;
        saveButton.textContent = 'Saving...';
        setStatus(formStatus, 'Uploading media and saving carousel order...');
        const images = await saveGalleryMedia();
        const sortOrder = existingProduct
            ? existingProduct.sort_order
            : products.reduce((highest, product) => Math.max(highest, product.sort_order), -1) + 1;
        const values = { title, description, images, sort_order: sortOrder, ...metrics };

        const result = existingProduct
            ? await client.from('products').update(values).eq('id', existingProduct.id)
            : await client.from('products').insert(values);
        if (result.error) throw result.error;

        resetForm();
        try {
            await loadProducts();
        } catch (loadError) {
            console.error('Product was saved, but the list could not be refreshed.', loadError);
            setStatus(pageStatus, `Product was saved, but the product list could not be refreshed: ${loadError.message}`, true);
            return;
        }

        setStatus(pageStatus, existingProduct ? 'Product updated.' : 'Product added.', false, true);
    } catch (error) {
        console.error('Unable to save product.', error);
        setStatus(formStatus, `Could not save product: ${error.message}`, true);
    } finally {
        saveButton.disabled = false;
        saveButton.textContent = editingProductId ? 'Save changes' : 'Add product';
    }
}

document.addEventListener('kaalam:pricing-updated', (event) => {
    productRateDefaults = event.detail;
    pricingSettings = event.detail;
    printerPowerWatts = Number(event.detail.printer_power_watts);
    applyProductRateDefaults();
    updateProductElectricity();
    if (products.length > 0) {
        void loadProducts().catch((error) => {
            console.error('Settings were updated, but product costs could not be refreshed.', error);
            setStatus(pageStatus, `Settings were updated, but product costs could not be refreshed: ${error.message}`, true);
        });
    }
});

async function initialize() {
    if (!isSupabaseConfigured) {
        setStatus(pageStatus, 'Admin is not configured. Follow SUPABASE_SETUP.md to connect Supabase.', true);
        return;
    }

    try {
        const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm');
        client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
            auth: { autoRefreshToken: true, persistSession: true, detectSessionInUrl: true }
        });
        const { data, error } = await client.auth.getSession();
        if (error) throw error;

        if (data.session) {
            await verifyAdministrator(data.session.user);
        } else {
            showLogin();
        }
    } catch (error) {
        console.error('Unable to initialize the admin screen.', error);
        showLogin();
        setStatus(pageStatus, `Admin setup failed: ${error.message}`, true);
    }
}

loginForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const formData = new FormData(loginForm);
    const email = String(formData.get('email') || '').trim();
    const password = String(formData.get('password') || '');
    const button = loginForm.querySelector('button[type="submit"]');
    button.disabled = true;
    setStatus(loginStatus, 'Signing in...');

    try {
        const { data, error } = await client.auth.signInWithPassword({ email, password });
        if (error) throw error;
        await verifyAdministrator(data.user);
    } catch (error) {
        console.error('Admin sign-in failed.', error);
        setStatus(loginStatus, `Sign-in failed: ${error.message}`, true);
    } finally {
        button.disabled = false;
    }
});

signOutButton.addEventListener('click', async () => {
    try {
        const { error } = await client.auth.signOut();
        if (error) throw error;
        currentUser = null;
        showLogin('You have signed out.');
    } catch (error) {
        console.error('Admin sign-out failed.', error);
        setStatus(pageStatus, `Could not sign out: ${error.message}`, true);
    }
});

document.querySelector('[data-admin-view="visitors-view"]').addEventListener('click', () => {
    void loadVisitorCounts().catch((error) => {
        console.error('Unable to load visitor counts.', error);
        setStatus(visitorStatus, `Could not load visitor counts: ${error.message}`, true);
    });
});
visitorRefreshButton.addEventListener('click', () => {
    void loadVisitorCounts().catch((error) => {
        console.error('Unable to refresh visitor counts.', error);
        setStatus(visitorStatus, `Could not refresh visitor counts: ${error.message}`, true);
    });
});
excludeVisitorIpButton.addEventListener('click', excludeCurrentVisitorIp);

productForm.addEventListener('submit', saveProduct);
['print_hours', 'labor_hours'].forEach((field) => {
    const controls = getDurationControls(field);
    const updateDuration = () => {
        syncDurationField(field);
        if (field === 'print_hours') updateProductElectricity();
    };
    controls.hours.addEventListener('input', updateDuration);
    controls.minutes.addEventListener('change', updateDuration);
});
imagesInput.addEventListener('change', onMediaFilesSelected);
cropZoomInput.addEventListener('input', updateCropZoom);
cropConfirmButton.addEventListener('click', confirmCrop);
document.querySelector('#crop-close').addEventListener('click', cancelCropFlow);
document.querySelector('#crop-cancel').addEventListener('click', cancelCropFlow);
document.querySelector('#crop-reset').addEventListener('click', () => {
    cropZoomInput.value = '1';
    cropZoom = 1;
    cropOffsetX = 0;
    cropOffsetY = 0;
    updateCropZoom();
});
cropDialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    cancelCropFlow();
});
cropCanvas.addEventListener('pointerdown', (event) => {
    if (!currentCropImage) return;
    event.preventDefault();
    cropCanvas.setPointerCapture(event.pointerId);
    cropDrag = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        offsetX: cropOffsetX,
        offsetY: cropOffsetY,
        rect: cropCanvas.getBoundingClientRect()
    };
});
cropCanvas.addEventListener('pointermove', (event) => {
    if (!cropDrag || cropDrag.pointerId !== event.pointerId) return;
    cropOffsetX = cropDrag.offsetX + (event.clientX - cropDrag.startX) * cropWidth / cropDrag.rect.width;
    cropOffsetY = cropDrag.offsetY + (event.clientY - cropDrag.startY) * cropHeight / cropDrag.rect.height;
    drawCropPreview();
});
cropCanvas.addEventListener('pointerup', () => { cropDrag = null; });
cropCanvas.addEventListener('pointercancel', () => { cropDrag = null; });
document.querySelector('#new-product').addEventListener('click', () => {
    resetForm();
    document.querySelector('#editor').scrollIntoView({ behavior: 'smooth', block: 'start' });
    titleInput.focus({ preventScroll: true });
});
cancelEditButton.addEventListener('click', resetForm);

initialize();
