(() => {
  const scene = document.querySelector('.service-scene');
  const car = scene.querySelector('.service-car');
  const bubble = scene.querySelector('.service-bubble');
  const cars = [
    { make: 'toyota', joke: 'Nothing to fix. It’s a Toyota!' },
    { make: 'honda', joke: 'Nothing to fix. It’s a Honda!' },
    { make: 'lexus', joke: 'Nothing to fix. It’s a Lexus!' },
    { make: 'mazda', joke: 'The Mazda came in for a victory lap.' },
    { make: 'subaru', joke: 'The Subaru asked where the gravel starts.' },
    { make: 'nissan', joke: 'The Nissan wanted a photo, not a tune-up.' },
    { make: 'ford', joke: 'Ford came to tow the toolbox.', v8: true },
    { make: 'chevrolet', joke: 'Chevy brought the V8 soundtrack.', v8: true },
  ];
  let carIndex = 0;

  car.addEventListener('animationiteration', (event) => {
    if (event.target !== car) return;
    carIndex = (carIndex + 1) % cars.length;
    const next = cars[carIndex];
    car.dataset.make = next.make;
    bubble.textContent = next.joke;
    const v8 = Boolean(next.v8);
    if (v8 !== scene.hasAttribute('data-v8')) {
      scene.removeAttribute('data-animated');
      scene.toggleAttribute('data-v8', v8);
      // Reset all actors together when switching between the inspection and the faster drive-by.
      void scene.offsetWidth;
      scene.setAttribute('data-animated', '');
    }
  });

  const observer = new IntersectionObserver(([entry]) => {
    if (entry.isIntersecting) scene.setAttribute('data-animated', '');
    scene.toggleAttribute('data-in-view', entry.isIntersecting);
  });
  observer.observe(scene);
})();
