"use client";

import Image from "next/image";
import type { CSSProperties } from "react";

const ENERGY_PARTICLE_COUNT = 36;
const COSMOS_PARTICLE_COUNT = 56;

export function WikiBrandLoader({
  label,
}: {
  label: string;
}) {
  return (
    <div className="wiki-brand-loader" role="status" aria-live="polite" aria-busy="true" aria-label={label}>
      <div className="wiki-brand-loader-mark" aria-hidden="true">
        <div className="wiki-brand-loader-cosmos">
          <span className="wiki-brand-loader-cosmos-ambient" />
          <span className="wiki-brand-loader-cosmos-horizon" />
          <span className="wiki-brand-loader-cosmos-particles">
            {Array.from({ length: COSMOS_PARTICLE_COUNT }, (_, index) => {
              const radius = 150 + (index % 13) * 34;
              return (
                <span
                  key={index}
                  style={{
                    "--wiki-cosmos-angle": `${(360 / COSMOS_PARTICLE_COUNT) * index}deg`,
                    "--wiki-cosmos-delay": `${index * -0.07}s`,
                    "--wiki-cosmos-drift": `${index % 2 === 0 ? -18 : 18}deg`,
                    "--wiki-cosmos-radius": `${radius}px`,
                    "--wiki-cosmos-mid-radius": `${Math.round(radius * 0.56)}px`,
                    "--wiki-cosmos-inner-radius": `${Math.max(30, Math.round(radius * 0.18))}px`,
                    "--wiki-cosmos-size": `${2 + (index % 4)}px`,
                    "--wiki-cosmos-duration": `${2.8 + (index % 6) * 0.16}s`,
                  } as CSSProperties}
                />
              );
            })}
          </span>
        </div>
        <span className="wiki-brand-loader-energy-field" />
        <span className="wiki-brand-loader-energy-core" />
        <span className="wiki-brand-loader-energy-particles">
          {Array.from({ length: ENERGY_PARTICLE_COUNT }, (_, index) => (
            <span
              key={index}
              style={{
                "--wiki-loader-angle": `${(360 / ENERGY_PARTICLE_COUNT) * index}deg`,
                "--wiki-loader-delay": `${index * -0.09}s`,
                "--wiki-loader-distance": `${72 + (index % 5) * 8}px`,
                "--wiki-loader-drift": `${index % 2 === 0 ? -14 : 14}deg`,
                "--wiki-loader-size": `${3 + (index % 3)}px`,
                "--wiki-loader-duration": `${1.9 + (index % 4) * 0.12}s`,
              } as CSSProperties}
            />
          ))}
        </span>
        <span className="wiki-brand-loader-progress-ring" />
        <Image className="wiki-brand-loader-avatar" src="/lumiere-explorer-icon.png" alt="" width={112} height={112} priority />
      </div>
      <div className="wiki-brand-loader-copy">
        <strong>LUMIERE EXPLORER</strong>
        <span>{label}</span>
        <small>Đang xử lý dữ liệu thực tế</small>
      </div>
    </div>
  );
}
