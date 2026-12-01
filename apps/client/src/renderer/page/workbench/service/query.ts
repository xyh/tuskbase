class ValidationError extends Error {}

export const operators = ['eq', 'ne', 'gt', 'gte', 'lt', 'lte', 'contains', 'isNull', 'notNull'] as const;
export const quote = (name: string) => '"' + name.replaceAll('"', '""') + '"';
export function compileBuilder(input: unknown, allowed?: string[], inlineValues = false, count = false) {
    const query = parseBuilder(input);
    const check = (name: string) => {
        if (allowed && !allowed.includes(name)) throw new Error(`字段不存在：${name}`);
        return quote(name);
    };
    const values: unknown[] = [];
    const where = query.filters.map((f) => {
        const field = check(f.column);
        if (f.operator === 'isNull') return `${field} IS NULL`;
        if (f.operator === 'notNull') return `${field} IS NOT NULL`;
        values.push(f.operator === 'contains' ? `%${f.value.replace(/[\\%_]/g, '\\$&')}%` : f.value);
        const op = { eq: '=', ne: '<>', gt: '>', gte: '>=', lt: '<', lte: '<=', contains: 'ILIKE' }[f.operator];
        // 仅在用户明确转为 Raw SQL 时生成字面量，不对完整 SQL 做占位符文本替换。
        const literal =
            'E\'' +
            String(values[values.length - 1])
                .replaceAll('\\', '\\\\')
                .replaceAll('\'', '\'\'') +
            '\'';
        const parameter = inlineValues ? literal : '$' + values.length;
        return f.operator === 'contains' ? `${field}::text ${op} ${parameter} ESCAPE E'\\\\'` : `${field} ${op} ${parameter}`;
    });
    let text = `SELECT ${count ? 'COUNT(*)' : query.columns.length ? query.columns.map(check).join(', ') : '*'}\nFROM ${quote(query.schema)}.${quote(query.table)}`;
    if (where.length) text += '\nWHERE ' + where.join(`\n  ${query.logic} `);
    if (!count && query.orderBy) text += `\nORDER BY ${check(query.orderBy)} ${query.direction}`;
    if (!count) text += `\nLIMIT ${query.limit} OFFSET ${query.offset}`;
    return { text, values };
}

export type Builder = {
    schema: string;
    table: string;
    columns: string[];
    logic: 'AND' | 'OR';
    filters: { column: string; operator: typeof operators[number]; value: string }[];
    orderBy: string;
    direction: 'ASC' | 'DESC';
    limit: number;
    offset: number;
};

// 解析外部数据并补齐默认值，非法输入统一抛出参数错误
export function parseBuilder(input: unknown): Builder {
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new ValidationError();
    const data = input as Record<string, unknown>;
    const str = (value: unknown, min: number, max: number): string => {
        if (typeof value !== 'string' || value.length < min || value.length > max) throw new ValidationError();
        return value;
    };
    const integer = (value: unknown, min: number, max: number): number => {
        if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) throw new ValidationError();
        return value;
    };
    const columns = data.columns === undefined ? [] : data.columns;
    const filters = data.filters === undefined ? [] : data.filters;
    if (!Array.isArray(columns) || columns.length > 200 || !Array.isArray(filters) || filters.length > 50) throw new ValidationError();
    const logic = data.logic === undefined ? 'AND' : data.logic;
    const direction = data.direction === undefined ? 'ASC' : data.direction;
    if ((logic !== 'AND' && logic !== 'OR') || (direction !== 'ASC' && direction !== 'DESC')) throw new ValidationError();
    return {
        schema: str(data.schema, 1, 128),
        table: str(data.table, 1, 128),
        columns: columns.map((value) => str(value, 1, 128)),
        logic,
        filters: filters.map((filter) => {
            if (!filter || typeof filter !== 'object' || Array.isArray(filter)) throw new ValidationError();
            const item = filter as Record<string, unknown>;
            if (typeof item.operator !== 'string' || !operators.includes(item.operator as typeof operators[number])) throw new ValidationError();
            return { column: str(item.column, 1, 128), operator: item.operator as typeof operators[number], value: str(item.value === undefined ? '' : item.value, 0, 10000) };
        }),
        orderBy: str(data.orderBy === undefined ? '' : data.orderBy, 0, 128),
        direction,
        limit: integer(data.limit === undefined ? 50 : data.limit, 1, 500),
        offset: integer(data.offset === undefined ? 0 : data.offset, 0, 1000000),
    };
}
