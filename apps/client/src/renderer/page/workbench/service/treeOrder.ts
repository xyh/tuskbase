const collator = new Intl.Collator('en', { sensitivity: 'base' });
export function compareNames(a: string, b: string) {
    return collator.compare(a, b) || a.localeCompare(b, 'en');
}
export function moveInstance<T extends { id: string }>(items: T[], source: string, target: string, after: boolean): T[] {
    if (source === target || !items.some(item => item.id === source) || !items.some(item => item.id === target)) return items;
    const moving = items.find(item => item.id === source)!;
    const next = items.filter(item => item.id !== source);
    next.splice(next.findIndex(item => item.id === target) + (after ? 1 : 0), 0, moving);
    return next;
}
