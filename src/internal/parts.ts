import type { CSSProperties } from "react";

export interface PartStyles<K extends string> {
  classNames?: Partial<Record<K, string>>;
  styles?: Partial<Record<K, CSSProperties>>;
}

export function part<K extends string>(
  props: PartStyles<K>,
  key: K,
  base: string,
  style?: CSSProperties,
) {
  const extra = props.classNames?.[key];
  const overrides = props.styles?.[key];
  return {
    className: extra ? `${base} ${extra}` : base,
    style: overrides ? { ...style, ...overrides } : style,
  };
}
