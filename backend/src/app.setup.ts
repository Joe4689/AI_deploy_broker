import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { json, urlencoded } from 'express';
import type { Request, Response, NextFunction } from 'express';
import helmet from 'helmet';
import { GlobalExceptionFilter } from './common/filters/global-exception.filter';

export function configureApp(app: INestApplication): void {
  const configService = app.get(ConfigService);
  const nodeEnv = configService.get<string>('NODE_ENV', 'development');
  const trustProxy = configService.get<number>('TRUST_PROXY', 0);

  // Trust proxy for Express (behind reverse proxy such as Railway)
  const httpAdapter = app.getHttpAdapter();
  if (httpAdapter && typeof httpAdapter.getInstance === 'function') {
    const expressApp = httpAdapter.getInstance();
    if (expressApp && typeof expressApp.set === 'function') {
      expressApp.set('trust proxy', trustProxy);
    }
  }

  // 1. Helmet with defaults, HSTS (max-age 1 year, includeSubDomains) enabled
  app.use(
    helmet({
      hsts: {
        maxAge: 31536000,
        includeSubDomains: true,
      },
    }),
  );

  // 2. HTTPS enforcement in production (req.secure with trust proxy honors X-Forwarded-Proto)
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (nodeEnv === 'production') {
      const isHealth =
        req.method === 'GET' &&
        (req.path === '/api/v1/health' ||
          req.originalUrl?.split('?')[0] === '/api/v1/health');
      if (!req.secure && !isHealth) {
        return res.status(403).json({
          statusCode: 403,
          message: 'HTTPS is required',
          error: 'Forbidden',
        });
      }
    }
    next();
  });

  // 3. CORS: allow-list from CORS_ORIGINS; empty -> disabled. No wildcard.
  const corsOrigins = configService.get<string>('CORS_ORIGINS');
  if (corsOrigins && corsOrigins.trim().length > 0) {
    const origins = corsOrigins
      .split(',')
      .map((s) => s.trim())
      .filter((s) => Boolean(s) && s !== '*');
    if (origins.length > 0) {
      app.enableCors({ origin: origins });
    }
  }

  // 4. JSON body limit 100kb
  app.use(json({ limit: '100kb' }));
  app.use(urlencoded({ extended: true, limit: '100kb' }));

  // Global prefix
  app.setGlobalPrefix('api/v1');

  // Validation pipe
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  // 6. Global exception filter
  app.useGlobalFilters(new GlobalExceptionFilter());

  // 5. Swagger only when NODE_ENV !== 'production'
  if (nodeEnv !== 'production') {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('BrokerIQ API')
      .setDescription('AI-powered CRM for Egyptian real estate brokerages')
      .setVersion('1.0')
      .addBearerAuth()
      .build();

    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('api/docs', app, document);
  }
}
