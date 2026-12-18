// Unified CCXT Typed IR pipeline barrel exports (in-repo, TypeScript 6).

export * from './types.js';
export * from './printer.js';
export * from './program.js';
export * from './lower.js';
export { PythonPrinter, type IRClassMethodPrintOptions } from './printers/python.js';
export { PhpPrinter } from './printers/php.js';
export { JavaPrinter } from './printers/java.js';
export { GoPrinter } from './printers/go.js';
export { CSharpPrinter } from './printers/csharp.js';
export { RustPrinter } from './printers/rust.js';

import type { IRPrinter, IRTargetLang } from './printer.js';
import { PythonPrinter } from './printers/python.js';
import { PhpPrinter } from './printers/php.js';
import { JavaPrinter } from './printers/java.js';
import { GoPrinter } from './printers/go.js';
import { CSharpPrinter } from './printers/csharp.js';
import { RustPrinter } from './printers/rust.js';

export const REGISTERED_IR_PRINTERS: Partial<Record<IRTargetLang, () => IRPrinter>> = {
    python: () => new PythonPrinter(),
    php: () => new PhpPrinter(),
    java: () => new JavaPrinter(),
    go: () => new GoPrinter(),
    csharp: () => new CSharpPrinter(),
    rust: () => new RustPrinter(),
};

export function createIRPrinter(lang: IRTargetLang): IRPrinter {
    const factory = REGISTERED_IR_PRINTERS[lang];
    if (factory === undefined) {
        const supported = Object.keys(REGISTERED_IR_PRINTERS).join(', ');
        throw new Error(`Unsupported IR printer language "${lang}". Registered printers: ${supported}`);
    }
    return factory();
}
