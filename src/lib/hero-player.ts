export function mountHero(film: HTMLElement) {
  const frameCount = Number(film.dataset.frames);
  const canvas = film.querySelector("canvas");
  const stage = film.querySelector<HTMLElement>(".cinema-stage");
  const context = canvas?.getContext("2d", { alpha: false });
  if (!canvas || !stage || !context) {
    film.classList.remove("scrub");
    return;
  }

  const motion = matchMedia("(prefers-reduced-motion: no-preference)");
  const compact = matchMedia("(max-aspect-ratio: 3/4)");
  const wide = matchMedia("(min-width: 1921px), (min-width: 1200px) and (min-resolution: 2dppx)");
  const device = navigator as Navigator & { connection?: { saveData?: boolean } };
  let release = () => { film.classList.remove("scrub", "decoded"); };
  let nearby = !("IntersectionObserver" in window);

  function configure() {
    release();
    if (!motion.matches || device.connection?.saveData) return;
    film.classList.add("scrub");
    if (!nearby) return;

    const track = compact.matches ? "portrait" : wide.matches ? "ultra" : "full";
    const loaded = new Map<number, HTMLImageElement>();
    const pending = new Set<number>();
    let active = true;
    let scheduled = 0;
    let frame = 0;
    let painted = -1;
    let direction = 1;

    function paint() {
      const image = loaded.get(frame);
      if (!image || frame === painted) return;
      if (canvas!.width !== image.naturalWidth || canvas!.height !== image.naturalHeight) {
        canvas!.width = image.naturalWidth;
        canvas!.height = image.naturalHeight;
      }
      context!.drawImage(image, 0, 0);
      painted = frame;
      film.classList.add("decoded");
    }

    function loadNearby() {
      const index = frame;
      for (const key of loaded.keys()) {
        if (Math.abs(key - index) > 1) loaded.delete(key);
      }
      for (const key of [index, index + direction, index - direction]) {
        if (pending.size >= 2) break;
        if (key < 0 || key >= frameCount || pending.has(key) || loaded.has(key)) continue;
        pending.add(key);
        const sheet = new Image();
        sheet.onload = () => {
          if (!active) return;
          pending.delete(key);
          loaded.set(key, sheet);
          paint();
          loadNearby();
        };
        sheet.onerror = () => { if (active) release(); };
        sheet.src = "/media/film/" + film.dataset.film + "/" + track + "/" + String(key).padStart(2, "0") + ".webp";
      }
    }

    function update() {
      scheduled = 0;
      const stageHeight = stage!.offsetHeight;
      const distance = Math.max(1, film.offsetHeight - stageHeight);
      const scrolled = -film.getBoundingClientRect().top;
      // Hold the final photographed frame as the registration section approaches.
      const filmDistance = Math.max(1, distance - stageHeight * .55);
      const progress = Math.max(0, Math.min(1, scrolled / filmDistance));
      const next = Math.round(progress * (frameCount - 1));
      if (next !== frame) direction = next > frame ? 1 : -1;
      frame = next;
      paint();
      loadNearby();
    }
    function schedule() {
      if (!scheduled) scheduled = requestAnimationFrame(update);
    }
    release = () => {
      active = false;
      cancelAnimationFrame(scheduled);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      loaded.clear();
      film.classList.remove("scrub", "decoded");
    };

    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    update();
  }

  motion.addEventListener("change", configure);
  wide.addEventListener("change", configure);
  compact.addEventListener("change", configure);
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(([entry]) => {
      nearby = entry.isIntersecting;
      configure();
    }, { rootMargin: "40% 0px" }).observe(film);
  }
  configure();
}
