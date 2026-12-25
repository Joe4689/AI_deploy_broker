import {
  HeadObjectResult,
  PresignedGetOptions,
  PresignedPutOptions,
  StorageService,
} from '../../src/storage/storage.service';

interface StoredObject {
  buffer: Buffer;
  contentType: string;
}

export class FakeStorageService extends StorageService {
  private objects = new Map<string, StoredObject>();
  private presignedPuts = new Map<
    string,
    { contentType: string; contentLength: number }
  >();
  private failDelete = false;

  isConfigured(): boolean {
    return true;
  }

  async createPresignedPut(options: PresignedPutOptions): Promise<string> {
    this.presignedPuts.set(options.key, {
      contentType: options.contentType,
      contentLength: options.contentLength,
    });
    return `https://fake-storage.local/upload/${options.key}`;
  }

  async createPresignedGet(options: PresignedGetOptions): Promise<string> {
    const encoded = encodeURIComponent(options.fileName);
    return `https://fake-storage.local/download/${options.key}?name=${encoded}`;
  }

  async headObject(key: string): Promise<HeadObjectResult | null> {
    const obj = this.objects.get(key);
    if (!obj) {
      return null;
    }
    return {
      contentLength: obj.buffer.length,
      contentType: obj.contentType,
    };
  }

  async readFirstBytes(key: string, n: number): Promise<Buffer> {
    const obj = this.objects.get(key);
    if (!obj) {
      return Buffer.alloc(0);
    }
    return obj.buffer.subarray(0, n);
  }

  async deleteObject(key: string): Promise<void> {
    if (this.failDelete) {
      throw new Error('Simulated storage deletion failure');
    }
    this.objects.delete(key);
    this.presignedPuts.delete(key);
  }

  // --- Test Helpers ---

  upload(key: string, buffer: Buffer, contentType?: string): void {
    const registered = this.presignedPuts.get(key);
    this.objects.set(key, {
      buffer,
      contentType:
        contentType ?? registered?.contentType ?? 'application/octet-stream',
    });
  }

  setFailDelete(fail: boolean): void {
    this.failDelete = fail;
  }

  hasObject(key: string): boolean {
    return this.objects.has(key);
  }

  clear(): void {
    this.objects.clear();
    this.presignedPuts.clear();
    this.failDelete = false;
  }
}
