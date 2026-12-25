export interface PresignedPutOptions {
  key: string;
  contentType: string;
  contentLength: number;
  expiresInSec: number;
}

export interface PresignedGetOptions {
  key: string;
  fileName: string;
  expiresInSec: number;
}

export interface HeadObjectResult {
  contentLength: number;
  contentType: string;
}

export abstract class StorageService {
  abstract isConfigured(): boolean;
  abstract createPresignedPut(options: PresignedPutOptions): Promise<string>;
  abstract createPresignedGet(options: PresignedGetOptions): Promise<string>;
  abstract headObject(key: string): Promise<HeadObjectResult | null>;
  abstract readFirstBytes(key: string, n: number): Promise<Buffer>;
  abstract deleteObject(key: string): Promise<void>;
}
