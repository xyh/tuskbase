import { useState } from 'react';

import { Field, Input, Select } from '@/components/base';

// FieldPage 使用与参考项目相同的标题、网格和角标展示本项目字段容器
export default function FieldPage() {
    // 字段仍由调用方维护值
    const [name, setName] = useState('订单查询');
    const [direction, setDirection] = useState('ASC');

    return (
        <div className="px-8 py-10">
            <div className="mx-auto flex w-full max-w-[64rem] flex-col gap-10">
                {/* 页面说明 */}
                <div className="flex items-end justify-between border-b border-line pb-4">
                    <div>
                        <div className="text-xl font-semibold">Field</div>
                        <div className="mt-1 text-sm text-muted">Label and control</div>
                    </div>
                    <span className="font-mono text-xs text-muted">UI / FIELD</span>
                </div>

                {/* 字段组合 */}
                <div>
                    <div className="mb-3 font-mono text-xs text-muted">COMPOSITION</div>
                    <div className="grid border-l border-t border-line lg:grid-cols-3">
                        <div className="relative flex min-h-36 items-center border-b border-r border-line px-8">
                            <span className="absolute left-0 top-0 border-b border-r border-line px-2 py-1 font-mono text-2xs text-muted">input</span>
                            <div className="w-full"><Field label="查询名称"><Input value={name} onValueChange={setName} /></Field></div>
                        </div>
                        <div className="relative flex min-h-36 items-center border-b border-r border-line px-8">
                            <span className="absolute left-0 top-0 border-b border-r border-line px-2 py-1 font-mono text-2xs text-muted">select</span>
                            <div className="w-full">
                                <Field label="排序方向">
                                    <Select
                                        aria-label="示例排序方向" placeholder="示例排序方向"
                                        value={direction}
                                        onValueChange={setDirection}
                                        options={[{ value: 'ASC', label: '升序' }, { value: 'DESC', label: '降序' }]}
                                    />
                                </Field>
                            </div>
                        </div>
                        <div className="min-h-36 border-b border-r border-line" />
                    </div>
                    <div role="status" className="mt-3 text-xs text-muted">{name || '未命名查询'} · {direction}</div>
                </div>
            </div>
        </div>
    );
}
