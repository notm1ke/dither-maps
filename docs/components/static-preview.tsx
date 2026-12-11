import { renderStaticSvg } from 'dither-maps/static';

const at = { SFO: [-122.38, 37.62], JFK: [-73.78, 40.64], LHR: [-0.45, 51.47], NRT: [140.39, 35.77] } as const;

// rendered on the server, like an Open Graph image would be
export function StaticPreview() {
  const svg = renderStaticSvg({
    width: 1200,
    height: 630,
    background: '#000000',
    arcs: [
      { from: [...at.SFO], to: [...at.JFK] },
      { from: [...at.JFK], to: [...at.LHR] },
      { from: [...at.NRT], to: [...at.SFO] },
    ],
    planes: [{ from: [...at.JFK], to: [...at.LHR], along: 0.5 }],
    pins: Object.values(at).map(([lon, lat]) => ({ lon, lat })),
  });
  return (
    <div
      className="not-prose overflow-hidden rounded-lg border [&>svg]:h-auto [&>svg]:w-full"
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}
