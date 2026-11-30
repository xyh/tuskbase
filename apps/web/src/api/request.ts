export async function api<T>(url: string, options?: RequestInit): Promise<T> {
    const r = await fetch(url, options);
    const data = await r.json();
    if (!r.ok) throw new Error(data.error || '请求失败');
    return data;
}
