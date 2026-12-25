import { ConfigService } from '@nestjs/config';
import { ServiceUnavailableException } from '@nestjs/common';
import { S3StorageService } from './s3-storage.service';

describe('S3StorageService', () => {
  it('builds presigned PUT with signed content-type and content-length without network', async () => {
    const configService = {
      get: (key: string, defaultValue?: unknown) => {
        const config: Record<string, any> = {
          STORAGE_BUCKET: 'test-bucket',
          STORAGE_REGION: 'eu-west-1',
          STORAGE_ACCESS_KEY_ID: 'TEST_ACCESS_KEY',
          STORAGE_SECRET_ACCESS_KEY: 'TEST_SECRET_KEY',
          STORAGE_FORCE_PATH_STYLE: false,
        };
        return config[key] ?? defaultValue;
      },
    } as unknown as ConfigService;

    const service = new S3StorageService(configService);
    expect(service.isConfigured()).toBe(true);

    const presignedUrl = await service.createPresignedPut({
      key: 'brokerages/brk-1/deals/deal-1/uuid.pdf',
      contentType: 'application/pdf',
      contentLength: 2048,
      expiresInSec: 300,
    });

    expect(presignedUrl).toBeDefined();
    const url = new URL(presignedUrl);

    // Inspect the signed headers parameter without network calls
    const signedHeaders = url.searchParams.get('X-Amz-SignedHeaders');
    expect(signedHeaders).toBeDefined();

    const headerList = signedHeaders!.split(';');
    expect(headerList).toContain('content-type');
    expect(headerList).toContain('content-length');
    expect(headerList).toContain('host');
  });

  it('builds presigned GET with Content-Disposition attachment parameter without network', async () => {
    const configService = {
      get: (key: string, defaultValue?: unknown) => {
        const config: Record<string, any> = {
          STORAGE_BUCKET: 'test-bucket',
          STORAGE_REGION: 'eu-west-1',
          STORAGE_ACCESS_KEY_ID: 'TEST_ACCESS_KEY',
          STORAGE_SECRET_ACCESS_KEY: 'TEST_SECRET_KEY',
        };
        return config[key] ?? defaultValue;
      },
    } as unknown as ConfigService;

    const service = new S3StorageService(configService);

    const presignedUrl = await service.createPresignedGet({
      key: 'brokerages/brk-1/deals/deal-1/uuid.pdf',
      fileName: 'عقد-فيلا.pdf',
      expiresInSec: 300,
    });

    expect(presignedUrl).toBeDefined();
    const url = new URL(presignedUrl);
    const disposition = url.searchParams.get('response-content-disposition');
    expect(disposition).toBeDefined();
    expect(disposition).toContain('attachment');
    expect(disposition).toContain(encodeURIComponent('عقد-فيلا.pdf'));
  });

  it('reports not configured and throws 503 when credentials or bucket are missing', async () => {
    const emptyConfigService = {
      get: (_key: string, defaultValue?: unknown) => defaultValue,
    } as unknown as ConfigService;

    const service = new S3StorageService(emptyConfigService);
    expect(service.isConfigured()).toBe(false);

    await expect(
      service.createPresignedPut({
        key: 'key',
        contentType: 'application/pdf',
        contentLength: 100,
        expiresInSec: 300,
      }),
    ).rejects.toThrow(ServiceUnavailableException);

    await expect(
      service.createPresignedGet({
        key: 'key',
        fileName: 'name.pdf',
        expiresInSec: 300,
      }),
    ).rejects.toThrow(ServiceUnavailableException);

    await expect(service.headObject('key')).rejects.toThrow(
      ServiceUnavailableException,
    );
    await expect(service.readFirstBytes('key', 8)).rejects.toThrow(
      ServiceUnavailableException,
    );
    await expect(service.deleteObject('key')).rejects.toThrow(
      ServiceUnavailableException,
    );
  });
});
