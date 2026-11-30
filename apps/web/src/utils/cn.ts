import { cn as mergeClassNames } from 'cn';

// cn按参数顺序合并className，冲突的Tailwind类名由后者覆盖前者
export function cn(...values: (string | false | null | undefined)[]) {
    // 返回合并后的className字符串
    return mergeClassNames(...values);
}
