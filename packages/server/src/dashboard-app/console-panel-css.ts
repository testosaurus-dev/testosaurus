import { accessStyles } from './access-styles';
import { codingStyles } from './coding-styles';
import { guidanceStyles } from './guidance-styles';
import { modalStyles } from './modal-styles';
import { offersStyles } from './offers-styles';
import { searchPaletteStyles } from './search-palette-styles';
import { settingsStyles } from './settings-styles';
import { shellStyles } from './shell-styles';
import { statusStyles } from './status-styles';

export const consolePanelCss: string = [
  shellStyles,
  codingStyles,
  settingsStyles,
  accessStyles,
  offersStyles,
  guidanceStyles,
  searchPaletteStyles,
  statusStyles,
  modalStyles
].join('\n');
