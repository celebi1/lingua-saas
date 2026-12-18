import type { CSSProperties, ReactNode } from 'react';
import type { TargetLang } from '../api/types';

interface DirectionalTextProps {
  lang?: TargetLang | string | null;
  isRtl?: boolean;
  as?: 'span' | 'p' | 'div';
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
}

export function DirectionalText({
  lang,
  isRtl,
  as: Tag = 'span',
  className,
  style,
  children,
}: DirectionalTextProps) {
  const rtl = Boolean(isRtl) || lang === 'AR';
  if (!rtl) {
    return (
      <Tag className={className} style={style}>
        {children}
      </Tag>
    );
  }
  return (
    <Tag
      dir="rtl"
      lang="ar"
      className={className}
      style={{ unicodeBidi: 'isolate', ...style }}
    >
      {children}
    </Tag>
  );
}
