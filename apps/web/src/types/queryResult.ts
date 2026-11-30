export interface QueryResult {
    columns: string[];
    rows: unknown[][];
    elapsedMs: number;
    truncated: boolean;
}
