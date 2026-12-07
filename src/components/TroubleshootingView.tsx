import React, { useState } from 'react';
import { useTranslation } from '../i18n';
import { SubTabBar } from './SubTabBar';
import { TroubleshootingModal } from './TroubleshootingModal';
import { LogViewerModal } from './LogViewerModal';

type TroubleshootingSubTab = 'checks' | 'logs';

interface TroubleshootingViewProps {
  modsFolderPath: string;
}

/**
 * One Troubleshooting tab for everything diagnostic: the health checks and the
 * Player.log viewer, which used to be a Settings entry and its own dialog.
 */
export const TroubleshootingView: React.FC<TroubleshootingViewProps> = ({
  modsFolderPath,
}) => {
  const { t } = useTranslation();
  const [subTab, setSubTab] = useState<TroubleshootingSubTab>('checks');

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      <SubTabBar
        active={subTab}
        onChange={setSubTab}
        items={[
          { id: 'checks', label: t('troubleshooting.checksTab', 'Checks') },
          { id: 'logs', label: t('troubleshooting.logsTab', 'Game log') },
        ]}
      />

      {subTab === 'checks' ? (
        <TroubleshootingModal
          variant="page"
          isOpen
          modsFolderPath={modsFolderPath}
        />
      ) : (
        <LogViewerModal variant="page" isOpen />
      )}
    </div>
  );
};
