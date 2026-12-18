// Both bundler hints plus a non-literal specifier prevent Webpack, Rspack, Rollup, esbuild, and Vite from statically resolving Node-only modules.
export const dynamicImport = async (moduleName: string): Promise<any> => await import (/* webpackIgnore: true */ /* @vite-ignore */ moduleName);
