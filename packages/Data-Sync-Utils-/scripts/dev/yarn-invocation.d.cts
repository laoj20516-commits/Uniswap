export interface YarnInvocation {
  command: string;
  args: string[];
  env: Record<string, string>;
}

export declare function resolveYarnInvocation(): YarnInvocation;

export declare const VENDOR_YARN: string;
