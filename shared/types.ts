export const FOLDER_MIME = 'application/vnd.google-apps.folder';
export const CHUNK_UNIT = 256 * 1024;
export const START_CHUNK = 16 * 1024 * 1024;
export const MAX_CHUNK = 95 * 1024 * 1024;
export interface DriveFile {
  id: string;
  name: string;
  mimeType: string;
  parents?: string[];
  size?: string;
  quotaBytesUsed?:string;
  folderSize?: number | null;
  coverId?:string;
  modifiedTime?: string;
  createdTime?: string;
  md5Checksum?: string;
  trashed?: boolean;
  driveId?: string;
  thumbnailLink?: string;
  /** Signed link on the separate download domain, when one is configured. */
  downloadUrl?: string;
  /** Google Drive Index address inside its drive, e.g. `/Folder/file.ext` (when known), and the drive's index. */
  path?: string;
  drive?: number;
  /** Another item in the same folder has this name, so links carry `?id=` to open the right one. */
  duplicate?: boolean;
  capabilities?: { canDownload?: boolean; canRename?: boolean; canTrash?: boolean; canMoveItemWithinDrive?: boolean };
}
export interface DriveListResponse { files: DriveFile[]; nextPageToken?: string }
export interface DriveAboutResponse { storageQuota: { limit?: string; usage?: string; usageInDrive?: string; usageInDriveTrash?: string } }
/** `duplicate`: another folder at this level has the same name, so links carry its ID. */
export interface Breadcrumb { name: string; path: string; id: string; duplicate?: boolean }
export interface Listing extends DriveListResponse { folder: DriveFile; breadcrumbs: Breadcrumb[]; path: string; drive: number; totalSize: number | null }
export interface DisplayConfig { theme: 'dark' | 'light' | 'system'; accent: string; hue: number; tint: number; showSizes: boolean; showModified: boolean; showQuota: boolean; renderReadme: boolean; renderHead: boolean; videoDownload: boolean; audioDownload: boolean }
export interface FooterConfig { hidden: boolean; text: string; link: string; contact: string; credit: boolean }
export const USER_PERMISSIONS = ['upload', 'rename', 'move', 'trash', 'createFolder', 'copy'] as const;
export type UserPermission = typeof USER_PERMISSIONS[number];
export interface ManagedUser { id: string; username: string; permissions: UserPermission[]; enabled: boolean; policy?: UserPolicy; storage?:{used:number;reserved:number} }
export interface UserPolicy { expires:number; driveIds:string[]; folderIds:string[]; maxFileBytes:number; dailyBytes:number; storageBytes:number; restrictRead:boolean }
export interface SitePreferences {siteName?:string;accent?:string;theme?:'dark'|'light'|'system'|'amoled';announcement?:string;logo?:string;favicon?:string;hideSidebar?:string[];homepage?:'files'|'favorites'|'history';grid?:boolean;language?:'en'|'bn'}
export interface Activity {id:string;at:number;actor:string;action:string;detail:string;bytes:number}
export interface TrashItem {id:string;name:string;mime:string;parent:string;drive:number;at:number;actor:string}
export interface PublicConfig {
  permissions?: UserPermission[]; managedUsersEnabled?: boolean; memberPolicy?:UserPolicy; sitePreferences?:SitePreferences;
  siteName: string; rootLabel: string; public: boolean; readOnly: boolean; admin: boolean; adminEnabled: boolean; adminPassword: boolean; version: string;
  viewer: string | null; signInRequired: boolean; signIn: { password: boolean; google: boolean; adminGoogle: boolean };
  multiDrive: boolean; searchAll: boolean; drives: { name: string }[]; folderPasswords: boolean; pageSize: number; display: DisplayConfig; footer: FooterConfig;
}
export interface UploadSession { token: string; chunkSize: number; maxChunk: number; total: number }
export interface UploadProgress { done: boolean; committed: number; file?: DriveFile }
export interface MutationResult { id: string; ok: boolean; error?: string; status?: number }
