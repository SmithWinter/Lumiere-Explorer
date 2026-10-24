import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";

export default defineConfig([
  ...nextVitals,
  ...nextTypescript,
  {
    rules: {
      // eslint-plugin-react-hooks v7 compiler-aware rules. The existing components
      // reset or derive state inside effects and read refs while rendering by design;
      // untangling those needs per-component redesign, so they report as warnings
      // until each component is reworked.
      "react-hooks/set-state-in-effect": "warn",
      "react-hooks/refs": "warn",
    },
  },
  globalIgnores([".next/**", ".next-build-check/**", "out/**", "build/**", "next-env.d.ts"]),
]);
