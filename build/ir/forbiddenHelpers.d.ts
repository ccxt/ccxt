export interface ForbiddenHelperHit {
    helper: string;
    line: number;
    lineText: string;
}

export interface HelperFallbackRecord {
    helper: string;
    file: string;
    line: number;
    col: number;
    snippet: string;
    typeInfo?: string;
}

export declare const FORBIDDEN_HELPERS_BY_LANG: Record<string, readonly string[]>;
export declare function normalizeLang(lang: string): string;
export declare function stripCodeStringsAndComments(code: string, lang: string): string;
export declare function findForbiddenHelperCalls(code: string, lang: string, forbidden: ReadonlySet<string>): ForbiddenHelperHit[];
export declare function assertNoForbiddenHelpers(
    code: string,
    lang: string,
    forbidden: ReadonlySet<string>,
    sourceFile?: string,
    recordedFallbacks?: readonly HelperFallbackRecord[],
): void;
