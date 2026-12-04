export const operators = [
    'eq', 'ne', 'gt', 'gte', 'lt', 'lte', 'contains', 'notContains', 'startsWith', 'endsWith',
    'in', 'notIn', 'between', 'betweenLeftOpen', 'betweenRightOpen', 'betweenOpen', 'isNull', 'notNull',
] as const;
export const valueTypes = ['auto', 'text', 'number', 'boolean', 'date', 'timestamp', 'timestamptz', 'uuid', 'json'] as const;
export type Operator = typeof operators[number];
export type ValueType = typeof valueTypes[number];
export type Logic = 'AND' | 'OR';
export interface FilterCondition {
    id: string;
    type: 'condition';
    column: string;
    operator: Operator;
    valueType: ValueType;
    value: string;
    valueTo: string;
}
export interface FilterGroup {
    id: string;
    type: 'group';
    logic: Logic;
    children: FilterNode[];
}
export type FilterNode = FilterCondition | FilterGroup;
export interface Builder {
    schema: string;
    table: string;
    columns: string[];
    where: FilterGroup;
    orderBy: string;
    direction: 'ASC' | 'DESC';
    limit: number;
    offset: number;
}
export const MAX_FILTER_NODES = 50;
export const MAX_GROUP_DEPTH = 3;
export function emptyGroup(): FilterGroup {
    return { id: crypto.randomUUID(), type: 'group', logic: 'AND', children: [] };
}
