(() => {
  const languageToggle = document.querySelector('#language-switch');
  const translated = [...document.querySelectorAll('[data-es], [data-es-value]')].map((element) => ({
    element,
    property: element.hasAttribute('data-es-value') ? 'value' : 'textContent',
    spanish: element.dataset.esValue ?? element.dataset.es,
    english: element.hasAttribute('data-es-value') ? element.value : element.textContent,
  }));
  const choices = document.querySelector('.credit-example-choices');
  const people = document.querySelector('#example-people');
  const additionalPerson = document.querySelector('#example-other-person');
  const secondReviewLabel = document.querySelector('#credit-test-second-review');
  const secondReview = secondReviewLabel.querySelector('input');
  const form = document.querySelector('#credit-test-form');
  const submit = form.querySelector('button[type="submit"]');
  const status = document.querySelector('#credit-test-status');
  const roleContent = [...document.querySelectorAll('[data-only]')];
  const copy = (en, es) => document.documentElement.lang === 'es' ? es : en;

  function showRole() {
    const role = choices.querySelector('input:checked').value;
    const individual = role === 'individual';
    additionalPerson.hidden = individual;
    additionalPerson.disabled = individual;
    secondReviewLabel.hidden = individual;
    secondReview.disabled = individual;
    secondReview.checked = false;
    people.classList.toggle('has-additional-person', !individual);
    for (const item of roleContent) item.hidden = item.dataset.only !== role;
  }

  function showLanguage(language) {
    const spanish = language === 'es';
    document.documentElement.lang = spanish ? 'es' : 'en';
    document.title = spanish ? 'Ejemplo de solicitud de crédito | First Lane Enterprises LLC'
      : 'Credit application example | First Lane Enterprises LLC';
    languageToggle.textContent = spanish ? 'EN' : 'ES';
    languageToggle.lang = spanish ? 'en' : 'es';
    languageToggle.setAttribute('aria-label', spanish ? 'Read in English' : 'Leer en español');
    for (const item of translated) item.element[item.property] = spanish ? item.spanish : item.english;
    for (const link of document.querySelectorAll('[data-credit-back]')) {
      link.href = spanish ? '/credit-application?lang=es' : '/credit-application';
    }
  }

  languageToggle.addEventListener('click', () => {
    const language = document.documentElement.lang === 'es' ? 'en' : 'es';
    const url = new URL(location.href);
    if (language === 'es') url.searchParams.set('lang', 'es');
    else url.searchParams.delete('lang');
    history.replaceState(null, '', url);
    showLanguage(language);
  });
  choices.addEventListener('change', showRole);
  form.addEventListener('input', () => { if (!submit.disabled) status.textContent = ''; });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (submit.disabled) return;
    submit.disabled = true;
    status.removeAttribute('data-error');
    status.textContent = copy('Sending test application…', 'Enviando la solicitud de prueba…');
    try {
      const response = await fetch('/staff/credit-application-test', { method: 'POST', body: new FormData(form) });
      const result = await response.json();
      if (!response.ok || !result.id) throw new Error('Test application was not saved');
      status.textContent = copy('Test application saved. Reference ', 'Solicitud de prueba guardada. Referencia ') + result.id;
    } catch {
      status.setAttribute('data-error', '');
      status.textContent = copy('Could not save the test application. Check the fields and try again.', 'No se pudo guardar la solicitud de prueba. Revisa los campos e inténtalo de nuevo.');
    } finally {
      submit.disabled = false;
    }
  });
  showLanguage(new URL(location.href).searchParams.get('lang'));
  showRole();
  submit.disabled = false;
})();
