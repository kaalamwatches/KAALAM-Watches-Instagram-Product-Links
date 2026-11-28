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

function createCarousel(container, card, title) {
    const images = Array.from(container.querySelectorAll('.product-img'));
    if (images.length < 2) return;

    const dots = document.createElement('div');
    dots.className = 'carousel-dots';
    dots.setAttribute('aria-label', 'Product image navigation');

    let currentIndex = 0;
    let timer;

    function showImage(index) {
        currentIndex = (index + images.length) % images.length;
        const image = images[currentIndex];
        container.scrollTo({
            left: currentIndex * (image.offsetWidth + 8),
            behavior: 'smooth'
        });
        Array.from(dots.children).forEach((dot, dotIndex) => {
            dot.classList.toggle('active', dotIndex === currentIndex);
        });
    }

    images.forEach((image, index) => {
        const dot = document.createElement('button');
        dot.type = 'button';
        dot.className = 'carousel-dot';
        dot.setAttribute('aria-label', `Show ${title} image ${index + 1}`);
        dot.addEventListener('click', () => showImage(index));
        dots.appendChild(dot);
    });

    card.appendChild(dots);

    function startTimer() {
        clearInterval(timer);
        timer = setInterval(() => showImage(currentIndex + 1), 3000);
    }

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

        currentIndex = nearestIndex;
        Array.from(dots.children).forEach((dot, dotIndex) => {
            dot.classList.toggle('active', dotIndex === nearestIndex);
        });
    });

    card.addEventListener('mouseenter', () => clearInterval(timer));
    card.addEventListener('mouseleave', startTimer);
    card.addEventListener('touchstart', () => clearInterval(timer), { passive: true });
    card.addEventListener('touchend', startTimer);
    showImage(0);
    startTimer();
}

function renderProducts(products) {
    catalogue.replaceChildren();

    products.forEach((product) => {
        const card = document.createElement('article');
        card.className = 'item-card';

        const imageContainer = document.createElement('div');
        imageContainer.className = 'product-scroll-container';
        product.images.forEach((source, index) => {
            const image = document.createElement('img');
            image.src = source;
            image.alt = `${product.title} View ${index + 1}`;
            image.className = 'product-img';
            image.loading = 'lazy';
            imageContainer.appendChild(image);
        });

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
        orderLink.href = `https://ig.me/m/kaalamwatches?text=${encodeURIComponent(`Hi, I want to inquire/order the ${product.title}`)}`;
        orderLink.target = '_blank';
        orderLink.rel = 'noopener noreferrer';
        orderLink.textContent = 'DM for Price & Inquire';

        details.append(header, description, orderLink);
        card.append(imageContainer, details);
        catalogue.appendChild(card);
        createCarousel(imageContainer, card, product.title);
    });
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
        renderProducts(data);
    } catch (error) {
        console.error('Unable to load the live product catalogue.', error);
        status.textContent = 'The live catalogue could not be loaded. Showing the saved products instead.';
        renderProducts(fallbackProducts);
    }
}

loadProducts();
