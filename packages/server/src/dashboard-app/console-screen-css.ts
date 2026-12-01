import { consoleAgentTeamStyles } from './console-agent-team-styles';
import { consoleAppSettingsStyles } from './console-app-settings-styles';
import { consoleBillingStyles } from './console-billing-styles';
import { consoleCanvasStyles } from './console-canvas-styles';
import { consoleInboxModesStyles } from './console-inbox-modes-styles';
import { consoleInboxStyles } from './console-inbox-styles';
import { consoleIntegrationsSecurityStyles } from './console-integrations-security-styles';
import { consoleIssuePartsStyles } from './console-issue-parts-styles';
import { consoleIssueStyles } from './console-issue-styles';
import { consoleKitStyles } from './console-kit-styles';
import { consoleOperatorStyles } from './console-operator-styles';
import { consoleOverviewStyles } from './console-overview-styles';
import { consoleSetupManualStyles } from './console-setup-manual-styles';
import { consoleSetupStyles } from './console-setup-styles';
import { consoleWidgetAiStyles } from './console-widget-ai-styles';
import { consoleWidgetStyles } from './console-widget-styles';

export const consoleScreenCss: string = [
  consoleKitStyles,
  consoleCanvasStyles,
  consoleInboxStyles,
  consoleInboxModesStyles,
  consoleIssueStyles,
  consoleIssuePartsStyles,
  consoleOverviewStyles,
  consoleAppSettingsStyles,
  consoleWidgetAiStyles,
  consoleWidgetStyles,
  consoleAgentTeamStyles,
  consoleIntegrationsSecurityStyles,
  consoleBillingStyles,
  consoleOperatorStyles,
  consoleSetupStyles,
  consoleSetupManualStyles
].join('\n');
