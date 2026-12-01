export type SdkMode = 'passive' | 'active';

export interface InitOptions {
  endpoint?: string;
  apiKey: string;
  position?: 'bottom-right' | 'bottom-left';
  showWelcome?: boolean;
}

export declare function init(options: InitOptions): Promise<void>;

export declare function open(): boolean;
