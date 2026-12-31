import {createElement, type ReactNode, type SVGProps} from 'react';
import {UiIcons, type UiIconName} from '@aliasvault/models/icons';

type IconProps = Omit<SVGProps<SVGSVGElement>, 'name'> & {name: UiIconName};

/** A UI icon from the catalog shared by all apps (core/assets/icons). */
export default function Icon({name, ...props}: IconProps): ReactNode {
  const {viewBox, attrs, nodes} = UiIcons[name];
  return (
    <svg viewBox={viewBox} aria-hidden {...attrs} {...props}>
      {nodes.map(([tag, nodeAttrs], index) => createElement(tag, {key: index, ...nodeAttrs}))}
    </svg>
  );
}
