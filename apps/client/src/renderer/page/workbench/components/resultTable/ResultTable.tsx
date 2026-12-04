import { memo, useEffect, useRef, useState } from 'react';

import { ContextMenu, ScrollArea } from '@/components/base';
import { ResultCell } from '@/page/workbench/components/resultTable/ResultCell';
import { RowJsonDialog } from '@/page/workbench/components/resultTable/RowJsonDialog';
import type { QueryResult } from '@/types/queryResult';

interface ResultTableProps {
    result: QueryResult;
    offset: number;
}

const typeNames: Record<number, string> = {
    16: 'bool', 17: 'bytea', 18: 'char', 20: 'int8', 21: 'int2', 23: 'int4',
    25: 'text', 26: 'oid', 114: 'json', 142: 'xml', 650: 'cidr', 700: 'float4',
    701: 'float8', 790: 'money', 869: 'inet', 1042: 'char', 1043: 'varchar',
    1082: 'date', 1083: 'time', 1114: 'timestamp', 1184: 'timestamptz',
    1186: 'interval', 1266: 'timetz', 1560: 'bit', 1562: 'varbit', 1700: 'numeric',
    2950: 'uuid', 3802: 'jsonb',
};

function ColumnHeading({ name, typeOid }: { name: string; typeOid?: number }) {
    const type = name.toLowerCase() === 'id' || typeOid === undefined ? undefined : typeNames[typeOid];
    return <span className="inline-flex items-center gap-1.5"><span>{name}</span>{type && <span className="rounded-full bg-gray-200/70 px-1.5 text-2xs font-normal text-muted">{type}</span>}</span>;
}

// ResultTable 将固定表头与纵向滚动内容分离，并同步列宽和横向位置
export const ResultTable = memo(function ResultTable({ result, offset }: ResultTableProps) {
    const tableRef = useRef<HTMLTableElement>(null);
    const headerRef = useRef<HTMLDivElement>(null);
    const [jsonRow, setJsonRow] = useState<{ columns: string[]; values: unknown[]; typeOids?: (number | undefined)[] } | null>(null);
    const [jsonCell, setJsonCell] = useState<{ column: string; value: unknown } | null>(null);
    useEffect(() => {
        const leave = () => { setJsonRow(null); setJsonCell(null); };
        window.addEventListener('tuskbase:leave-workbench', leave);
        return () => window.removeEventListener('tuskbase:leave-workbench', leave);
    }, []);
    const [widths, setWidths] = useState<number[]>([]);
    const [tableWidth, setTableWidth] = useState(0);

    useEffect(() => {
        const table = tableRef.current;
        if (!table) return;
        const measure = () => {
            const cells = table.querySelectorAll<HTMLTableCellElement>('thead th');
            setWidths(Array.from(cells, cell => cell.getBoundingClientRect().width));
            setTableWidth(table.getBoundingClientRect().width);
        };
        const observer = new ResizeObserver(measure);
        observer.observe(table);
        table.querySelectorAll('thead th').forEach(cell => observer.observe(cell));
        measure();
        return () => observer.disconnect();
    }, [result]);

    return (
        <>
            <div ref={headerRef} className="shrink-0 overflow-hidden bg-panel" aria-hidden="true">
                <table className="border-collapse whitespace-nowrap text-left text-sm" style={{ width: tableWidth || '100%', tableLayout: widths.length ? 'fixed' : 'auto' }}>
                    {widths.length > 0 && <colgroup>{widths.map((width, index) => <col key={index} style={{ width }} />)}</colgroup>}
                    <thead><tr>
                        <th className="border-r border-b border-line px-2 py-1 text-center font-normal text-gray-400">#</th>
                        {result.columns.map((column, index) => <th key={index} className="overflow-hidden border-r border-b border-line px-3 py-1 font-medium"><ColumnHeading name={column} typeOid={result.columnTypeOids?.[index]} /></th>)}
                    </tr></thead>
                </table>
            </div>
            <ScrollArea horizontal className="min-h-0 flex-1" aria-label="查询结果内容" onViewportScroll={(event) => {
                if (headerRef.current) headerRef.current.scrollLeft = event.currentTarget.scrollLeft;
            }}>
                <table ref={tableRef} className="w-full border-collapse whitespace-nowrap text-left text-sm">
                    <thead className="invisible" aria-hidden="true"><tr>
                        <th className="h-0 w-10 border-0 px-2 py-0 text-center text-[0px] leading-[0]">#</th>
                        {result.columns.map((column, index) => <th key={index} className="h-0 max-w-72 border-0 px-3 py-0 text-[0px] leading-[0]"><div className="h-0 overflow-hidden text-sm font-medium"><ColumnHeading name={column} typeOid={result.columnTypeOids?.[index]} /></div></th>)}
                    </tr></thead>
                    <tbody>
                        {
                            result.rows.map((row, index) => {
                                const viewRow = () => {
                                    setJsonCell(null);
                                    setJsonRow({ columns: result.columns, values: row, typeOids: result.columnTypeOids });
                                };
                                return (
                                    <tr key={index} className="hover:bg-blue-50/40">
                                        <ContextMenu renderTrigger items={[{ label: '查看整行 JSON', onSelect: viewRow }]}>
                                            <td className="border-r border-b border-gray-100 px-2 py-1 text-center tabular-nums text-gray-400">
                                                {index + 1 + offset}
                                            </td>
                                        </ContextMenu>
                                        {
                                            row.map((value, cellIndex) => {
                                                const text = value === null ? 'NULL' : typeof value === 'object' ? JSON.stringify(value) : String(value);
                                                const typeOid = result.columnTypeOids?.[cellIndex];
                                                const isJson = typeOid === 114 || typeOid === 3802;
                                                const preview = cellPreview(value, text, isJson);
                                                const viewJson = isJson && value !== null ? () => {
                                                    setJsonRow(null);
                                                    setJsonCell({ column: result.columns[cellIndex], value });
                                                } : undefined;
                                                return (
                                                    <ResultCell
                                                        key={`${cellIndex}:${text}`}
                                                        text={text}
                                                        isNull={value === null}
                                                        preview={preview}
                                                        onViewRow={viewRow}
                                                        onViewJson={viewJson}
                                                    />
                                                );
                                            })
                                        }
                                    </tr>
                                );
                            })
                        }
                    </tbody>
                </table>
                {!result.rows.length && <div className="flex min-h-48 flex-col items-center justify-center px-8 py-12 text-center"><h2 className="text-base font-medium text-gray-600">查询成功，没有匹配的数据</h2><p className="mt-2 text-xs text-muted">尝试调整筛选条件后重新运行。</p></div>}
            </ScrollArea>
            <RowJsonDialog row={jsonRow} cell={jsonCell} onClose={() => { setJsonRow(null); setJsonCell(null); }} />
        </>
    );
});

// 预览只用于定位目标；复制始终使用未经截断的原值
function cellPreview(value: unknown, text: string, isJson: boolean) {
    let preview = text;
    if (isJson && typeof value === 'string') {
        try { preview = JSON.stringify(JSON.parse(value)); } catch { /* 无法解析时保留原文预览 */ }
    }
    if (!isJson && typeof value === 'string') preview = `"${text}"`;
    return preview.replace(/\r\n|\r|\n/g, '↵').replace(/\t/g, '⇥');
}
