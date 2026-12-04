import type { Builder, FilterCondition, FilterGroup, FilterNode, ValueType } from '@/types/builder';
import { MAX_FILTER_NODES, MAX_GROUP_DEPTH, operators, valueTypes } from '@/types/builder';

export { operators } from '@/types/builder';
export const quote = (name: string) => '"' + name.replaceAll('"', '""') + '"';
class ValidationError extends Error {
    constructor(message = '查询条件格式无效，请重新创建查询') { super(message); }
}
export const noValue = (operator: string) => operator === 'isNull' || operator === 'notNull';
export const isRange = (operator: string) => operator.startsWith('between');
export const isList = (operator: string) => operator === 'in' || operator === 'notIn';
export const isTextMatch = (operator: string) => ['contains', 'notContains', 'startsWith', 'endsWith'].includes(operator);

const casts: Record<ValueType, string> = {
    auto: '', text: 'text', number: 'numeric', boolean: 'boolean', date: 'date', timestamp: 'timestamp',
    timestamptz: 'timestamptz', uuid: 'uuid', json: 'jsonb',
};
export function validateValue(value: string, type: ValueType): string {
    if (type === 'auto' || type === 'text') return '';
    const trimmed = value.trim();
    if (!trimmed) return '请输入值';
    if (type === 'number' && !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(trimmed)) return '请输入有效数字';
    if (type === 'boolean' && !['true', 'false'].includes(trimmed)) return '请选择 true 或 false';
    if (type === 'uuid' && !/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(trimmed)) return '请输入有效 UUID';
    if (type === 'date' || type === 'timestamp' || type === 'timestamptz') {
        const date = trimmed.slice(0, 10);
        const parsed = new Date(`${date}T00:00:00Z`);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
            return '请输入有效日期，格式为 YYYY-MM-DD';
        }
        if (type === 'date' && trimmed !== date) return '日期格式为 YYYY-MM-DD';
        if (type !== 'date') {
            const pattern = /^\d{4}-\d{2}-\d{2}[T ](?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,6})?)?/;
            const suffix = type === 'timestamptz' ? '(?:Z|[+-](?:[01]\\d|2[0-3]):[0-5]\\d)' : '';
            if (!new RegExp(pattern.source + suffix + '$', 'i').test(trimmed)) {
                return type === 'timestamptz' ? '请输入带时区的时间，例如 2026-01-01 12:00:00+08:00' : '请输入时间，例如 2026-01-01 12:00:00';
            }
        }
    }
    if (type === 'json') {
        try { JSON.parse(value); } catch { return '请输入有效 JSON'; }
    }
    return '';
}
export function listValues(filter: FilterCondition): string[] {
    return filter.value.split(/\r?\n/).filter(line => line.trim() !== '');
}
export function conditionError(filter: FilterCondition): string {
    if (!filter.column) return '请选择字段';
    if (noValue(filter.operator)) return '';
    const values = isList(filter.operator) ? listValues(filter) : isRange(filter.operator) ? [filter.value, filter.valueTo] : [filter.value];
    if (!values.length) return '请至少输入一个值，每行一个';
    for (const value of values) {
        if (!value.trim()) return '请输入值';
        const error = validateValue(value, isTextMatch(filter.operator) ? 'text' : filter.valueType);
        if (error) return error;
    }
    return '';
}

// 只接受新的条件树结构，不对旧的平铺条件做迁移。
export function parseBuilder(input: unknown): Builder {
    const object = (value: unknown): Record<string, unknown> => {
        if (!value || typeof value !== 'object' || Array.isArray(value)) throw new ValidationError();
        return value as Record<string, unknown>;
    };
    const str = (value: unknown, min: number, max: number): string => {
        if (typeof value !== 'string' || value.length < min || value.length > max || value.includes('\0')) throw new ValidationError();
        return value;
    };
    const integer = (value: unknown, min: number, max: number): number => {
        if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) throw new ValidationError();
        return value;
    };
    const ids = new Set<string>();
    let total = 0;
    const node = (value: unknown, depth: number): FilterNode => {
        if (++total > MAX_FILTER_NODES || depth > MAX_GROUP_DEPTH) throw new ValidationError('条件数量或分组层数超出上限');
        const item = object(value);
        const id = str(item.id, 1, 64);
        if (ids.has(id)) throw new ValidationError('条件标识重复');
        ids.add(id);
        if (item.type === 'group') {
            if (depth >= MAX_GROUP_DEPTH) throw new ValidationError('分组最多支持三层');
            if ((item.logic !== 'AND' && item.logic !== 'OR') || !Array.isArray(item.children)) throw new ValidationError();
            return { id, type: 'group', logic: item.logic, children: item.children.map(child => node(child, depth + 1)) };
        }
        if (item.type !== 'condition' || !operators.includes(item.operator as typeof operators[number])
            || !valueTypes.includes(item.valueType as ValueType)) throw new ValidationError();
        return { id, type: 'condition', column: str(item.column, 0, 128), operator: item.operator as FilterCondition['operator'],
            valueType: item.valueType as ValueType, value: str(item.value, 0, 10000), valueTo: str(item.valueTo, 0, 10000) };
    };
    const data = object(input);
    const where = node(data.where, 0);
    if (where.type !== 'group') throw new ValidationError();
    if (!Array.isArray(data.columns) || data.columns.length > 200) throw new ValidationError();
    if (data.direction !== 'ASC' && data.direction !== 'DESC') throw new ValidationError();
    return {
        schema: str(data.schema, 1, 128), table: str(data.table, 1, 128), columns: data.columns.map(value => str(value, 1, 128)),
        where, orderBy: str(data.orderBy, 0, 128), direction: data.direction,
        limit: integer(data.limit, 1, 500), offset: integer(data.offset, 0, 1000000),
    };
}

export function compileBuilder(input: unknown, allowed?: string[], inlineValues = false, count = false) {
    const query = parseBuilder(input);
    const check = (name: string) => {
        if (allowed && !allowed.includes(name)) throw new ValidationError(`字段不存在：${name}`);
        return quote(name);
    };
    const values: string[] = [];
    const parameter = (value: string, type: ValueType) => {
        const normalized = type === 'text' || type === 'auto' || type === 'json' ? value : value.trim();
        values.push(normalized);
        const literal = `E'${normalized.replaceAll('\\', '\\\\').replaceAll('\'', '\'\'')}'`;
        return (inlineValues ? literal : '$' + values.length) + (casts[type] ? `::${casts[type]}` : '');
    };
    const condition = (filter: FilterCondition) => {
        // 未填完或无效的条件不参与预览、执行和计数，也不占用参数编号。
        if (conditionError(filter) || allowed && !allowed.includes(filter.column)) return '';
        const field = check(filter.column);
        if (filter.operator === 'isNull') return `${field} IS NULL`;
        if (filter.operator === 'notNull') return `${field} IS NOT NULL`;
        if (isTextMatch(filter.operator)) {
            const escaped = filter.value.replace(/[\\%_]/g, '\\$&');
            const value = filter.operator === 'startsWith' ? `${escaped}%` : filter.operator === 'endsWith' ? `%${escaped}` : `%${escaped}%`;
            return `${field}::text ${filter.operator === 'notContains' ? 'NOT ILIKE' : 'ILIKE'} ${parameter(value, 'text')} ESCAPE E'\\\\'`;
        }
        const comparable = filter.valueType === 'json' ? `${field}::jsonb` : field;
        if (isList(filter.operator)) {
            const list = listValues(filter).map(value => parameter(value, filter.valueType));
            return `${comparable} ${filter.operator === 'notIn' ? 'NOT IN' : 'IN'} (${list.join(', ')})`;
        }
        if (isRange(filter.operator)) {
            const left = ['betweenLeftOpen', 'betweenOpen'].includes(filter.operator) ? '>' : '>=';
            const right = ['betweenRightOpen', 'betweenOpen'].includes(filter.operator) ? '<' : '<=';
            return `(${comparable} ${left} ${parameter(filter.value, filter.valueType)} AND ${comparable} ${right} ${parameter(filter.valueTo, filter.valueType)})`;
        }
        const comparisons: Record<string, string> = { eq: '=', ne: '<>', gt: '>', gte: '>=', lt: '<', lte: '<=' };
        const op = comparisons[filter.operator];
        return `${comparable} ${op} ${parameter(filter.value, filter.valueType)}`;
    };
    const group = (value: FilterGroup): string => {
        const parts = value.children.map(child => child.type === 'group' ? group(child) : condition(child)).filter(Boolean);
        return parts.length ? `(${parts.join(` ${value.logic} `)})` : '';
    };
    const where = group(query.where);
    let text = `SELECT ${count ? 'COUNT(*)' : query.columns.length ? query.columns.map(check).join(', ') : '*'}\nFROM ${quote(query.schema)}.${quote(query.table)}`;
    if (where) text += '\nWHERE ' + where;
    if (!count && query.orderBy) text += `\nORDER BY ${check(query.orderBy)} ${query.direction}`;
    if (!count) text += `\nLIMIT ${query.limit} OFFSET ${query.offset}`;
    return { text, values };
}
