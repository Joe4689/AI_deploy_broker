import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import {
  HeadObjectResult,
  PresignedGetOptions,
  PresignedPutOptions,
  StorageService,
} from './storage.service';

@Injectable()
export class S3StorageService extends StorageService {
  private readonly logger = new Logger(S3StorageService.name);
  private readonly s3Client?: S3Client;
  private readonly bucket?: string;

  constructor(configService: ConfigService) {
    super();
    const bucket = configService.get<string>('STORAGE_BUCKET');
    const region = configService.get<string>('STORAGE_REGION', 'auto');
    const endpoint = configService.get<string>('STORAGE_ENDPOINT');
    const accessKeyId = configService.get<string>('STORAGE_ACCESS_KEY_ID');
    const secretAccessKey = configService.get<string>('STORAGE_SECRET_ACCESS_KEY');
    const forcePathStyle = configService.get<boolean>('STORAGE_FORCE_PATH_STYLE', false);

    if (bucket && accessKeyId && secretAccessKey) {
      this.bucket = bucket;
      this.s3Client = new S3Client({
        region,
        endpoint: endpoint || undefined,
        forcePathStyle: Boolean(forcePathStyle),
        credentials: {
          accessKeyId,
          secretAccessKey,
        },
      });
      this.logger.log('S3 storage service configured');
    } else {
      this.logger.log('S3 storage service not configured (missing bucket or credentials)');
    }
  }

  isConfigured(): boolean {
    return this.s3Client !== undefined;
  }

  private requireClient(): { client: S3Client; bucket: string } {
    if (!this.s3Client || !this.bucket) {
      throw new ServiceUnavailableException('File storage is not configured');
    }
    return { client: this.s3Client, bucket: this.bucket };
  }

  async createPresignedPut(options: PresignedPutOptions): Promise<string> {
    const { client, bucket } = this.requireClient();

    const command = new PutObjectCommand({
      Bucket: bucket,
      Key: options.key,
      ContentType: options.contentType,
      ContentLength: options.contentLength,
    });

    return getSignedUrl(client, command, {
      expiresIn: options.expiresInSec,
      signableHeaders: new Set(['content-type', 'content-length', 'host']),
    });
  }

  async createPresignedGet(options: PresignedGetOptions): Promise<string> {
    const { client, bucket } = this.requireClient();

    const encodedFileName = encodeURIComponent(options.fileName);
    const contentDisposition = `attachment; filename="${encodedFileName}"; filename*=UTF-8''${encodedFileName}`;

    const command = new GetObjectCommand({
      Bucket: bucket,
      Key: options.key,
      ResponseContentDisposition: contentDisposition,
    });

    return getSignedUrl(client, command, {
      expiresIn: options.expiresInSec,
    });
  }

  async headObject(key: string): Promise<HeadObjectResult | null> {
    const { client, bucket } = this.requireClient();

    try {
      const command = new HeadObjectCommand({
        Bucket: bucket,
        Key: key,
      });
      const response = await client.send(command);

      if (response.ContentLength === undefined || !response.ContentType) {
        return null;
      }

      return {
        contentLength: response.ContentLength,
        contentType: response.ContentType,
      };
    } catch (err: any) {
      if (
        err.name === 'NotFound' ||
        err.name === 'NoSuchKey' ||
        err.$metadata?.httpStatusCode === 404
      ) {
        return null;
      }
      throw err;
    }
  }

  async readFirstBytes(key: string, n: number): Promise<Buffer> {
    const { client, bucket } = this.requireClient();

    const command = new GetObjectCommand({
      Bucket: bucket,
      Key: key,
      Range: `bytes=0-${n - 1}`,
    });

    const response = await client.send(command);
    if (!response.Body) {
      return Buffer.alloc(0);
    }
    const bytes = await response.Body.transformToByteArray();
    return Buffer.from(bytes);
  }

  async deleteObject(key: string): Promise<void> {
    const { client, bucket } = this.requireClient();

    const command = new DeleteObjectCommand({
      Bucket: bucket,
      Key: key,
    });
    await client.send(command);
  }
}
