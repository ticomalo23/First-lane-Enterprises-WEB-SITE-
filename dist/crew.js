(() => {
  const entrance = document.querySelector('[data-crew-stop="entrance"]');
  const roads = [...document.querySelectorAll('.lane')];
  const stage = document.getElementById('crew-stage').content.firstElementChild.cloneNode(true);
  const entranceStage = stage.cloneNode(true);
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let activeRoad;
  let scrollFrame;

  entranceStage.dataset.scene = 'entrance';
  entrance.append(entranceStage);
  const entranceObserver = new IntersectionObserver(([entry]) => {
    entranceStage.toggleAttribute('data-running', entry.isIntersecting);
  }, { rootMargin: '-65px 0px -20px', threshold: .5 });
  entranceObserver.observe(entrance);

  function positionCar() {
    const viewport = window.innerHeight;
    const centerLine = viewport * .53;
    const centers = roads.map((road) => {
      const { top, height } = road.getBoundingClientRect();
      return top + height / 2;
    });
    let progress = 0;

    const index = centers.findIndex((center, i) => {
      // Adjacent stretches hand off at the midpoint so the driver appears on one road at a time.
      const previous = centers[i - 1] ?? -Infinity;
      const following = centers[i + 1] ?? Infinity;
      const start = Math.min(viewport * .89, centerLine + (center - previous) / 2);
      const end = i === centers.length - 1 ? Math.min(65, viewport * .17)
        : Math.max(viewport * .17, centerLine - (following - center) / 2);
      if (center > start || center < end) return false;
      progress = (start - center) / (start - end);
      return true;
    });
    const road = roads[index];
    if (!road) {
      if (activeRoad) {
        stage.remove();
        activeRoad = undefined;
      }
      return;
    }

    const arriving = road.dataset.crewStop === 'arrival';
    if (road !== activeRoad) {
      activeRoad = road;
      stage.dataset.scene = arriving ? 'arrival' : 'route';
      stage.dataset.direction = index % 2 ? 'back' : 'forward';
      road.append(stage);
    }

    const distance = arriving ? Math.min(1, progress / .76) : progress;
    const eased = distance * distance * (3 - 2 * distance);
    const target = arriving ? .59 : 1;
    const position = reducedMotion.matches ? (arriving ? target : .5) : eased * target;
    stage.style.setProperty('--car-position', `${position * 100}%`);
    stage.style.setProperty('--car-offset', `${(position - 1) * 100}%`);
    stage.style.setProperty('--wheel-angle', `${reducedMotion.matches ? 0 : position * 1440}deg`);
    stage.toggleAttribute('data-parked', arriving && (distance === 1 || reducedMotion.matches));
  }

  function schedulePosition() {
    if (scrollFrame !== undefined) return;
    scrollFrame = window.requestAnimationFrame(() => {
      scrollFrame = undefined;
      positionCar();
    });
  }

  window.addEventListener('scroll', schedulePosition, { passive: true });
  window.addEventListener('resize', schedulePosition);
  reducedMotion.addEventListener('change', schedulePosition);
  schedulePosition();
})();
