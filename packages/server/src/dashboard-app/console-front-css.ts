import { consoleAuthInboxStyles } from './console-auth-inbox-styles';
import { consoleAuthRecoveryStyles } from './console-auth-recovery-styles';
import { consoleAuthStyles } from './console-auth-styles';
import { consoleCanvasStyles } from './console-canvas-styles';
import { consoleClaimStyles } from './console-claim-styles';
import { consoleConnectResultStyles } from './console-connect-result-styles';
import { consoleConnectStyles } from './console-connect-styles';
import { consoleKitStyles } from './console-kit-styles';

export const consoleFrontCss: string = [
  consoleKitStyles,
  consoleCanvasStyles,
  consoleAuthStyles,
  consoleAuthInboxStyles,
  consoleAuthRecoveryStyles,
  consoleConnectStyles,
  consoleConnectResultStyles,
  consoleClaimStyles
].join('\n');
