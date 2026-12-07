(() => {
  const languageButton = document.querySelector('#language-switch');
  const translateNodes = [...document.querySelectorAll('[data-es]')];
  const english = new Map(translateNodes.map((el) => [el, el.textContent]));
  const englishTitle = document.title;
  const application = document.querySelector('#apply-financing');
  const contactMessage = document.querySelector('#lead-form [name="message"]');
  const vehicleSelect = document.querySelector('#test-drive-form [name="vehicle"]');
  const forms = [...document.querySelectorAll('form[data-lead]')];
  const state = { language: 'en', config: {}, vehicles: [] };
  const completed = new WeakMap();
  const tr = (en, es) => state.language === 'es' ? es : en;
  const call = ' (501) 563-4402';
  const setStatus = (form, message, error = false) => {
    const status = form.querySelector('.lead-status');
    status.textContent = message;
    status.toggleAttribute('data-error', error);
  };

  function setLanguage(lang) {
    state.language = lang;
    document.documentElement.lang = lang;
    document.title = tr(englishTitle, 'First Lane Enterprises LLC | Autos usados en Benton, Arkansas');
    for (const el of translateNodes) el.textContent = tr(english.get(el), el.dataset.es);
    // The salesman scene uses a template cloned by the existing animation.
    for (const greeting of document.querySelectorAll('.crew-welcome')) greeting.textContent = tr('Welcome!', '¡Bienvenido!');
    languageButton.textContent = tr('ES', 'EN');
    languageButton.lang = tr('es', 'en');
    languageButton.setAttribute('aria-label', tr('Leer en español', 'Read in English'));
    for (const link of document.querySelectorAll('[data-credit-entry]')) {
      const destination = new URL(link.href);
      if (lang === 'es') destination.searchParams.set('lang', 'es'); else destination.searchParams.delete('lang');
      link.href = destination;
    }
    for (const form of forms) form.elements.lang.value = lang;
    updateForms();
    document.dispatchEvent(new Event('first-lane-language'));
  }

  function updateForms() {
    for (const form of forms) {
      const isTest = form.dataset.lead === 'test-drive';
      const canSubmit = state.config.leads === true && (!isTest || state.vehicles.some((vehicle) => vehicle.status === 'Listed'));
      form.querySelector('button[type="submit"]').disabled = !canSubmit;
      if (completed.has(form)) {
        setStatus(form, tr('Request received. Reference ', 'Solicitud recibida. Referencia ') + completed.get(form));
      } else if (!canSubmit) {
        setStatus(form, tr('Please call us at', 'Por favor llámanos al') + call + '.', true);
      } else {
        setStatus(form, '');
      }
    }
  }

  function syncVehicles(vehicles) {
    state.vehicles = vehicles;
    if (!vehicleSelect) return;
    const selection = vehicleSelect.value;
    vehicleSelect.replaceChildren(new Option(tr('Select a vehicle', 'Selecciona un vehículo'), ''));
    for (const vehicle of vehicles.filter((entry) => entry.status === 'Listed')) {
      vehicleSelect.add(new Option([vehicle.year, vehicle.make, vehicle.model, vehicle.trim].filter(Boolean).join(' '), vehicle.id));
    }
    if (selection) vehicleSelect.value = selection;
    updateForms();
  }

  function prefill(message) {
    if (!contactMessage) return;
    const draft = contactMessage.value.trim();
    if (message && !draft.includes(message)) contactMessage.value = draft ? message + '\n' + draft : message;
  }

  function errorMessage(code) {
    switch (code) {
      case 'vehicle_unavailable': return tr('That vehicle is no longer available. Call us to find another option.', 'Ese vehículo ya no está disponible. Llámanos para encontrar otra opción.');
      case 'photos': case 'size': return tr('Choose 1–3 JPEG, PNG or WebP photos under 2 MB each.', 'Elige entre 1 y 3 fotos JPEG, PNG o WebP de hasta 2 MB cada una.');
      case 'date': case 'time': return tr('Choose a valid preferred date and time.', 'Elige una fecha y hora válidas.');
      case 'monthly_payment': return tr('Enter a monthly payment from $0 to $10,000.', 'Ingresa un pago mensual entre $0 y $10,000.');
      case 'apr': return tr('Enter a target APR between 0% and 100%.', 'Ingresa un APR deseado entre 0% y 100%.');
      case 'vin': return tr('Enter a valid 17-character VIN.', 'Ingresa un VIN válido de 17 caracteres.');
      case 'contact_details': return tr('Add a phone number or an email address.', 'Ingresa un teléfono o un correo electrónico.');
      case 'rate': return tr('Too many requests. Try again in a few minutes or call us.', 'Demasiadas solicitudes. Inténtalo en unos minutos o llámanos.');
      case 'unavailable': case 'inventory_offline': return tr('We couldn’t submit your request. Try again or call us at', 'No pudimos enviar tu solicitud. Inténtalo de nuevo o llama al') + call + '.';
      default: return tr('Check the information you entered and try again.', 'Revisa los datos ingresados y vuelve a intentarlo.');
    }
  }

  async function photosForUpload(files) {
    if (files.length > 3 || files.some((file) => !['image/jpeg', 'image/png', 'image/webp'].includes(file.type))) throw new Error('photos');
    return Promise.all(files.map(async (file) => {
      if (file.size > 20 * 1024 * 1024) throw new Error('photos');
      if (typeof createImageBitmap !== 'function') return file;
      try {
        const bitmap = await createImageBitmap(file);
        try {
          const scale = Math.min(1, 1440 / Math.max(bitmap.width, bitmap.height));
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(bitmap.width * scale));
          canvas.height = Math.max(1, Math.round(bitmap.height * scale));
          canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
          const compressed = await new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', .83));
          return compressed ? new File([compressed], 'vehicle.webp', { type: compressed.type }) : file;
        } finally {
          bitmap.close();
        }
      } catch {
        return file;
      }
    }));
  }

  for (const form of forms) {
    form.addEventListener('input', () => { if (completed.delete(form)) setStatus(form, ''); });
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const button = form.querySelector('button[type="submit"]');
      if (button.disabled || form.dataset.sending) return;
      form.dataset.sending = 'true';
      button.disabled = true;
      setStatus(form, tr('Sending your request…', 'Enviando tu solicitud…'));
      try {
        const payload = new FormData(form);
        if (form.dataset.lead === 'trade') {
          const files = await photosForUpload(payload.getAll('photos'));
          if (!files.length || files.some((file) => file.size > 2 * 1024 * 1024)) throw new Error('photos');
          payload.delete('photos');
          for (const file of files) payload.append('photos', file);
        }
        const response = await fetch('/api/leads', { method: 'POST', body: payload });
        const result = await response.json();
        if (!response.ok || !result.id) throw new Error(result.error ?? 'unavailable');
        form.reset();
        form.elements.lang.value = state.language;
        completed.set(form, result.id);
        setStatus(form, tr('Request received. Reference ', 'Solicitud recibida. Referencia ') + result.id);
      } catch (error) {
        const code = error instanceof TypeError || error instanceof SyntaxError ? 'unavailable' : error.message;
        setStatus(form, errorMessage(code), true);
      } finally {
        delete form.dataset.sending;
        button.disabled = false;
      }
    });
  }

  document.querySelectorAll('[data-trade-intent]').forEach((link) =>
    link.addEventListener('click', () => { document.querySelector('#trade-form [name="intent"]').value = link.dataset.tradeIntent; }));
  document.querySelectorAll('[data-request-message]').forEach((link) => link.addEventListener('click', () =>
    prefill(tr(link.dataset.requestMessage, 'Me interesa el financiamiento para un vehículo.'))));
  document.querySelectorAll('.cat-tile').forEach((button) => button.addEventListener('click', () => {
    if (button.dataset.want) prefill(tr('I’m looking for ', 'Busco ') + button.querySelector('span').textContent + '.');
    location.hash = 'request';
    contactMessage.focus({ preventScroll: true });
  }));

  const language = new URL(location.href).searchParams.get('lang') === 'es' ? 'es' : 'en';
  languageButton.addEventListener('click', () => {
    const next = tr('es', 'en');
    const url = new URL(location.href);
    if (next === 'es') url.searchParams.set('lang', 'es'); else url.searchParams.delete('lang');
    history.replaceState(null, '', url);
    setLanguage(next);
  });
  window.firstLane = { state, tr, prefill, syncVehicles };
  setLanguage(language);
  state.loaded = fetch('/api/config').then((response) => response.ok ? response.json() : {}).catch(() => ({}))
    .then((config) => {
      state.config = config;
      if (application && config.application) {
        application.href = config.application;
        application.hidden = false;
        document.querySelector('#application-offline').hidden = true;
      }
      updateForms();
      return config;
    });
})();
