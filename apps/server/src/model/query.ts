export type Column = { name: string; type: string; nullable: boolean; primary: boolean };
export type Table = { schema: string; name: string; kind: string; estimatedRows: number | null };
export type QueryResult = {
    columns: string[];
    rows: unknown[][];
    elapsedMs: number;
    truncated: boolean;
};
