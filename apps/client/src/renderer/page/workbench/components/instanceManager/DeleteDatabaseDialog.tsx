import { useState } from 'react';

import { Dialog } from '@base-ui/react/dialog';

import { Button, Field, Input } from '@/components/base';
import { cn } from '@/utils/cn';

interface DeleteDatabaseDialogProps {
    database: string;
    pending: boolean;
    writeProtected: boolean;
    onCancel: () => void;
    onConfirm: () => void;
}

// 两次确认只是客户端防误操作，不进入Proxy请求或协议。
export function DeleteDatabaseDialog({ database, pending, writeProtected, onCancel, onConfirm }: DeleteDatabaseDialogProps) {
    const [step, setStep] = useState<'confirm' | 'type'>('confirm');
    const [confirmation, setConfirmation] = useState('');
    const expected = `delete ${database}`;
    const canDelete = !writeProtected && !pending && confirmation === expected;
    return <Dialog.Root key={step} open onOpenChange={open => { if (!open && !pending) onCancel(); }}>
        <Dialog.Portal>
            <Dialog.Backdrop className="fixed inset-0 z-[90] bg-black/30" />
            <Dialog.Viewport className="fixed inset-0 z-[90] flex items-center justify-center p-5">
                <Dialog.Popup className="w-full max-w-lg rounded-3xl border border-line bg-white p-5 shadow-xl outline-none">
                    <Dialog.Title className="font-medium">{step === 'confirm' ? '确认删除数据库' : '输入删除确认'}</Dialog.Title>
                    <Dialog.Description className="mt-3 text-sm text-muted">
                        {step === 'confirm' ? '删除将永久移除该数据库及其全部数据，此操作无法撤销。' : '请精确输入下面的完整短语，确认删除该数据库。'}
                    </Dialog.Description>
                    {step === 'confirm' ? <>
                        <p className="mt-3 max-h-28 overflow-auto break-all whitespace-pre-wrap rounded-md bg-panel px-3 py-2 font-mono text-sm">{database}</p>
                        <div className="mt-5 flex justify-end gap-2">
                            <Button autoFocus size="sm" appearance="ghost" onPress={onCancel}>取消</Button>
                            <Button size="sm" tone="danger" appearance="solid" isDisabled={writeProtected} onPress={() => setStep('type')}>继续删除</Button>
                        </div>
                    </> : <form onSubmit={event => { event.preventDefault(); if (canDelete) onConfirm(); }}>
                        <code className="mt-3 block max-h-28 select-all overflow-auto break-all whitespace-pre-wrap rounded-md bg-panel px-3 py-2 text-sm">{expected}</code>
                        <div className="mt-3"><Field label="确认短语">
                            {/[\r\n]/.test(database) ? (
                                <textarea autoFocus aria-label="确认短语" rows={2} autoComplete="off" spellCheck={false}
                                    disabled={pending} value={confirmation} onChange={event => setConfirmation(event.target.value)}
                                    className={cn('w-full resize-y rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-field)]',
                                        'px-2.5 py-2 font-mono text-sm outline-none focus:border-[var(--app-text-soft)] disabled:opacity-50')} />
                            ) : (
                                <Input autoFocus size="sm" aria-label="确认短语" autoComplete="off" spellCheck={false} disabled={pending}
                                    value={confirmation} onValueChange={setConfirmation} className="font-mono" />
                            )}
                        </Field></div>
                        <div className="mt-5 flex justify-end gap-2">
                            <Button size="sm" appearance="ghost" isDisabled={pending} onPress={onCancel}>取消</Button>
                            <Button type="submit" size="sm" tone="danger" appearance="solid" isDisabled={!canDelete} isPending={pending}>删除数据库</Button>
                        </div>
                    </form>}
                </Dialog.Popup>
            </Dialog.Viewport>
        </Dialog.Portal>
    </Dialog.Root>;
}
