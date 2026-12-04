export type SdkMode = 'passive' | 'active';

export interface InitOptions {
  endpoint?: string;
  apiKey: string;
  position?: 'bottom-right' | 'bottom-left';
  showWelcome?: boolean;
  /** Prefills the "Your email" field when reporter emails are on. Never ticks the box. */
  reporterEmail?: string;
}

export declare function init(options: InitOptions): Promise<void>;

export declare function open(): boolean;
