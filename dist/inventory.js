(() => {
  const { state, tr, prefill, syncVehicles } = window.firstLane;
  const featured = document.querySelector('#featured');
  const featuredGrid = document.querySelector('#featured-grid');
  const grid = document.querySelector('#vehicle-grid');
  const status = document.querySelector('#inventory-status');
  const soldSection = document.querySelector('#recently-sold');
  const soldGrid = document.querySelector('#sold-vehicle-grid');
  const gallery = document.querySelector('#vehicle-gallery');
  const galleryTitle = document.querySelector('#gallery-title');
  const galleryPhoto = document.querySelector('#gallery-photo');
  const position = document.querySelector('#gallery-position');
  const previous = document.querySelector('#gallery-previous');
  const next = document.querySelector('#gallery-next');
  const vehicleSelect = document.querySelector('#test-drive-form [name="vehicle"]');
  let activeVehicle;
  let activeIndex = 0;
  let startX;
  let loading = false;

  function element(tag, className, text) {
    const node = document.createElement(tag);
    node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function name(vehicle) {
    return [vehicle.year, vehicle.make, vehicle.model, vehicle.trim].filter(Boolean).join(' ');
  }

  function showPhoto() {
    const photos = activeVehicle.photos;
    galleryPhoto.hidden = photos.length === 0;
    previous.hidden = next.hidden = photos.length < 2;
    if (!photos.length) {
      position.textContent = tr('Photos unavailable', 'Fotos no disponibles');
      return;
    }
    galleryPhoto.src = photos[activeIndex];
    galleryPhoto.alt = name(activeVehicle) + tr(', photo ', ', foto ') + (activeIndex + 1);
    position.textContent = (activeIndex + 1) + tr(' of ', ' de ') + photos.length;
    previous.disabled = activeIndex === 0;
    next.disabled = activeIndex === photos.length - 1;
  }

  function move(step) {
    if (!activeVehicle?.photos.length) return;
    activeIndex = Math.min(activeVehicle.photos.length - 1, Math.max(0, activeIndex + step));
    showPhoto();
  }
  previous.addEventListener('click', () => move(-1));
  next.addEventListener('click', () => move(1));
  gallery.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      move(event.key === 'ArrowRight' ? 1 : -1);
    }
  });
  galleryPhoto.addEventListener('touchstart', (event) => { startX = event.changedTouches[0].clientX; }, { passive: true });
  galleryPhoto.addEventListener('touchend', (event) => {
    const delta = event.changedTouches[0].clientX - startX;
    if (Math.abs(delta) >= 50) move(delta < 0 ? 1 : -1);
  }, { passive: true });
  galleryPhoto.addEventListener('error', () => { position.textContent = tr('This photo could not load', 'No se pudo cargar esta foto'); });
  gallery.addEventListener('close', () => { galleryPhoto.removeAttribute('src'); activeVehicle = undefined; });

  function actions(vehicle) {
    const links = element('div', 'vehicle-actions');
    const sold = vehicle.status === 'Sold';
    const inquiry = element('a', 'vehicle-inquiry', sold
      ? tr('Find something similar', 'Buscar uno similar') : tr('Contact us', 'Contáctanos'));
    inquiry.href = '#request';
    inquiry.addEventListener('click', () => {
      if (gallery.open) gallery.close();
      const target = name(vehicle);
      prefill(sold ? tr('I’m looking for something similar to ' + target + '.', 'Busco un vehículo parecido al ' + target + '.')
        : tr('I’m interested in the ' + target + '.', 'Me interesa el ' + target + '.'));
    });
    if (!sold) {
      const drive = element('a', 'vehicle-inquiry', tr('Schedule a test drive', 'Solicitar prueba de manejo'));
      drive.href = '#test-drive';
      drive.addEventListener('click', () => {
        if (gallery.open) gallery.close();
        vehicleSelect.value = vehicle.id;
      });
      links.append(drive);
    }
    links.append(inquiry);
    if (!sold && vehicle.financing_eligible) {
      const finance = element('a', 'vehicle-inquiry',
        tr('Financing & credit application', 'Financiamiento y solicitud de crédito'));
      const application = new URL('/credit-application', location.origin);
      application.searchParams.set('vehicle', vehicle.id);
      if (state.language === 'es') application.searchParams.set('lang', 'es');
      finance.href = application.href;
      finance.addEventListener('click', () => { if (gallery.open) gallery.close(); });
      links.append(finance);
    }
    return links;
  }

  function addSpecifications(target, vehicle) {
    const locale = state.language === 'es' ? 'es-US' : 'en-US';
    const sold = vehicle.status === 'Sold';
    const miles = Number.isSafeInteger(vehicle.mileage) ? new Intl.NumberFormat(locale).format(vehicle.mileage) + ' mi' : '';
    const titlesEs = { Clean: 'limpio', Rebuilt: 'reconstruido', Salvage: 'salvamento' };
    const title = vehicle.title_status ? tr('Title: ' + vehicle.title_status,
      'Título: ' + (titlesEs[vehicle.title_status] ?? vehicle.title_status)) : '';
    const facts = [miles, title, vehicle.color].filter(Boolean).join(' · ');
    if (facts) target.append(element('p', 'vehicle-details', facts));
    if (!sold) {
      const pricing = element('p', 'vehicle-price');
      if (vehicle.price) {
        pricing.textContent = new Intl.NumberFormat(locale, { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(vehicle.price);
      } else {
        const phone = element('a', '', tr('Call for pricing', 'Llama para consultar el precio'));
        phone.href = 'tel:+15015634402';
        pricing.append(phone);
      }
      target.append(pricing);
    }
  }

  function vehicleCard(vehicle) {
    const sold = vehicle.status === 'Sold';
    const card = element('article', sold ? 'vehicle-card vehicle-card--sold' : 'vehicle-card');
    const media = element('div', 'vehicle-media');
    const unavailable = element('span', 'vehicle-no-photo', tr('Photos unavailable', 'Fotos no disponibles'));
    media.append(unavailable);
    const view = () => {
      activeVehicle = vehicle;
      activeIndex = 0;
      galleryTitle.textContent = name(vehicle);
      const details = gallery.querySelector('#gallery-details');
      details.replaceChildren();
      addSpecifications(details, vehicle);
      const description = tr(vehicle.description, vehicle.description_es ?? vehicle.description);
      const features = tr(vehicle.features, vehicle.features_es ?? vehicle.features);
      if (description) details.append(element('p', 'vehicle-description', description));
      if (features.length) {
        const list = element('ul', 'vehicle-features');
        for (const feature of features) list.append(element('li', '', feature));
        details.append(list);
      }
      details.append(actions(vehicle));
      showPhoto();
      gallery.showModal();
    };
    if (vehicle.photos.length) {
      const button = element('button', 'vehicle-photo');
      const image = element('img', '');
      image.loading = 'lazy';
      image.decoding = 'async';
      image.alt = name(vehicle);
      image.src = vehicle.photos[0];
      image.addEventListener('error', () => { image.hidden = true; unavailable.hidden = false; });
      button.type = 'button';
      button.setAttribute('aria-label', tr('View photos of ', 'Ver fotos de ') + name(vehicle));
      button.append(image, element('span', 'vehicle-count', vehicle.photos.length + tr(' photos', ' fotos')));
      button.addEventListener('click', view);
      media.append(button);
      unavailable.hidden = true;
    }
    if (sold) media.append(element('span', 'vehicle-sold', tr('Sold', 'Vendido')));
    const body = element('div', 'vehicle-body');
    body.append(element('h3', '', name(vehicle)));
    addSpecifications(body, vehicle);
    const detail = element('button', 'vehicle-detail-button', tr('View details', 'Ver detalles'));
    detail.type = 'button';
    detail.addEventListener('click', view);
    body.append(detail, actions(vehicle));
    card.append(media, body);
    return card;
  }

  function render() {
    const listed = state.vehicles.filter((vehicle) => vehicle.status === 'Listed');
    const featuredVehicles = listed.filter((vehicle) => vehicle.featured).slice(0, 6);
    const sold = state.vehicles.filter((vehicle) => vehicle.status === 'Sold').slice(0, 12);
    featuredGrid.replaceChildren(...featuredVehicles.map(vehicleCard));
    grid.replaceChildren(...listed.map(vehicleCard));
    soldGrid.replaceChildren(...sold.map(vehicleCard));
    status.hidden = listed.length > 0;
    status.replaceChildren(tr('Call ', 'Llama al '));
    const phone = element('a', '', '(501) 563-4402');
    phone.href = 'tel:5015634402';
    status.append(phone, tr(' for current availability.', ' para consultar la disponibilidad.'));
    featured.hidden = featuredVehicles.length === 0;
    soldSection.hidden = sold.length === 0;
    syncVehicles(state.vehicles);
  }

  async function load() {
    if (document.hidden || loading || !state.config.inventory) return;
    loading = true;
    try {
      const response = await fetch('/api/inventory', { cache: 'no-store', signal: AbortSignal.timeout(8000) });
      if (!response.ok) throw new Error('Inventory unavailable');
      const { vehicles } = await response.json();
      if (!Array.isArray(vehicles)) throw new Error('Invalid inventory data');
      if (JSON.stringify(state.vehicles) !== JSON.stringify(vehicles)) {
        state.vehicles = vehicles;
        render();
      }
    } catch {
      if (state.vehicles.length) { state.vehicles = []; render(); }
    } finally {
      loading = false;
    }
  }
  document.addEventListener('first-lane-language', render);
  document.addEventListener('visibilitychange', load);
  state.loaded.then(() => { render(); load(); });
  window.setInterval(load, 60000);
})();
