declare module 'amaterasu:assets' {
  export interface InlineAsset { type: string; etag: string; text?: string; base64?: string }
  export const assets: Record<string, InlineAsset>;
  export const headerRules: { pattern: string; headers: [string, string][] }[];
}
