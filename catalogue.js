import { isSupabaseConfigured, SUPABASE_ANON_KEY, SUPABASE_URL } from './supabase-config.js';

const fallbackProducts = [
    {
        id: 'legacy-1',
        title: 'The KAALAM C-Curve Watch Stand',
        description: 'Ergonomic C-Curve support for metal bracelets and leather straps. Smooth, scratch-free finish protects polished lugs and clasps.',
        images: ['products/1/1.png', 'products/1/2.png', 'products/1/3.png', 'products/1/4.png']
    },
    {
        id: 'legacy-2',
        title: 'Single Watch Desktop Stand',
        description: 'Minimalist, weighted desktop watch display. Keeps watch strap elevated and scratch-free.',
        images: ['products/2/1.png', 'products/2/2.png']
    },
    {
        id: 'legacy-3',
        title: 'Modular EDC Valet Tray',
        description: 'Structured compartments for watches, strap tools, and daily carry items. High-density PLA+ finish.',
        images: ['products/3/1.png', 'products/3/2.png', 'products/3/3.png', 'products/3/4.png']
    },
    {
        id: 'legacy-4',
        title: 'Faceted Watch Case Prototype',
        description: '38mm unibody watch case prototype printed at 0.2mm precision. High structural strength.',
        images: ['products/4/1.png', 'products/4/2.png']
    }
];

const catalogue = document.querySelector('#catalogue');
const status = document.querySelector('#catalogue-status');
const watchCatalogue = document.querySelector('#watch-collection');
const watchStatus = document.querySelector('#watch-collection-status');
const watchBrandFilter = document.querySelector('#watch-brand-filter');
const inquiryDialog = document.querySelector('#inquiry-dialog');
const inquiryDialogStatus = document.querySelector('#inquiry-dialog-status');
const inquiryMessagePreview = document.querySelector('#inquiry-message-preview');
const inquiryContinue = document.querySelector('#inquiry-continue');
const inquiryClose = document.querySelector('#inquiry-close');
let loadedWatches = [];

function normalizeBrand(brand) {
    return String(brand || '').trim().toLowerCase();
}

function populateWatchBrandFilter(watches) {
    const previousSelection = watchBrandFilter.value;
    const brands = new Map();
    watches.forEach((watch) => {
        const label = String(watch.brand || '').trim();
        const key = normalizeBrand(label);
        if (key && !brands.has(key)) brands.set(key, label);
    });

    watchBrandFilter.replaceChildren(new Option('All brands', ''));
    Array.from(brands.entries())
        .sort((left, right) => left[1].localeCompare(right[1]))
        .forEach(([key, label]) => watchBrandFilter.add(new Option(label, key)));
    watchBrandFilter.value = brands.has(previousSelection) ? previousSelection : '';
    watchBrandFilter.disabled = brands.size === 0;
}

function applyWatchBrandFilter() {
    const selectedBrand = watchBrandFilter.value;
    const cards = Array.from(watchCatalogue.querySelectorAll('.watch-card'));
    let visibleCount = 0;
    cards.forEach((card) => {
        const isVisible = !selectedBrand || card.dataset.brandKey === selectedBrand;
        card.hidden = !isVisible;
        if (isVisible) visibleCount += 1;
    });

    if (loadedWatches.length > 0 && visibleCount === 0) {
        const selectedLabel = watchBrandFilter.options[watchBrandFilter.selectedIndex].textContent;
        watchStatus.textContent = `No watches found for ${selectedLabel}.`;
    } else {
        watchStatus.textContent = '';
    }
}

function getSafeAffiliateUrl(source, retailer) {
    try {
        const url = new URL(source);
        if (url.protocol !== 'https:') throw new Error('Affiliate links must use HTTPS.');
        return url.href;
    } catch (error) {
        console.error(`Ignoring an invalid ${retailer} affiliate link.`, error);
        return null;
    }
}

function createMarketplaceLink(watch, retailer, iconPath, source) {
    const url = getSafeAffiliateUrl(source, retailer);
    if (!url) return null;
    const link = document.createElement('a');
    link.className = 'watch-marketplace-link';
    link.href = url;
    link.target = '_blank';
    link.rel = 'sponsored noopener noreferrer';
    link.referrerPolicy = 'no-referrer';
    link.setAttribute('aria-label', `View ${watch.title} on ${retailer} (affiliate link)`);
    const name = document.createElement('span');
    name.className = 'marketplace-name';
    const icon = document.createElement('img');
    icon.className = 'marketplace-logo';
    icon.src = new URL(iconPath, import.meta.url).href;
    icon.alt = '';
    icon.setAttribute('aria-hidden', 'true');
    icon.decoding = 'async';
    const label = document.createElement('span');
    label.textContent = retailer;
    name.append(icon, label);
    const arrow = document.createElement('span');
    arrow.className = 'marketplace-arrow';
    arrow.setAttribute('aria-hidden', 'true');
    arrow.textContent = '↗';
    link.append(name, arrow);
    return link;
}

function renderWatches(watches) {
    watchCatalogue.replaceChildren();
    watches.forEach((watch, watchIndex) => {
        const images = Array.isArray(watch.images) ? watch.images.filter((source) => typeof source === 'string' && source.trim()) : [];
        if (images.length === 0 || !watch.description?.trim()) {
            console.error(`Published watch "${watch.title}" is missing a photo or description.`);
            return;
        }

        const card = document.createElement('article');
        card.className = 'item-card watch-card';
        card.id = `watch-${watch.id}`;
        card.dataset.brandKey = normalizeBrand(watch.brand);
        const imageContainer = document.createElement('div');
        imageContainer.className = 'product-scroll-container';
        images.forEach((source, imageIndex) => {
            const image = document.createElement('img');
            image.src = source;
            image.alt = `${watch.title} photo ${imageIndex + 1}`;
            image.className = 'product-img';
            image.loading = watchIndex === 0 && imageIndex === 0 ? 'eager' : 'lazy';
            image.decoding = 'async';
            if (watchIndex === 0 && imageIndex === 0) image.fetchPriority = 'high';
            imageContainer.appendChild(image);
        });

        const details = document.createElement('div');
        details.className = 'item-details';
        const brand = document.createElement('span');
        brand.className = 'watch-brand';
        brand.textContent = watch.brand;
        const title = document.createElement('h3');
        title.className = 'item-title';
        title.textContent = watch.title;
        const description = document.createElement('p');
        description.className = 'item-desc';
        description.textContent = watch.description;
        const links = document.createElement('div');
        links.className = 'watch-marketplace-links';
        [
            ['amazon_affiliate_url', 'Amazon', './assets/marketplace-icons/amazon.ico'],
            ['flipkart_affiliate_url', 'Flipkart', './assets/marketplace-icons/flipkart.png'],
            ['myntra_affiliate_url', 'Myntra', './assets/marketplace-icons/myntra.png']
        ].forEach(([field, retailer, iconPath]) => {
            if (!watch[field]) return;
            const link = createMarketplaceLink(watch, retailer, iconPath, watch[field]);
            if (link) links.appendChild(link);
        });

        details.append(brand, title, description);
        if (links.childElementCount) {
            details.appendChild(links);
        } else {
            const noLinks = document.createElement('p');
            noLinks.className = 'item-desc watch-no-links';
            noLinks.textContent = 'Affiliate links will be added soon.';
            details.appendChild(noLinks);
        }
        card.append(imageContainer, details);
        watchCatalogue.appendChild(card);
        createCarousel(imageContainer, card, watch.title);
    });
}

function isVideoSource(source) {
    try {
        return /\.mp4$/i.test(new URL(source, window.location.href).pathname);
    } catch {
        return false;
    }
}

function getProductPageUrl(productId) {
    const url = new URL(window.location.href);
    const campaignParameters = ['utm_source', 'utm_medium', 'utm_campaign'];
    Array.from(url.searchParams.keys()).forEach((parameter) => {
        if (!campaignParameters.includes(parameter)) url.searchParams.delete(parameter);
    });
    url.hash = `product-${productId}`;
    return url.href;
}

function formatEstimatedPrice(estimate) {
    if (!estimate) return '';
    const amount = Number(estimate.estimated_price_paise);
    if (!Number.isFinite(amount) || !estimate.currency) return '';
    return `Estimated ${new Intl.NumberFormat(undefined, {
        style: 'currency',
        currency: estimate.currency,
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    }).format(amount / 100)} (excl. shipping)`;
}

function getInquiryMessage(product, productUrl) {
    return `Like to buy this product: ${product.title}\nProduct page: ${productUrl}`;
}

function copyTextFallback(text) {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const copied = document.execCommand('copy');
    textarea.remove();
    return copied;
}

async function copyInquiryMessage(message) {
    try {
        if (!navigator.clipboard || !navigator.clipboard.writeText) {
            if (!copyTextFallback(message)) throw new Error('Clipboard access is unavailable.');
        } else {
            await navigator.clipboard.writeText(message);
        }
        return true;
    } catch (error) {
        console.error('Unable to copy the Instagram enquiry message.', error);
        try {
            return copyTextFallback(message);
        } catch (fallbackError) {
            console.error('Unable to copy the Instagram enquiry message.', fallbackError);
            return false;
        }
    }
}

function showInquiryDialog(message, instagramUrl, copied) {
    inquiryDialogStatus.textContent = copied
        ? 'Copied to your clipboard. Paste it into the Instagram message box, then tap Send.'
        : 'It could not be copied automatically. Select the message below to copy it, then paste it into Instagram.';
    inquiryMessagePreview.value = message;
    inquiryMessagePreview.setSelectionRange(0, 0);
    inquiryMessagePreview.scrollTop = 0;
    inquiryContinue.href = instagramUrl;
    inquiryDialog.showModal();
}

inquiryClose.addEventListener('click', () => inquiryDialog.close());

function createCarousel(container, card, title) {
    const images = Array.from(container.querySelectorAll('.product-img'));
    if (images.length === 0) return;

    const dots = document.createElement('div');
    dots.className = 'carousel-dots';
    dots.setAttribute('aria-label', 'Product image navigation');

    let currentIndex = 0;
    let timer;
    let cardVisible = !('IntersectionObserver' in window);

    function updateDots() {
        Array.from(dots.children).forEach((dot, dotIndex) => {
            dot.classList.toggle('active', dotIndex === currentIndex);
        });
    }

    function startTimer() {
        clearInterval(timer);
        timer = null;
        if (!cardVisible || images.length < 2 || images[currentIndex].tagName === 'VIDEO') return;
        timer = setInterval(() => showImage(currentIndex + 1), 3000);
    }

    function syncActiveMedia() {
        images.forEach((image, index) => {
            if (image.tagName !== 'VIDEO') return;
            if (index === currentIndex && cardVisible) {
                const playRequest = image.play();
                if (playRequest && typeof playRequest.catch === 'function') {
                    playRequest.catch((error) => console.warn('Product video could not autoplay.', error));
                }
            } else {
                image.pause();
            }
        });

        if (!cardVisible || images[currentIndex].tagName === 'VIDEO') {
            clearInterval(timer);
            timer = null;
        } else if (!timer) {
            startTimer();
        }
    }

    function showImage(index) {
        currentIndex = (index + images.length) % images.length;
        const image = images[currentIndex];
        container.scrollTo({
            left: currentIndex * (image.offsetWidth + 8),
            behavior: 'smooth'
        });
        updateDots();
        syncActiveMedia();
        startTimer();
    }

    images.forEach((image, index) => {
        if (image.tagName === 'VIDEO') {
            image.addEventListener('ended', () => {
                if (currentIndex === index) showImage(index + 1);
            });
        }

        if (images.length < 2) return;
        const dot = document.createElement('button');
        dot.type = 'button';
        dot.className = 'carousel-dot';
        dot.setAttribute('aria-label', `Show ${title} media ${index + 1}`);
        dot.addEventListener('click', () => showImage(index));
        dots.appendChild(dot);
    });

    if (images.length > 1) card.appendChild(dots);

    container.addEventListener('scroll', () => {
        const center = container.scrollLeft + container.clientWidth / 2;
        let nearestIndex = 0;
        let nearestDistance = Infinity;

        images.forEach((image, index) => {
            const imageCenter = index * (image.offsetWidth + 8) + image.offsetWidth / 2;
            const distance = Math.abs(center - imageCenter);
            if (distance < nearestDistance) {
                nearestDistance = distance;
                nearestIndex = index;
            }
        });

        if (currentIndex !== nearestIndex) {
            currentIndex = nearestIndex;
            updateDots();
            syncActiveMedia();
            startTimer();
        }
    });

    card.addEventListener('mouseenter', () => clearInterval(timer));
    card.addEventListener('mouseleave', startTimer);
    card.addEventListener('touchstart', () => clearInterval(timer), { passive: true });
    card.addEventListener('touchend', startTimer);
    if ('IntersectionObserver' in window) {
        const observer = new IntersectionObserver(([entry]) => {
            cardVisible = entry.isIntersecting;
            syncActiveMedia();
            if (cardVisible) startTimer();
        }, { threshold: 0.25 });
        observer.observe(card);
    }
    showImage(0);
}

function renderProducts(products, estimates = new Map()) {
    catalogue.replaceChildren();

    products.forEach((product, productIndex) => {
        const card = document.createElement('article');
        card.className = 'item-card';
        card.id = `product-${product.id}`;

        const imageContainer = document.createElement('div');
        imageContainer.className = 'product-scroll-container';
        const mediaFrame = document.createElement('div');
        mediaFrame.className = 'product-media-frame';
        product.images.forEach((source, index) => {
            let media;
            const isVideo = isVideoSource(source);

            if (isVideo) {
                media = document.createElement('video');
                media.src = source;
                media.setAttribute('aria-label', `${product.title} video ${index + 1}`);
                media.controls = true;
                media.muted = true;
                media.playsInline = true;
                media.preload = 'metadata';
                media.className = 'product-img product-video';
            } else {
                media = document.createElement('img');
                media.src = source;
                media.alt = `${product.title} product image ${index + 1}`;
                media.className = 'product-img';
                media.loading = productIndex === 0 && index === 0 ? 'eager' : 'lazy';
                media.decoding = 'async';
                if (productIndex === 0 && index === 0) media.fetchPriority = 'high';
            }
            imageContainer.appendChild(media);
        });
        mediaFrame.appendChild(imageContainer);
        const estimateLabel = formatEstimatedPrice(estimates.get(product.id));
        let estimateBadge = null;
        if (estimateLabel) {
            estimateBadge = document.createElement('span');
            estimateBadge.className = 'product-estimate-badge';
            estimateBadge.textContent = estimateLabel;
            mediaFrame.appendChild(estimateBadge);
        }

        const details = document.createElement('div');
        details.className = 'item-details';
        const header = document.createElement('div');
        header.className = 'item-header';
        const title = document.createElement('span');
        title.className = 'item-title';
        title.textContent = product.title;
        header.appendChild(title);

        const description = document.createElement('p');
        description.className = 'item-desc';
        description.textContent = product.description;

        const orderLink = document.createElement('a');
        orderLink.className = 'order-btn';
        const productUrl = getProductPageUrl(product.id);
        const inquiryMessage = getInquiryMessage(product, productUrl);
        orderLink.href = `https://ig.me/m/kaalamwatches?text=${encodeURIComponent(inquiryMessage)}`;
        orderLink.target = '_blank';
        orderLink.rel = 'noopener noreferrer';
        orderLink.addEventListener('click', async (event) => {
            event.preventDefault();
            const copied = await copyInquiryMessage(inquiryMessage);
            showInquiryDialog(inquiryMessage, orderLink.href, copied);
        });
        const orderCopy = document.createElement('span');
        orderCopy.className = 'order-btn-copy';
        const orderTitle = document.createElement('span');
        orderTitle.className = 'order-btn-title';
        orderTitle.textContent = 'Enquire to buy';
        orderCopy.appendChild(orderTitle);
        const orderIcon = document.createElement('span');
        orderIcon.className = 'order-btn-icon';
        orderIcon.setAttribute('aria-hidden', 'true');
        orderIcon.textContent = '↗';
        orderLink.append(orderCopy, orderIcon);

        details.append(header, description, orderLink);
        card.append(mediaFrame, details);
        catalogue.appendChild(card);
        createCarousel(imageContainer, card, product.title);
    });

    const target = document.getElementById(window.location.hash.slice(1));
    if (target) target.scrollIntoView({ block: 'start' });
}

async function trackVisitor() {
    if (!isSupabaseConfigured) return;

    try {
        const response = await fetch(`${SUPABASE_URL}/functions/v1/track-visitor`, {
            method: 'POST',
            headers: {
                apikey: SUPABASE_ANON_KEY,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ action: 'track' })
        });
        if (!response.ok) {
            console.error(`Visitor tracking failed (HTTP ${response.status}).`);
        }
    } catch (error) {
        console.error('Unable to record this storefront visit.', error);
    }
}

async function loadProducts() {
    if (!isSupabaseConfigured) {
        renderProducts(fallbackProducts);
        return;
    }

    try {
        const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm');
        const client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
        const { data, error } = await client
            .from('products')
            .select('id, title, description, images, sort_order')
            .order('sort_order', { ascending: true });

        if (error) throw error;
        const { data: estimates, error: estimateError } = await client.rpc('get_public_product_estimates');
        if (estimateError) {
            console.error('Unable to load public product price estimates.', estimateError);
            status.textContent = 'Product prices are temporarily unavailable.';
            renderProducts(data);
            return;
        }
        renderProducts(data, new Map(estimates.map((estimate) => [estimate.product_id, estimate])));
    } catch (error) {
        console.error('Unable to load the live product catalogue.', error);
        status.textContent = 'The live catalogue could not be loaded. Showing the saved products instead.';
        renderProducts(fallbackProducts);
    }
}

async function loadWatchCollection() {
    watchStatus.textContent = 'Loading watch collection...';
    if (!isSupabaseConfigured) {
        watchStatus.textContent = 'Watch Collection is unavailable until Supabase is configured.';
        return;
    }

    try {
        const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm');
        const client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
        const { data, error } = await client
            .from('watch_collection')
            .select('id, brand, title, description, images, amazon_affiliate_url, flipkart_affiliate_url, myntra_affiliate_url, sort_order')
            .eq('is_published', true)
            .order('sort_order', { ascending: true })
            .order('created_at', { ascending: true });
        if (error) throw error;
        loadedWatches = data || [];
        populateWatchBrandFilter(loadedWatches);
        renderWatches(loadedWatches);
        applyWatchBrandFilter();
        if (loadedWatches.length === 0) watchStatus.textContent = 'No watches are available yet.';
    } catch (error) {
        console.error('Unable to load the public watch collection.', error);
        watchStatus.textContent = 'The Watch Collection could not be loaded. Please try again later.';
    }
}

function initializeCollectionTabs() {
    const tabs = Array.from(document.querySelectorAll('.store-tab'));
    const panels = tabs.map((tab) => document.getElementById(tab.getAttribute('aria-controls')));
    const activate = (index, moveFocus = false) => {
        tabs.forEach((tab, tabIndex) => {
            const selected = tabIndex === index;
            tab.setAttribute('aria-selected', String(selected));
            tab.tabIndex = selected ? 0 : -1;
            panels[tabIndex].hidden = !selected;
        });
        if (moveFocus) tabs[index].focus();
    };

    tabs.forEach((tab, index) => {
        tab.addEventListener('click', () => activate(index));
        tab.addEventListener('keydown', (event) => {
            let nextIndex = index;
            if (event.key === 'ArrowRight') nextIndex = (index + 1) % tabs.length;
            else if (event.key === 'ArrowLeft') nextIndex = (index + tabs.length - 1) % tabs.length;
            else if (event.key === 'Home') nextIndex = 0;
            else if (event.key === 'End') nextIndex = tabs.length - 1;
            else return;
            event.preventDefault();
            activate(nextIndex, true);
        });
    });
}

watchBrandFilter.addEventListener('change', applyWatchBrandFilter);

void trackVisitor();
loadProducts();
loadWatchCollection();
initializeCollectionTabs();
