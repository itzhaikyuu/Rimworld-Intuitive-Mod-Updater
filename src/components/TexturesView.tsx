import React, { useState } from 'react';
import { useTranslation } from '../i18n';
import { SubTabBar } from './SubTabBar';
import { TextureOptimizerView } from './TextureOptimizerView';
import { TextureConflictsView } from './TextureConflictsView';
import type { DownloadedMod } from '../types/mods';

type TextsSubTab = 'optimizer' | 'conflicts';

interface TexturesViewProps {
  mods: DownloadedMod[];
  activeOrder: string[];
  onSetLoadOrder: (ids: string[]) => void;
  onOpenModFolder: (folder: string) => void;
  gameVersion?: string;
}

/** One Textures tab, split between converting files and resolving clashes. */
export const TexturesView: React.FC<TexturesViewProps> = ({
  mods,
  activeOrder,
  onSetLoadOrder,
  onOpenModFolder,
  gameVersion,
}) => {
  const { t } = useTranslation();
  const [subTab, setSubTab] = useState<TextsSubTab>('optimizer');

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      <SubTabBar
        active={subTab}
        onChange={setSubTab}
        items={[
          { id: 'optimizer', label: t('optimizer.subTab', 'Optimizer') },
          { id: 'conflicts', label: t('textureConflicts.subTab', 'Conflicts') },
        ]}
      />

      {subTab === 'optimizer' ? (
        <TextureOptimizerView mods={mods} gameVersion={gameVersion} />
      ) : (
        <TextureConflictsView
          mods={mods}
          activeOrder={activeOrder}
          onSetLoadOrder={onSetLoadOrder}
          onOpenModFolder={onOpenModFolder}
        />
      )}
    </div>
  );
};
