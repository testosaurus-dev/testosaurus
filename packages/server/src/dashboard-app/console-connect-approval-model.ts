import type { ConnectPendingLookup, ConnectProjectOption } from './connect-api';
import { agentName } from './connect-state';
import { appMode, initialChoice, initialHosts, initialName, locationsDiffer } from './console-connect-logic';
import type { AppMode, HostEntry } from './console-connect-logic';

export interface CardModel {
  readonly lookup: ConnectPendingLookup;
  readonly mode: AppMode;
  readonly who: string;
  choice: string;
  name: string;
  hosts: HostEntry[];
  confirmed: boolean;
  needsConfirm: boolean;
}

export function createModel(lookup: ConnectPendingLookup): CardModel {
  return {
    lookup,
    mode: appMode(lookup),
    who: agentName(lookup.client),
    choice: initialChoice(lookup),
    name: initialName(lookup),
    hosts: initialHosts(lookup),
    confirmed: false,
    needsConfirm: locationsDiffer(lookup)
  };
}

export function chosenProject(model: CardModel): ConnectProjectOption | null {
  return model.lookup.projects.find((project) => project.id === model.choice) ?? null;
}
