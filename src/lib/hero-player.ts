export function mountHero(film: HTMLElement) {
  const video = film.querySelector("video");
  const stage = film.querySelector<HTMLElement>(".cinema-stage");
  const poster = film.querySelector("img");
  const screen = film.querySelector<HTMLElement>(".cinema-screen");
  const story = film.querySelector<HTMLElement>(".film-story");
  const portrait = matchMedia("(max-aspect-ratio: 4/5)");
  if (!video || !stage || !poster) return;

  const motion = matchMedia("(prefers-reduced-motion: no-preference)");
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  const frames = Number(film.dataset.frames);
  const version = film.dataset.revision ? "?v=" + encodeURIComponent(film.dataset.revision) : "";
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
  let decodeTimer = 0;

  // Some mobile players stop at metadata or never finish a paused seek.
  function watchDecoder(timeout: number) {
    window.clearTimeout(decodeTimer);
    decodeTimer = window.setTimeout(() => {
      if (!objectUrl || !track || fallback) return;
      decoderRejectedBlob = true;
      useFrameFallback();
    }, timeout);
  }

  function seek() {
    if (fallback) {
      fallback();
      return;
    }
    // A premature seek can cancel the startup timeout before loadeddata fires.
    if (!nearby || !track || !film.classList.contains("decoded") || video!.seeking) return;
    // Coalesce wheel and touch input while decoding. Always land on the exact frame.
    if (displayed === target) return;
    const time = (target + 0.25) / 30;
    seekStartedAt = performance.now();
    watchDecoder(900);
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
    const progress = Math.min(1, Math.max(0, (scrollY - start) / distance));
    target = Math.round(progress * (frames - 1));
    if (portrait.matches && screen) {
      // Keep the wings in frame at entry, then use the width for the crest.
      const t = Math.min(1, Math.max(0, (progress - 0.28) / 0.38));
      screen.style.setProperty("--eagle-scale", String(0.665 + 0.335 * t * t * (3 - 2 * t)));
    }
    seek();
  }

  function schedule() {
    if (!raf) raf = requestAnimationFrame(update);
  }

  function measure() {
    start = film.getBoundingClientRect().top + scrollY;
    // Use the same stable viewport as CSS, independent of collapsing browser bars.
    const gap = story ? parseFloat(getComputedStyle(story).paddingTop) : 0;
    distance = Math.max(1, film.offsetHeight - stage!.offsetHeight * 1.08 - gap);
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
    player.load();
    watchDecoder(2000);
  }

  function configure() {
    const enabled = motion.matches && !connection?.saveData;
    film.classList.toggle("scrub", enabled);
    const next = enabled && nearby && poster!.complete ? "scroll" : "";
    if (next === track) return;
    track = next;
    film.classList.remove("decoded");
    window.removeEventListener("scroll", schedule);
    window.clearTimeout(decodeTimer);
    cancelAnimationFrame(raf);
    raf = 0;
    controller?.abort();
    fallback = undefined;
    seekSamples.length = 0;
    displayed = 0;
    seekStartedAt = 0;
    if (canvas && !canvas.hidden) {
      canvas.hidden = true;
      canvas.width = canvas.height = 1;
    }
    video!.removeAttribute("src");
    video!.load();
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    objectUrl = "";
    if (!track) return;
    window.addEventListener("scroll", schedule, { passive: true });
    controller = new AbortController();
    const { signal } = controller;
    if (decoderRejectedBlob) {
      useFrameFallback();
      return;
    }
    loadFilm("/media/film/" + film.dataset.film + "/" + track + ".mp4" + version, signal).catch(() => {
      if (!signal.aborted) useFrameFallback();
    });
    measure();
  }

  function useFrameFallback() {
    if (!track || fallback || !canvas || !controller) return;
    window.clearTimeout(decodeTimer);
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) return;
    const { signal } = controller;
    if (objectUrl) {
      video!.removeAttribute("src");
      video!.load();
      URL.revokeObjectURL(objectUrl);
      objectUrl = "";
    }
    const directory = "/media/film/" + film.dataset.film + "/";
    let busy = false;
    let painted = -1;
    // Some engines advertise H.264 but reject Blob playback. Present each decoded
    // image before requesting the latest target so a fast scroll cannot starve paint.
    fallback = async () => {
      if (busy || painted === target || signal.aborted) return;
      busy = true;
      const frame = target;
      const image = new Image();
      image.src = directory + String(frame).padStart(2, "0") + ".webp" + version;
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
    measure();
  }

  video.addEventListener("loadeddata", () => {
    if (!track || !objectUrl || fallback) return;
    window.clearTimeout(decodeTimer);
    film.classList.add("decoded");
    measure();
  });
  video.addEventListener("seeked", () => {
    if (!objectUrl || fallback || !seekStartedAt) return;
    window.clearTimeout(decodeTimer);
    displayed = Math.floor(video!.currentTime * 30);
    noteSeekCompleted();
    if (displayed !== target) schedule();
  });
  video.addEventListener("error", () => {
    if (!objectUrl || !video.error) return;
    decoderRejectedBlob = true;
    useFrameFallback();
  });
  poster.addEventListener("load", configure);
  motion.addEventListener("change", configure);
  const sizes = new ResizeObserver(measure);
  sizes.observe(film);
  sizes.observe(stage);
  // Keep the decoder warm a little longer so short scroll exits do not re-download.
  new IntersectionObserver(([entry]) => {
    nearby = entry.isIntersecting;
    configure();
  }, { rootMargin: "80% 0px" }).observe(film);
}
