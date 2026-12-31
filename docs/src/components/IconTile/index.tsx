import type {ReactNode} from 'react';
import type {UiIconName} from '@aliasvault/models/icons';
import Icon from '@site/src/components/Icon';

import styles from './styles.module.css';

/** Primary-tinted square holding an app icon, like the icon tiles on the website. */
export default function IconTile({icon}: {icon: UiIconName}): ReactNode {
  return (
    <div className={styles.iconTile}>
      <Icon name={icon} />
    </div>
  );
}
