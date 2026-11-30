export interface Builder {
    schema: string;
    table: string;
    columns: string[];
    logic: 'AND' | 'OR';
    filters: { column: string; operator: 'eq' | 'ne' | 'gt' | 'gte' | 'lt' | 'lte' | 'contains' | 'isNull' | 'notNull'; value: string }[];
    orderBy: string;
    direction: 'ASC' | 'DESC';
    limit: number;
    offset: number;
}
