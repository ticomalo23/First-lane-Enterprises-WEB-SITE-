(() => {
  const panel = document.querySelector('.makes-panel');
  const makes = Array.from(panel.querySelectorAll('.make-link'));
  const inquiry = document.querySelector('#lead-form [name="message"]');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const cycleMs = 3200;
  let spotlightIndex = 0;
  let timer;
  let lastSuggestion = '';

  function spotlight(index) {
    makes[spotlightIndex].classList.remove('is-spotlighted');
    spotlightIndex = index;
    makes[spotlightIndex].classList.add('is-spotlighted');
  }

  function syncPlayback() {
    window.clearInterval(timer);
    const running = !reducedMotion.matches && !document.hidden;
    panel.toggleAttribute('data-playing', running);
    if (running) {
      timer = window.setInterval(() => spotlight((spotlightIndex + 1) % makes.length), cycleMs);
    }
  }

  for (const [index, make] of makes.entries()) {
    make.addEventListener('click', (event) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      spotlight(index);
      syncPlayback();
      if (!inquiry.value.trim() || inquiry.value === lastSuggestion) {
        lastSuggestion = window.firstLane.tr(`I'm looking for a ${make.textContent.trim()}.`, `Busco un ${make.textContent.trim()}.`);
        inquiry.value = lastSuggestion;
      }
      inquiry.focus({ preventScroll: true });
    });
  }

  document.addEventListener('visibilitychange', syncPlayback);
  reducedMotion.addEventListener('change', syncPlayback);

  panel.style.setProperty('--make-cycle', `${cycleMs}ms`);
  spotlight(0);
  syncPlayback();
})();
