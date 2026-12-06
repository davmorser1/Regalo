import { useEffect, useRef, useState } from "react";

const MORPH_DURATION = 600;
const IMAGE_WIDTH = 1024;
const IMAGE_HEIGHT = 2219;
const FRAME_OFFSET = 360;
const SOURCE_OFFSET = 250;
const TARGET_OFFSET = 215;
const IS_STANDALONE_BUILD = import.meta.env.VITE_STANDALONE === "true";

type MorphState = "portrait" | "morphing" | "vampire" | "castle";
type Point = readonly [number, number];
type PointPair = { source: Point; target: Point };
type Triangle = readonly [number, number, number];

const BLOOD_WAVES = [
  { src: "./assets/blood-wave-1.png", delay: 0 },
  { src: "./assets/blood-wave-2.png", delay: 260 },
  { src: "./assets/blood-wave-3.png", delay: 520 },
  { src: "./assets/blood-wave-4.png", delay: 780 },
] as const;

// Hand-matched landmarks keep deformation local to the hair, eyelids, nose,
// lips and jaw. The frame points remain fixed so the background never ripples.
const BASE_POINT_PAIRS: readonly PointPair[] = [
  // Frame
  ...[
    [0, 0],
    [512, 0],
    [1024, 0],
    [0, 310],
    [1024, 310],
    [0, 700],
    [1024, 700],
    [0, 1100],
    [1024, 1100],
    [0, 1450],
    [1024, 1450],
    [0, 1859],
    [512, 1859],
    [1024, 1859],
  ].map(([x, y]) => ({ source: [x, y] as Point, target: [x, y] as Point })),
  // Hair and face outline
  { source: [250, 315], target: [250, 315] },
  { source: [345, 175], target: [345, 175] },
  { source: [512, 95], target: [512, 95] },
  { source: [690, 175], target: [690, 175] },
  { source: [805, 335], target: [805, 335] },
  { source: [292, 445], target: [286, 455] },
  { source: [275, 590], target: [275, 610] },
  { source: [305, 735], target: [300, 770] },
  { source: [365, 845], target: [360, 885] },
  { source: [545, 970], target: [565, 985] },
  { source: [705, 865], target: [720, 900] },
  { source: [775, 750], target: [795, 795] },
  { source: [805, 590], target: [815, 620] },
  { source: [790, 445], target: [805, 465] },
  // Brows
  { source: [390, 430], target: [385, 410] },
  { source: [470, 415], target: [475, 405] },
  { source: [535, 440], target: [545, 430] },
  { source: [615, 445], target: [610, 425] },
  { source: [690, 425], target: [695, 415] },
  { source: [755, 450], target: [765, 440] },
  // Left eye
  { source: [395, 486], target: [390, 480] },
  { source: [472, 457], target: [475, 442] },
  { source: [545, 495], target: [552, 500] },
  { source: [476, 520], target: [478, 532] },
  { source: [438, 485], target: [440, 475] },
  { source: [510, 490], target: [515, 485] },
  // Right eye
  { source: [612, 500], target: [610, 500] },
  { source: [676, 465], target: [678, 448] },
  { source: [748, 498], target: [755, 492] },
  { source: [678, 525], target: [682, 533] },
  { source: [642, 493], target: [645, 480] },
  { source: [715, 493], target: [720, 482] },
  // Nose
  { source: [565, 490], target: [575, 490] },
  { source: [540, 555], target: [548, 555] },
  { source: [520, 630], target: [500, 625] },
  { source: [555, 645], target: [552, 642] },
  { source: [582, 650], target: [580, 645] },
  { source: [625, 642], target: [650, 635] },
  { source: [610, 555], target: [615, 555] },
  // Outer lips
  { source: [455, 742], target: [432, 720] },
  { source: [485, 725], target: [475, 690] },
  { source: [555, 715], target: [570, 682] },
  { source: [625, 728], target: [665, 700] },
  { source: [660, 745], target: [715, 730] },
  { source: [625, 765], target: [675, 835] },
  { source: [555, 778], target: [570, 865] },
  { source: [485, 765], target: [465, 825] },
  // Inner mouth
  { source: [480, 744], target: [465, 742] },
  { source: [520, 738], target: [520, 715] },
  { source: [555, 740], target: [570, 708] },
  { source: [610, 742], target: [640, 720] },
  { source: [635, 748], target: [685, 748] },
  { source: [605, 755], target: [640, 810] },
  { source: [555, 758], target: [570, 830] },
  { source: [505, 754], target: [490, 805] },
  // Collar and shoulders
  { source: [300, 850], target: [300, 850] },
  { source: [355, 1030], target: [355, 1030] },
  { source: [470, 1110], target: [470, 1110] },
  { source: [650, 1110], target: [650, 1110] },
  { source: [760, 1030], target: [760, 1030] },
  { source: [825, 875], target: [825, 875] },
];

const POINT_PAIRS: readonly PointPair[] = [
  ...[
    [0, 0],
    [512, 0],
    [1024, 0],
  ].map(([x, y]) => ({ source: [x, y] as Point, target: [x, y] as Point })),
  ...BASE_POINT_PAIRS.map(({ source, target }, index) => {
    const sourceOffset = index < 14 ? FRAME_OFFSET : SOURCE_OFFSET;
    const targetOffset = index < 14 ? FRAME_OFFSET : TARGET_OFFSET;
    return {
      source: [source[0], source[1] + sourceOffset] as Point,
      target: [target[0], target[1] + targetOffset] as Point,
    };
  }),
];

const SOURCE_POINTS = POINT_PAIRS.map(({ source }) => source);
const TARGET_POINTS = POINT_PAIRS.map(({ target }) => target);

function triangulate(points: readonly Point[]): Triangle[] {
  const originalLength = points.length;
  const vertices: Point[] = [...points, [-10000, -10000], [11000, -10000], [512, 20000]];
  let triangles: Triangle[] = [[originalLength, originalLength + 1, originalLength + 2]];

  const containsInCircumcircle = (triangle: Triangle, point: Point) => {
    const [a, b, c] = triangle.map((index) => vertices[index]);
    const d = 2 * (a[0] * (b[1] - c[1]) + b[0] * (c[1] - a[1]) + c[0] * (a[1] - b[1]));
    if (Math.abs(d) < 0.001) return false;
    const a2 = a[0] ** 2 + a[1] ** 2;
    const b2 = b[0] ** 2 + b[1] ** 2;
    const c2 = c[0] ** 2 + c[1] ** 2;
    const ux = (a2 * (b[1] - c[1]) + b2 * (c[1] - a[1]) + c2 * (a[1] - b[1])) / d;
    const uy = (a2 * (c[0] - b[0]) + b2 * (a[0] - c[0]) + c2 * (b[0] - a[0])) / d;
    const radiusSquared = (ux - a[0]) ** 2 + (uy - a[1]) ** 2;
    return (point[0] - ux) ** 2 + (point[1] - uy) ** 2 <= radiusSquared;
  };

  for (let index = 0; index < originalLength; index += 1) {
    const badTriangles = triangles.filter((triangle) =>
      containsInCircumcircle(triangle, vertices[index]),
    );
    const edgeCounts = new Map<string, readonly [number, number]>();

    for (const [a, b, c] of badTriangles) {
      for (const [start, end] of [
        [a, b],
        [b, c],
        [c, a],
      ] as const) {
        const edge: readonly [number, number] = start < end ? [start, end] : [end, start];
        const key = `${edge[0]}:${edge[1]}`;
        if (edgeCounts.has(key)) edgeCounts.delete(key);
        else edgeCounts.set(key, edge);
      }
    }

    triangles = triangles.filter((triangle) => !badTriangles.includes(triangle));
    for (const [start, end] of edgeCounts.values()) {
      triangles.push([start, end, index]);
    }
  }

  return triangles.filter((triangle) => triangle.every((index) => index < originalLength));
}

const MIDPOINTS = SOURCE_POINTS.map(
  ([x, y], index) =>
    [(x + TARGET_POINTS[index][0]) / 2, (y + TARGET_POINTS[index][1]) / 2] as Point,
);
const TRIANGLES = triangulate(MIDPOINTS);

function easeInOutCubic(value: number) {
  return value < 0.5 ? 4 * value ** 3 : 1 - (-2 * value + 2) ** 3 / 2;
}

function smoothstep(start: number, end: number, value: number) {
  const normalized = Math.max(0, Math.min(1, (value - start) / (end - start)));
  return normalized * normalized * (3 - 2 * normalized);
}

function drawTriangle(
  context: CanvasRenderingContext2D,
  image: HTMLImageElement,
  texture: readonly Point[],
  destination: readonly Point[],
  triangle: readonly [number, number, number],
  scaleX: number,
  scaleY: number,
) {
  const [i0, i1, i2] = triangle;
  const [x0, y0] = texture[i0];
  const [x1, y1] = texture[i1];
  const [x2, y2] = texture[i2];
  const [u0, v0] = destination[i0];
  const [u1, v1] = destination[i1];
  const [u2, v2] = destination[i2];
  const determinant = x0 * (y1 - y2) + x1 * (y2 - y0) + x2 * (y0 - y1);

  const a = (u0 * (y1 - y2) + u1 * (y2 - y0) + u2 * (y0 - y1)) / determinant;
  const b = (v0 * (y1 - y2) + v1 * (y2 - y0) + v2 * (y0 - y1)) / determinant;
  const c = (u0 * (x2 - x1) + u1 * (x0 - x2) + u2 * (x1 - x0)) / determinant;
  const d = (v0 * (x2 - x1) + v1 * (x0 - x2) + v2 * (x1 - x0)) / determinant;
  const e =
    (u0 * (x1 * y2 - x2 * y1) + u1 * (x2 * y0 - x0 * y2) + u2 * (x0 * y1 - x1 * y0)) / determinant;
  const f =
    (v0 * (x1 * y2 - x2 * y1) + v1 * (x2 * y0 - x0 * y2) + v2 * (x0 * y1 - x1 * y0)) / determinant;

  context.save();
  context.beginPath();
  context.moveTo(u0 * scaleX, v0 * scaleY);
  context.lineTo(u1 * scaleX, v1 * scaleY);
  context.lineTo(u2 * scaleX, v2 * scaleY);
  context.closePath();
  context.clip();
  context.setTransform(a * scaleX, b * scaleY, c * scaleX, d * scaleY, e * scaleX, f * scaleY);
  context.drawImage(image, 0, 0, IMAGE_WIDTH, IMAGE_HEIGHT);
  context.restore();
}

export default function App() {
  const [hasStarted, setHasStarted] = useState(false);
  const [morphState, setMorphState] = useState<MorphState>("portrait");
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const screamRef = useRef<HTMLAudioElement>(null);
  const imagesRef = useRef<readonly [HTMLImageElement, HTMLImageElement] | null>(null);
  const animationRef = useRef<number | null>(null);
  const progressRef = useRef(0);
  const lastTouchRef = useRef(0);

  const renderProgress = (progress: number) => {
    const canvas = canvasRef.current;
    const images = imagesRef.current;
    if (!canvas || !images) return;

    const context = canvas.getContext("2d");
    if (!context) return;

    progressRef.current = progress;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, canvas.width, canvas.height);

    if (progress <= 0 || progress >= 1) {
      context.drawImage(images[progress >= 1 ? 1 : 0], 0, 0, canvas.width, canvas.height);
      return;
    }

    const eased = easeInOutCubic(progress);
    const destination = SOURCE_POINTS.map(
      ([sourceX, sourceY], index) =>
        [
          sourceX + (TARGET_POINTS[index][0] - sourceX) * eased,
          sourceY + (TARGET_POINTS[index][1] - sourceY) * eased,
        ] as const,
    );
    const scaleX = canvas.width / IMAGE_WIDTH;
    const scaleY = canvas.height / IMAGE_HEIGHT;

    context.globalAlpha = 1;
    for (const triangle of TRIANGLES) {
      drawTriangle(context, images[0], SOURCE_POINTS, destination, triangle, scaleX, scaleY);
    }

    context.globalAlpha = smoothstep(0.22, 0.78, eased);
    for (const triangle of TRIANGLES) {
      drawTriangle(context, images[1], TARGET_POINTS, destination, triangle, scaleX, scaleY);
    }
    context.globalAlpha = 1;
  };

  useEffect(() => {
    let disposed = false;
    const source = new Image();
    const target = new Image();
    source.src = "./assets/portrait-green-final.png";
    target.src = "./assets/portrait-vampire-final.png";

    Promise.all([source.decode(), target.decode()]).then(() => {
      if (disposed) return;
      imagesRef.current = [source, target];
      renderProgress(progressRef.current);
    });

    const canvas = canvasRef.current;
    const resizeObserver = new ResizeObserver(() => {
      const density = Math.min(window.devicePixelRatio, 1.5);
      canvas!.width = Math.round(IMAGE_WIDTH * density);
      canvas!.height = Math.round(IMAGE_HEIGHT * density);
      renderProgress(progressRef.current);
    });
    if (canvas) resizeObserver.observe(canvas);

    return () => {
      disposed = true;
      resizeObserver.disconnect();
      if (animationRef.current !== null) cancelAnimationFrame(animationRef.current);
    };
  }, []);

  const playScream = () => {
    const scream = screamRef.current;
    if (!scream) return;
    scream.currentTime = 0;
    scream.volume = 0.88;
    void scream.play().catch(() => {
      // Audio can still be blocked when a browser does not preserve the initial gesture unlock.
    });
  };

  const primeScream = () => {
    const scream = screamRef.current;
    if (!scream) return;
    scream.volume = 0;
    void scream.play().then(
      () => {
        scream.pause();
        scream.currentTime = 0;
        scream.volume = 0.88;
      },
      () => {
        scream.volume = 0.88;
      },
    );
  };

  const advanceScene = () => {
    if (morphState === "morphing" || !imagesRef.current) return;

    if (morphState === "vampire") {
      setMorphState("castle");
      return;
    }

    if (morphState === "castle") {
      renderProgress(0);
      setMorphState("portrait");
      return;
    }

    playScream();
    const to = 1;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      renderProgress(to);
      setMorphState(to === 1 ? "vampire" : "portrait");
      return;
    }

    const from = progressRef.current;
    const startedAt = performance.now();
    setMorphState("morphing");

    const tick = (now: number) => {
      const elapsed = Math.min((now - startedAt) / MORPH_DURATION, 1);
      renderProgress(from + (to - from) * elapsed);

      if (elapsed < 1) {
        animationRef.current = requestAnimationFrame(tick);
      } else {
        animationRef.current = null;
        setMorphState(to === 1 ? "vampire" : "portrait");
      }
    };

    animationRef.current = requestAnimationFrame(tick);
  };

  const enterFullscreen = () => {
    if (document.fullscreenElement) return;
    const root = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    };
    const request = root.requestFullscreen?.bind(root) ?? root.webkitRequestFullscreen?.bind(root);
    if (!request) return;

    Promise.resolve(request()).catch(() => {
      // Mobile browsers may require the request to happen on the first tap.
    });
  };

  useEffect(() => {
    enterFullscreen();
  }, []);

  const accessibleLabel =
    morphState === "vampire"
      ? "Mostrar el castillo"
      : morphState === "castle"
        ? "Volver al retrato original"
        : morphState === "morphing"
          ? "Transformación en curso"
          : "Transformar el retrato";

  return (
    <main className="morph-page">
      {!hasStarted && (
        <button
          className="start-screen"
          type="button"
          onClick={() => {
            enterFullscreen();
            primeScream();
            setHasStarted(true);
          }}
        >
          Pulsa para comenzar
        </button>
      )}
      <button
        className="morph-stage"
        type="button"
        onPointerUp={(event) => {
          if (event.pointerType !== "touch") return;
          event.preventDefault();
          enterFullscreen();
          lastTouchRef.current = performance.now();
          advanceScene();
        }}
        onClick={() => {
          if (performance.now() - lastTouchRef.current < 500) return;
          enterFullscreen();
          advanceScene();
        }}
        aria-label={accessibleLabel}
        aria-busy={morphState === "morphing"}
      >
        <canvas
          ref={canvasRef}
          className="morph-canvas"
          width={IMAGE_WIDTH}
          height={IMAGE_HEIGHT}
          aria-hidden="true"
        />
        <span
          className={`blood-layer${morphState === "vampire" ? " blood-layer--active" : ""}`}
          aria-hidden="true"
        >
          {BLOOD_WAVES.map((wave) => (
            <img
              className="blood-wave"
              src={wave.src}
              alt=""
              draggable="false"
              key={wave.src}
              style={
                {
                  "--wave-delay": `${wave.delay}ms`,
                } as React.CSSProperties
              }
            />
          ))}
        </span>
        <img
          className={`castle-image${morphState === "castle" ? " castle-image--active" : ""}`}
          src="./assets/castle-final.png"
          alt=""
          width={IMAGE_WIDTH}
          height={IMAGE_HEIGHT}
          draggable="false"
          aria-hidden="true"
        />
        <span
          className={`morph-caption${morphState === "portrait" ? "" : " morph-caption--hidden"}`}
        >
          Pulsa para continuar
        </span>
      </button>
      <audio ref={screamRef} src="./assets/terrifying-scream.wav" preload="auto" />
      {!IS_STANDALONE_BUILD && window.location.protocol !== "file:" && (
        <a className="download-project" href="./proyecto-morph-standalone.zip" download>
          Descargar ZIP
        </a>
      )}
    </main>
  );
}
