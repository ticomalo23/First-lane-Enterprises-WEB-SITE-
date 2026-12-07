(() => {
  const { tr, state } = window.firstLane;
  const id = new URL(location.href).searchParams.get('vehicle');
  const form = document.querySelector('[data-lead="financing"]');
  const selected = document.querySelector('#selected-vehicle');
  const example = document.querySelector('#credit-example-link');
  let vehicle;
  const update = () => {
    example.hidden = !state.config.creditExample;
    example.href = '/staff/credit-application-example' + tr('', '?lang=es');
    if (!vehicle) return;
    selected.hidden = false;
    selected.textContent = tr('Vehicle: ', 'Vehículo: ') + [vehicle.year, vehicle.make, vehicle.model, vehicle.trim].filter(Boolean).join(' ');
  };
  state.loaded.then(async (config) => {
    update();
    if (!config.inventory || !id) return;
    try {
      const response = await fetch('/api/inventory');
      if (!response.ok) return;
      const { vehicles } = await response.json();
      vehicle = vehicles.find((entry) => entry.id === id && entry.status === 'Listed' && entry.financing_eligible);
      if (vehicle) { form.elements.vehicle.value = vehicle.id; update(); }
    } catch {}
  });
  document.addEventListener('first-lane-language', update);
})();
