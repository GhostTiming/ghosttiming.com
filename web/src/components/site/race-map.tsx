import { geoAlbersUsa, geoMercator, geoPath } from "d3-geo";
import { feature, mesh } from "topojson-client";
import type { Feature, FeatureCollection, Geometry } from "geojson";
import type { GeometryCollection, Topology } from "topojson-specification";
import statesTopo from "us-atlas/states-10m.json";
import type { CityPoint } from "@/lib/site-stats";
import styles from "@/app/home.module.css";

const topo = statesTopo as unknown as Topology<{ states: GeometryCollection<{ name: string }> }>;
const states = feature(topo, topo.objects.states) as FeatureCollection<Geometry, { name: string }>;
const borders = mesh(topo, topo.objects.states, (a, b) => a !== b);
const florida = states.features.find((f) => f.properties?.name === "Florida") as Feature<Geometry>;

const US_W = 960;
const US_H = 600;
const FL_W = 420;
const FL_H = 440;

function radius(events: number) {
  return 2.4 + Math.sqrt(events) * 1.4;
}

function Dots({
  points,
  project,
  scale = 1,
}: {
  points: CityPoint[];
  project: (p: [number, number]) => [number, number] | null;
  scale?: number;
}) {
  return (
    <g>
      {points.map((point) => {
        const xy = project([point.lng, point.lat]);
        if (!xy) return null;
        return (
          <circle
            key={`${point.lat},${point.lng}`}
            cx={xy[0]}
            cy={xy[1]}
            r={radius(point.events) * scale}
            className={styles.mapDot}
          >
            <title>{`${point.label}: ${point.events} ${point.events === 1 ? "race" : "races"}`}</title>
          </circle>
        );
      })}
    </g>
  );
}

export function RaceMap({ points }: { points: CityPoint[] }) {
  const usProjection = geoAlbersUsa().fitSize([US_W, US_H], states);
  const usPath = geoPath(usProjection);
  const flProjection = geoMercator().fitExtent(
    [
      [20, 20],
      [FL_W - 20, FL_H - 20],
    ],
    florida,
  );
  const flPath = geoPath(flProjection);
  const ordered = [...points].sort((a, b) => b.events - a.events);
  const inFlorida = ordered.filter(
    (p) => p.lat < 31.1 && p.lat > 24.3 && p.lng > -87.7 && p.lng < -79.8,
  );

  return (
    <div className={styles.mapGrid}>
      <figure className={styles.mapFigure}>
        <svg
          viewBox={`0 0 ${US_W} ${US_H}`}
          role="img"
          aria-label="Map of the United States with a dot for each city where Ghost Timing has worked races"
        >
          <path d={usPath(states) ?? ""} className={styles.mapLand} />
          <path d={usPath(borders) ?? ""} className={styles.mapBorders} />
          <Dots points={ordered} project={(p) => usProjection(p)} scale={0.6} />
        </svg>
        <figcaption>One dot per city. Bigger dots mean more races there.</figcaption>
      </figure>
      <figure className={styles.mapFigure}>
        <svg viewBox={`0 0 ${FL_W} ${FL_H}`} role="img" aria-label="Close-up map of Florida race cities">
          <path d={flPath(florida) ?? ""} className={styles.mapLand} />
          <Dots points={inFlorida} project={(p) => flProjection(p)} scale={0.75} />
        </svg>
        <figcaption>Florida up close, home turf.</figcaption>
      </figure>
    </div>
  );
}
