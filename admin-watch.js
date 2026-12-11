import { SUPABASE_URL } from './supabase-config.js';

const watchForm = document.querySelector('#watch-form');
const watchList = document.querySelector('#watch-list');
const watchStatus = document.querySelector('#watch-admin-status');
const watchFormStatus = document.querySelector('#watch-form-status');
const watchPhotosInput = document.querySelector('#watch-photos');
const watchImageGallery = document.querySelector('#watch-image-gallery');
const watchSaveButton = document.querySelector('#save-watch');
const watchCancelButton = document.querySelector('#cancel-watch-edit');
const watchFormHeading = document.querySelector('#watch-form-heading');

let client;
let adminUser;
let watches = [];
let editingWatchId = null;
let watchImages = [];
let initialized = false;

const allowedImageTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);
const maxImageSize = 8 * 1024 * 1024;
const maxImageCount = 8;

function setWatchStatus(element, message, isError = false, isSuccess = false) {
    element.textContent = message;
    element.classList.toggle('error', isError);
    element.classList.toggle('success', isSuccess);
}

function formatPurchaseCost(value) {
    if (value === null || value === undefined || value === '') return 'Cost not set';
    return new Intl.NumberFormat('en-IN', {
        style: 'currency',
        currency: 'INR',
        maximumFractionDigits: 2
    }).format(Number(value));
}

function getAffiliateUrl(value, label) {
    const trimmed = value.trim();
    if (!trimmed) return null;
    if (trimmed.length > 2048) throw new Error(`${label} URL must be 2048 characters or fewer.`);
    let url;
    try {
        url = new URL(trimmed);
    } catch {
        throw new Error(`Enter a valid ${label} affiliate URL.`);
    }
    if (url.protocol !== 'https:') throw new Error(`${label} affiliate URLs must use HTTPS.`);
    return url.href;
}

function getStoredMediaPaths(urls) {
    const projectOrigin = new URL(SUPABASE_URL).origin;
    const storagePrefix = '/storage/v1/object/public/product-images/';
    return urls.flatMap((source) => {
        try {
            const url = new URL(source, window.location.href);
            if (url.origin !== projectOrigin || !url.pathname.startsWith(storagePrefix)) return [];
            return [decodeURIComponent(url.pathname.slice(storagePrefix.length))];
        } catch {
            return [];
        }
    });
}

function clearTemporaryPreviews() {
    watchImages.forEach((item) => {
        if (item.file && item.preview) URL.revokeObjectURL(item.preview);
    });
}

function renderWatchImages() {
    watchImageGallery.replaceChildren();
    watchImages.forEach((item, index) => {
        const row = document.createElement('div');
        row.className = 'watch-image-row';
        const image = document.createElement('img');
        image.className = 'watch-image-thumb';
        image.src = item.preview;
        image.alt = `Watch photo ${index + 1}`;
        const name = document.createElement('span');
        name.className = 'watch-image-name';
        name.textContent = item.file ? item.file.name : `Photo ${index + 1}`;
        const actions = document.createElement('div');
        actions.className = 'watch-image-actions';
        const moveUp = document.createElement('button');
        moveUp.className = 'button watch-image-move';
        moveUp.type = 'button';
        moveUp.textContent = '↑';
        moveUp.disabled = index === 0;
        moveUp.setAttribute('aria-label', `Move photo ${index + 1} up`);
        moveUp.addEventListener('click', () => moveWatchImage(index, -1));
        const moveDown = document.createElement('button');
        moveDown.className = 'button watch-image-move';
        moveDown.type = 'button';
        moveDown.textContent = '↓';
        moveDown.disabled = index === watchImages.length - 1;
        moveDown.setAttribute('aria-label', `Move photo ${index + 1} down`);
        moveDown.addEventListener('click', () => moveWatchImage(index, 1));
        const remove = document.createElement('button');
        remove.className = 'button watch-image-remove';
        remove.type = 'button';
        remove.textContent = 'Remove';
        remove.setAttribute('aria-label', `Remove watch photo ${index + 1}`);
        remove.addEventListener('click', () => {
            if (item.file) URL.revokeObjectURL(item.preview);
            watchImages.splice(index, 1);
            renderWatchImages();
        });
        actions.append(moveUp, moveDown, remove);
        row.append(image, name, actions);
        watchImageGallery.appendChild(row);
    });
}

function moveWatchImage(index, offset) {
    const targetIndex = index + offset;
    if (targetIndex < 0 || targetIndex >= watchImages.length) return;
    const [image] = watchImages.splice(index, 1);
    watchImages.splice(targetIndex, 0, image);
    renderWatchImages();
    const targetRow = watchImageGallery.children[targetIndex];
    const preferredButton = targetRow.querySelectorAll('.watch-image-move')[offset < 0 ? 0 : 1];
    const focusTarget = preferredButton.disabled
        ? targetRow.querySelector('.watch-image-remove')
        : preferredButton;
    focusTarget.focus();
    setWatchStatus(watchFormStatus, `Photo moved to position ${targetIndex + 1}.`);
}

function validateSelectedImages(files) {
    if (watchImages.length + files.length > maxImageCount) {
        throw new Error(`Choose no more than ${maxImageCount} photos in total.`);
    }
    files.forEach((file) => {
        if (!allowedImageTypes.has(file.type)) {
            throw new Error(`${file.name} is not a JPEG, PNG, or WebP image.`);
        }
        if (file.size > maxImageSize) {
            throw new Error(`${file.name} is larger than 8 MB.`);
        }
    });
}

function onWatchPhotosSelected() {
    const files = Array.from(watchPhotosInput.files || []);
    try {
        validateSelectedImages(files);
        files.forEach((file) => {
            watchImages.push({
                file,
                preview: URL.createObjectURL(file)
            });
        });
        renderWatchImages();
        setWatchStatus(watchFormStatus, '');
    } catch (error) {
        setWatchStatus(watchFormStatus, error.message, true);
    } finally {
        watchPhotosInput.value = '';
    }
}

function renderWatchList() {
    watchList.replaceChildren();
    if (watches.length === 0) {
        const empty = document.createElement('p');
        empty.className = 'empty-state';
        empty.textContent = 'No watches yet. Add a watch or run the watch collection setup SQL to import the CSV drafts.';
        watchList.appendChild(empty);
        return;
    }

    watches.forEach((watch) => {
        const row = document.createElement('article');
        row.className = 'watch-admin-row';
        if (watch.id === editingWatchId) row.classList.add('is-editing');
        const thumbnail = watch.images.length
            ? document.createElement('img')
            : document.createElement('span');
        thumbnail.className = watch.images.length
            ? 'product-thumb watch-admin-thumb'
            : 'product-thumb product-thumb-placeholder watch-admin-thumb';
        if (watch.images.length) {
            thumbnail.src = watch.images[0];
            thumbnail.alt = `${watch.title} thumbnail`;
        } else {
            thumbnail.textContent = '⌚';
            thumbnail.setAttribute('aria-label', 'No watch photo');
        }

        const info = document.createElement('div');
        info.className = 'product-info';
        const title = document.createElement('strong');
        title.className = 'product-row-title';
        title.textContent = watch.title;
        const meta = document.createElement('div');
        meta.className = 'product-meta';
        [
            watch.brand,
            watch.is_published ? 'Published' : 'Draft',
            `${watch.images.length} ${watch.images.length === 1 ? 'photo' : 'photos'}`,
            formatPurchaseCost(watch.purchase_cost)
        ].forEach((value) => {
            const item = document.createElement('span');
            item.textContent = value;
            meta.appendChild(item);
        });
        info.append(title, meta);

        const actions = document.createElement('div');
        actions.className = 'watch-admin-actions';
        const edit = document.createElement('button');
        edit.className = 'button edit-button';
        edit.type = 'button';
        edit.textContent = 'Edit';
        edit.addEventListener('click', () => startEditingWatch(watch));
        const remove = document.createElement('button');
        remove.className = 'button delete-button';
        remove.type = 'button';
        remove.textContent = 'Delete';
        remove.addEventListener('click', () => {
            void deleteWatch(watch, remove);
        });
        actions.append(edit, remove);
        row.append(thumbnail, info, actions);
        watchList.appendChild(row);
    });
}

async function loadWatches() {
    setWatchStatus(watchStatus, 'Loading watch collection...');
    const { data, error } = await client
        .from('watch_collection')
        .select('*')
        .order('sort_order', { ascending: true })
        .order('created_at', { ascending: true });
    if (error) throw error;
    watches = data || [];
    renderWatchList();
    setWatchStatus(watchStatus, `${watches.length} ${watches.length === 1 ? 'watch' : 'watches'} loaded.`);
}

function resetWatchForm() {
    clearTemporaryPreviews();
    watchForm.reset();
    watchImages = [];
    editingWatchId = null;
    watchFormHeading.textContent = 'Add a watch';
    watchSaveButton.textContent = 'Add watch';
    watchCancelButton.hidden = true;
    const nextOrder = watches.reduce((highest, watch) => Math.max(highest, watch.sort_order), -1) + 1;
    watchForm.elements.namedItem('sort_order').value = String(nextOrder);
    renderWatchImages();
    renderWatchList();
    setWatchStatus(watchFormStatus, '');
}

function startEditingWatch(watch) {
    clearTemporaryPreviews();
    watchImages = watch.images.map((source) => ({
        file: null,
        source,
        preview: source
    }));
    editingWatchId = watch.id;
    watchForm.elements.namedItem('brand').value = watch.brand;
    watchForm.elements.namedItem('title').value = watch.title;
    watchForm.elements.namedItem('description').value = watch.description;
    watchForm.elements.namedItem('purchase_cost').value = watch.purchase_cost ?? '';
    watchForm.elements.namedItem('sort_order').value = String(watch.sort_order);
    watchForm.elements.namedItem('amazon_affiliate_url').value = watch.amazon_affiliate_url || '';
    watchForm.elements.namedItem('flipkart_affiliate_url').value = watch.flipkart_affiliate_url || '';
    watchForm.elements.namedItem('myntra_affiliate_url').value = watch.myntra_affiliate_url || '';
    watchForm.elements.namedItem('is_published').checked = watch.is_published;
    watchFormHeading.textContent = 'Edit watch';
    watchSaveButton.textContent = 'Save changes';
    watchCancelButton.hidden = false;
    renderWatchImages();
    renderWatchList();
    setWatchStatus(watchFormStatus, '');
    document.querySelector('#watch-editor').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

async function uploadWatchImages() {
    const imageUrls = [];
    const uploadedPaths = [];
    try {
        for (const item of watchImages) {
            if (!item.file) {
                if (!item.source) throw new Error('A watch photo is missing its source.');
                imageUrls.push(item.source);
                continue;
            }
            const extension = item.file.type === 'image/png' ? 'png' : item.file.type === 'image/webp' ? 'webp' : 'jpg';
            const path = `${adminUser.id}/watches/${crypto.randomUUID()}.${extension}`;
            const { error } = await client.storage
                .from('product-images')
                .upload(path, item.file, {
                    contentType: item.file.type,
                    cacheControl: '31536000',
                    upsert: false
                });
            if (error) throw error;
            uploadedPaths.push(path);
            const { data } = client.storage.from('product-images').getPublicUrl(path);
            imageUrls.push(data.publicUrl);
        }
        return { imageUrls, uploadedPaths };
    } catch (error) {
        if (uploadedPaths.length) {
            const { error: cleanupError } = await client.storage.from('product-images').remove(uploadedPaths);
            if (cleanupError) {
                console.error('Unable to remove watch photos after an upload failed.', cleanupError);
            }
        }
        throw error;
    }
}

async function removeUnreferencedWatchImages(urls) {
    const paths = getStoredMediaPaths(urls);
    if (!paths.length) return;
    const { data, error } = await client.from('watch_collection').select('images');
    if (error) throw error;
    const stillUsed = new Set((data || []).flatMap((watch) => watch.images || []));
    const pathsToRemove = getStoredMediaPaths(urls.filter((url) => !stillUsed.has(url)));
    if (!pathsToRemove.length) return;
    const { error: storageError } = await client.storage.from('product-images').remove(pathsToRemove);
    if (storageError) throw storageError;
}

function readFormValues() {
    const formData = new FormData(watchForm);
    const brand = String(formData.get('brand') || '').trim();
    const title = String(formData.get('title') || '').trim();
    const description = String(formData.get('description') || '').trim();
    const isPublished = formData.get('is_published') === 'on';
    if (!brand || !title) throw new Error('Enter both a watch brand and title.');
    if (brand.length > 80 || title.length > 180 || description.length > 2000) {
        throw new Error('Brand, title, or description exceeds its character limit.');
    }
    if (watchImages.length > maxImageCount) throw new Error(`Choose no more than ${maxImageCount} photos.`);
    if (isPublished && !description) throw new Error('Add a description before publishing this watch.');
    if (isPublished && watchImages.length === 0) throw new Error('Add at least one photo before publishing this watch.');

    const purchaseCostValue = String(formData.get('purchase_cost') || '').trim();
    const purchaseCost = purchaseCostValue === '' ? null : Number(purchaseCostValue);
    if (purchaseCost !== null && (!Number.isFinite(purchaseCost) || purchaseCost < 0)) {
        throw new Error('Enter a valid non-negative purchase cost.');
    }
    const sortOrder = Number(formData.get('sort_order'));
    if (!Number.isInteger(sortOrder) || sortOrder < 0) {
        throw new Error('Display order must be a non-negative whole number.');
    }
    return {
        brand,
        title,
        description,
        purchase_cost: purchaseCost,
        sort_order: sortOrder,
        amazon_affiliate_url: getAffiliateUrl(String(formData.get('amazon_affiliate_url') || ''), 'Amazon'),
        flipkart_affiliate_url: getAffiliateUrl(String(formData.get('flipkart_affiliate_url') || ''), 'Flipkart'),
        myntra_affiliate_url: getAffiliateUrl(String(formData.get('myntra_affiliate_url') || ''), 'Myntra'),
        is_published: isPublished
    };
}

async function saveWatch(event) {
    event.preventDefault();
    let uploadedPaths = [];
    const existingWatch = watches.find((watch) => watch.id === editingWatchId);
    watchSaveButton.disabled = true;
    try {
        const values = readFormValues();
        setWatchStatus(watchFormStatus, 'Uploading photos and saving watch...');
        const { imageUrls, uploadedPaths: newPaths } = await uploadWatchImages();
        uploadedPaths = newPaths;
        values.images = imageUrls;
        values.updated_at = new Date().toISOString();
        const result = existingWatch
            ? await client.from('watch_collection').update(values).eq('id', existingWatch.id).select('*').single()
            : await client.from('watch_collection').insert(values).select('*').single();
        if (result.error) throw result.error;

        uploadedPaths = [];
        resetWatchForm();
        try {
            await loadWatches();
        } catch (loadError) {
            console.error('Watch was saved, but the list could not be refreshed.', loadError);
            setWatchStatus(watchStatus, `Watch was saved, but the list could not be refreshed: ${loadError.message}`, true);
            return;
        }
        if (existingWatch) {
            const removedImages = existingWatch.images.filter((url) => !imageUrls.includes(url));
            try {
                await removeUnreferencedWatchImages(removedImages);
            } catch (cleanupError) {
                console.error('Watch saved, but removed photo files could not be cleaned up.', cleanupError);
                setWatchStatus(watchStatus, `Watch saved, but some old photos could not be removed: ${cleanupError.message}`, true);
                return;
            }
        }
        setWatchStatus(watchStatus, existingWatch ? 'Watch updated.' : 'Watch added.', false, true);
    } catch (error) {
        if (uploadedPaths.length) {
            const { error: cleanupError } = await client.storage.from('product-images').remove(uploadedPaths);
            if (cleanupError) console.error('Unable to clean up uploaded watch photos after saving failed.', cleanupError);
        }
        console.error('Unable to save watch.', error);
        setWatchStatus(watchFormStatus, `Could not save watch: ${error.message}`, true);
    } finally {
        watchSaveButton.disabled = false;
    }
}

async function deleteWatch(watch, button) {
    if (!window.confirm(`Delete "${watch.title}" from your watch collection? This cannot be undone.`)) return;
    button.disabled = true;
    try {
        const { data, error } = await client
            .from('watch_collection')
            .delete()
            .eq('id', watch.id)
            .select('id')
            .single();
        if (error) throw error;
        if (!data) throw new Error('The watch was not deleted. Refresh the list and try again.');
        watches = watches.filter((item) => item.id !== watch.id);
        if (editingWatchId === watch.id) resetWatchForm();
        else renderWatchList();
        try {
            await removeUnreferencedWatchImages(watch.images);
        } catch (cleanupError) {
            console.error('Watch deleted, but its stored photos could not be fully removed.', cleanupError);
            setWatchStatus(watchStatus, `Watch deleted, but some photos could not be removed: ${cleanupError.message}`, true);
            return;
        }
        setWatchStatus(watchStatus, 'Watch deleted.', false, true);
    } catch (error) {
        console.error('Unable to delete watch.', error);
        setWatchStatus(watchStatus, `Could not delete watch: ${error.message}`, true);
    } finally {
        button.disabled = false;
    }
}

export default async function initializeWatchAdmin(supabaseClient, user) {
    client = supabaseClient;
    adminUser = user;
    if (!initialized) {
        watchForm.addEventListener('submit', saveWatch);
        watchPhotosInput.addEventListener('change', onWatchPhotosSelected);
        document.querySelector('#new-watch').addEventListener('click', () => {
            resetWatchForm();
            document.querySelector('#watch-editor').scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
        watchCancelButton.addEventListener('click', resetWatchForm);
        document.querySelector('[data-admin-view="watch-collection-view"]').addEventListener('click', () => {
            void loadWatches().catch((error) => {
                console.error('Unable to load watch collection.', error);
                setWatchStatus(watchStatus, `Could not load watches: ${error.message}`, true);
            });
        });
        initialized = true;
    }
    try {
        await loadWatches();
        resetWatchForm();
    } catch (error) {
        console.error('Unable to initialize the watch collection admin.', error);
        setWatchStatus(watchStatus, `Could not load watches: ${error.message}`, true);
    }
}
