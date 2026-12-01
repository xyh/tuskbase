export interface QueryResult {
    columns: string[];
    columnTypeOids?: (number | undefined)[];
    rows: unknown[][];
    elapsedMs: number;
    truncated: boolean;
}
