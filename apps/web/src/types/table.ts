export interface Table {
    schema: string;
    name: string;
    kind: string;
    estimatedRows: number | null;
}
