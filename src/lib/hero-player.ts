export function mountHero(film: HTMLElement) {
  const video = film.querySelector("video");
  const stage = film.querySelector<HTMLElement>(".cinema-stage");
  const poster = film.querySelector("img");
  if (!video || !stage || !poster) return;

  const motion = matchMedia("(prefers-reduced-motion: no-preference)");
  const portrait = matchMedia("(max-aspect-ratio: 3/4)");
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  const frames = Number(film.dataset.frames);
  let nearby = false;
  let track = "";
  let controller: AbortController | undefined;
  let objectUrl = "";
  let start = 0;
  let distance = 1;
  let target = 0;
  let displayed = 0;
  let raf = 0;
  const canvas = film.querySelector("canvas");
  let decoderRejectedBlob = false;
  let fallback: (() => void) | undefined;
  let seekStartedAt = 0;
  const seekSamples: number[] = [];
  let lastSeekAt = 0;

  function seek() {
    if (fallback) {
      fallback();
      return;
    }
    if (!nearby || !track || video!.seeking || video!.readyState < 2) return;
    const now = performance.now();
    // Throttle seeks while scrolling quickly so decode work cannot pile up.
    if (now - lastSeekAt < 32 && Math.abs(target - displayed) < 3) return;
    const next = Math.abs(target - displayed) > 4
      ? displayed + Math.sign(target - displayed) * Math.min(3, Math.abs(target - displayed))
      : target;
    const time = (next + 0.25) / 30;
    if (Math.floor(video!.currentTime * 30) === next) {
      displayed = next;
      return;
    }
    lastSeekAt = now;
    seekStartedAt = now;
    video!.currentTime = time;
  }

  function noteSeekCompleted() {
    if (!seekStartedAt) return;
    const duration = performance.now() - seekStartedAt;
    seekStartedAt = 0;
    seekSamples.push(duration);
    if (seekSamples.length > 8) seekSamples.shift();
    if (seekSamples.length >= 5) {
      const median = [...seekSamples].sort((a, b) => a - b)[Math.floor(seekSamples.length / 2)] ?? 0;
      // Slow H.264 seeking feels like scroll lag; switch to the WebP frame path.
      if (median > 90) {
        decoderRejectedBlob = true;
        useFrameFallback();
      }
    }
  }

  function update() {
    raf = 0;
    target = Math.round(Math.min(1, Math.max(0, (scrollY - start) / distance)) * (frames - 1));
    seek();
  }

  function schedule() {
    if (!raf) raf = requestAnimationFrame(update);
  }

  function measure() {
    start = film.getBoundingClientRect().top + scrollY;
    distance = Math.max(1, film.offsetHeight - stage!.offsetHeight * 1.55);
    schedule();
  }

  async function loadFilm(path: string, signal: AbortSignal) {
    const player = video!;
    const response = await fetch(path, { signal });
    if (!response.ok) throw new Error("Film unavailable");
    const blob = await response.blob();
    if (signal.aborted) return;
    // Seeking now uses only local bytes, independent of CDN latency or Range support.
    objectUrl = URL.createObjectURL(blob);
    player.src = objectUrl;
  }

  function configure() {
    const enabled = motion.matches && !connection?.saveData;
    film.classList.toggle("scrub", enabled);
    const next = enabled && nearby && poster!.complete ? (portrait.matches ? "portrait" : "full") : "";
    if (next === track) return;
    track = next;
    film.classList.remove("decoded");
    window.removeEventListener("scroll", schedule);
    cancelAnimationFrame(raf);
    raf = 0;
    controller?.abort();
    fallback = undefined;
    seekSamples.length = 0;
    if (canvas && !canvas.hidden) {
      canvas.hidden = true;
      canvas.width = canvas.height = 1;
    }
    video!.removeAttribute("src");
    video!.load();
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    objectUrl = "";
    if (!track) return;
    controller = new AbortController();
    const { signal } = controller;
    if (decoderRejectedBlob) {
      useFrameFallback();
      return;
    }
    loadFilm("/media/film/" + film.dataset.film + "/" + track + "-scrub-v1.mp4", signal).catch(() => {
      if (!signal.aborted) useFrameFallback();
    });
    measure();
  }

  function useFrameFallback() {
    if (!track || fallback || !canvas || !controller) return;
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) return;
    const { signal } = controller;
    if (objectUrl) {
      video!.removeAttribute("src");
      video!.load();
      URL.revokeObjectURL(objectUrl);
      objectUrl = "";
    }
    const directory = "/media/film/" + film.dataset.film + "/" + track + "/";
    let busy = false;
    let painted = -1;
    // Some engines advertise H.264 but reject Blob playback. Present each decoded
    // image before requesting the latest target so a fast scroll cannot starve paint.
    fallback = async () => {
      if (busy || painted === target || signal.aborted) return;
      busy = true;
      const frame = target;
      const image = new Image();
      image.src = directory + String(frame).padStart(2, "0") + ".webp";
      try {
        await image.decode();
        if (signal.aborted) return;
        if (canvas.width !== image.width || canvas.height !== image.height) {
          canvas.width = image.width;
          canvas.height = image.height;
        }
        context.drawImage(image, 0, 0);
        canvas.hidden = false;
        painted = frame;
        displayed = frame;
      } catch {
        return;
      } finally {
        busy = false;
      }
      if (painted !== target) schedule();
    };
    film.classList.remove("decoded");
    window.addEventListener("scroll", schedule, { passive: true });
    measure();
  }

  video.addEventListener("loadeddata", () => {
    if (!track || !objectUrl || fallback) return;
    film.classList.add("decoded");
    window.addEventListener("scroll", schedule, { passive: true });
    measure();
  });
  video.addEventListener("seeked", () => {
    displayed = Math.floor(video!.currentTime * 30);
    noteSeekCompleted();
    seek();
  });
  video.addEventListener("error", () => {
    if (!objectUrl || !video.error) return;
    decoderRejectedBlob = true;
    useFrameFallback();
  });
  poster.addEventListener("load", configure);
  motion.addEventListener("change", configure);
  portrait.addEventListener("change", configure);
  const sizes = new ResizeObserver(measure);
  sizes.observe(film);
  sizes.observe(stage);
  // Keep the decoder warm a little longer so short scroll exits do not re-download.
  new IntersectionObserver(([entry]) => {
    nearby = entry.isIntersecting;
    configure();
  }, { rootMargin: "80% 0px" }).observe(film);
}
