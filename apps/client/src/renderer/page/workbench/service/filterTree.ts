import type { FilterCondition, FilterGroup, FilterNode, ValueType } from '@/types/builder';
import { MAX_GROUP_DEPTH, operators } from '@/types/builder';

export function inferValueType(type: string): ValueType {
    if (/\[\]$/.test(type)) return 'auto';
    if (/^(smallint|integer|bigint|int[248]?|numeric|decimal|real|double precision|float[48]?)(\b|\()/i.test(type)) return 'number';
    if (/^bool/i.test(type)) return 'boolean';
    if (/^date$/i.test(type)) return 'date';
    if (/^timestamp.*with time zone|^timestamptz/i.test(type)) return 'timestamptz';
    if (/^timestamp/i.test(type)) return 'timestamp';
    if (/^uuid$/i.test(type)) return 'uuid';
    if (/^jsonb?$/i.test(type)) return 'json';
    if (/^(text|character|varchar|char)(\b|\()/i.test(type)) return 'text';
    return 'auto';
}
export function fieldFilterOptions(type: string) {
    const valueType = inferValueType(type);
    const ordered = ['text', 'number', 'date', 'timestamp', 'timestamptz'].includes(valueType);
    return {
        operators: operators.filter(operator => ['eq', 'ne', 'in', 'notIn', 'isNull', 'notNull'].includes(operator)
            || valueType === 'text' && ['contains', 'notContains', 'startsWith', 'endsWith'].includes(operator)
            || ordered && (['gt', 'gte', 'lt', 'lte'].includes(operator) || operator.startsWith('between'))),
        valueTypes: [valueType],
    };
}
export function newCondition(column: string, type: string): FilterCondition {
    const valueType = inferValueType(type);
    return { id: crypto.randomUUID(), type: 'condition', column, operator: 'eq', valueType, value: valueType === 'boolean' ? 'true' : '', valueTo: '' };
}
export function findNode(root: FilterNode, id: string): FilterNode | undefined {
    if (root.id === id) return root;
    if (root.type === 'group') for (const child of root.children) {
        const found = findNode(child, id);
        if (found) return found;
    }
}
export function countNodes(root: FilterNode): number {
    return 1 + (root.type === 'group' ? root.children.reduce((sum, child) => sum + countNodes(child), 0) : 0);
}
export function treeDepth(root: FilterNode): number {
    return root.type === 'group' ? 1 + Math.max(0, ...root.children.map(treeDepth)) : 0;
}
export function updateNode(root: FilterGroup, id: string, update: (node: FilterNode) => FilterNode): FilterGroup {
    if (root.id === id) return update(root) as FilterGroup;
    return { ...root, children: root.children.map(child => child.id === id ? update(child)
        : child.type === 'group' ? updateNode(child, id, update) : child) };
}
export function removeNode(root: FilterGroup, id: string): FilterGroup {
    return { ...root, children: root.children.filter(child => child.id !== id).map(child => child.type === 'group' ? removeNode(child, id) : child) };
}
// before不存在表示追加到组末尾；禁止根组移动、循环嵌套以及超深分组。
export function moveFilterNode(root: FilterGroup, source: string, destination: string, before?: string): FilterGroup {
    const moving = findNode(root, source);
    const target = findNode(root, destination);
    if (!moving || source === root.id || target?.type !== 'group' || findNode(moving, destination) || source === before) return root;
    if (before && !target.children.some(child => child.id === before)) return root;
    const sourceIndex = target.children.findIndex(child => child.id === source);
    if (sourceIndex >= 0 && before === target.children[sourceIndex + 1]?.id) return root;
    const removed = removeNode(root, source);
    const result = updateNode(removed, destination, node => {
        if (node.type !== 'group') return node;
        const children = [...node.children];
        children.splice(before ? children.findIndex(child => child.id === before) : children.length, 0, moving);
        return { ...node, children };
    });
    return treeDepth(result) <= MAX_GROUP_DEPTH ? result : root;
}
