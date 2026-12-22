import nextCoreWebVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";

const eslintConfig = [
  ...nextCoreWebVitals,
  ...nextTypescript,
  {
    ignores: [".next/**", "out/**", "node_modules/**", "scripts/data/**"],
  },
  {
    rules: {
      // Static local <img> tags are intentionally used with unoptimized images.
      "@next/next/no-img-element": "off",
    },
  },
];

export default eslintConfig;
