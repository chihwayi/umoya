import './instrument';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe, RequestMethod } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import * as bodyParser from 'body-parser';
import compression from 'compression';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { EhrModule } from './ehr.module';
import { rateLimitKey } from './security/rate-limit-key';
import { HipaaAuditInterceptor } from './interceptors/hipaa-audit.interceptor';
import { AllExceptionsFilter } from './filters/http-exception.filter';
import { config as envConfig } from '@umoya/config';
import { randomUUID } from 'crypto';
import { requireResearchSalts } from './services/deidentify';
import { Request, Response, NextFunction } from 'express';

function parseBoolStrict(name: string, defaultValue: string): boolean {
  const raw = (process.env[name] ?? defaultValue).toString().trim().toLowerCase();
  if (raw !== 'true' && raw !== 'false') {
    throw new Error(`Invalid ${name} value '${process.env[name]}'. Expected 'true' or 'false'.`);
  }
  return raw === 'true';
}

function isDevLikeEnv(): boolean {
  const env = (process.env.NODE_ENV || process.env.ENVIRONMENT || 'development').toLowerCase();
  return ['dev', 'development', 'local', 'test'].includes(env);
}

function validateCriticalSecurityEnv(): void {
  const isDevLike = isDevLikeEnv();

  const jwt = (process.env.JWT_SECRET || '').trim();
  const insecureJwtDefaults = new Set(['dev_secret_key_change_in_production', 'umoya-super-secret-key', 'ehr-super-secret-key']);
  if (!jwt) {
    throw new Error('JWT_SECRET is required for ehr-service startup.');
  }
  if (!isDevLike && insecureJwtDefaults.has(jwt)) {
    throw new Error('JWT_SECRET is using an insecure default in non-development environment.');
  }

  const requireServiceAuth = parseBoolStrict('CDSS_REQUIRE_SERVICE_AUTH', 'true');
  if (requireServiceAuth) {
    const authModeRaw = (process.env.CDSS_SERVICE_AUTH_MODE || 'both').trim().toLowerCase();
    const authMode: 'token' | 'jwt' | 'both' =
      authModeRaw === 'token' || authModeRaw === 'jwt' ? authModeRaw : 'both';
    const token = (process.env.CDSS_SERVICE_TOKEN || '').trim();
    const serviceJwtSecret = (process.env.CDSS_SERVICE_JWT_SECRET || '').trim();
    if ((authMode === 'token' || authMode === 'both') && !token) {
      throw new Error('CDSS_REQUIRE_SERVICE_AUTH=true but CDSS_SERVICE_TOKEN is missing.');
    }
    if ((authMode === 'jwt' || authMode === 'both') && !serviceJwtSecret) {
      throw new Error('CDSS_REQUIRE_SERVICE_AUTH=true but CDSS_SERVICE_JWT_SECRET is missing.');
    }
    if ((authMode === 'jwt' || authMode === 'both') && serviceJwtSecret.length < 24) {
      throw new Error('CDSS_SERVICE_JWT_SECRET must be at least 24 characters when JWT service auth is enabled.');
    }
    if (!isDevLike && (authMode === 'token' || authMode === 'both') && token === 'dev_cdss_service_token_change_in_production') {
      throw new Error('CDSS_SERVICE_TOKEN is using insecure default in non-development environment.');
    }
    if (!isDevLike && (authMode === 'jwt' || authMode === 'both') && serviceJwtSecret === 'dev_cdss_service_jwt_secret_change_in_production') {
      throw new Error('CDSS_SERVICE_JWT_SECRET is using insecure default in non-development environment.');
    }
  }

  // R6 / FX-020 (RES-002): fail closed on the research salts at boot — the
  // same pattern R1 established for ENCRYPTION_KEY. Missing, short,
  // default-shaped, or identical salts refuse to boot outside dev (the old
  // 'default-pseudo-salt-change-in-prod' fallback recomputed bit-for-bit in
  // a clean room — this check closes that re-identification path). Per-tenant
  // derivation happens from these globals; a real secret-manager service
  // does not exist in this codebase (see DECISIONS_NEEDED.md).
  if (!isDevLike) {
    requireResearchSalts(process.env);
  }

  // R1/FX-002 (S-004): fail closed on the field-encryption key. The transformer
  // self-guards at import time; this makes the requirement explicit at boot.
  const encKey = (process.env.ENCRYPTION_KEY || '').trim();
  if (!isDevLike) {
    if (!encKey) {
      throw new Error('ENCRYPTION_KEY is required in non-development environments (ehr-service refuses to store plaintext).');
    }
    if (!/^[0-9a-fA-F]{64}$/.test(encKey)) {
      throw new Error('ENCRYPTION_KEY must be a 64-character hex string (32 bytes).');
    }
  }
}

async function bootstrap() {
  validateCriticalSecurityEnv();
  const app = await NestFactory.create(EhrModule);
  // Behind Caddy (single reverse-proxy hop): without this, Express's req.ip
  // resolves to the proxy's own address for every request, so the IP-keyed
  // rate limiters below collapse ALL clients into one shared bucket — a
  // handful of login attempts from anyone exhausts the quota for everyone.
  app.getHttpAdapter().getInstance().set('trust proxy', 1);
  // R8 / S-006: CSP is enforced here (was `false` — no header at all).
  // Swagger UI needs inline scripts/styles, so 'unsafe-inline' is allowed
  // for those two directives only; everything else is locked down
  // (notably object-src 'none' against plugin XSS, frame-ancestors 'none'
  // against clickjacking). Residual: removing 'unsafe-inline' requires
  // serving Swagger behind a separate hashed-asset build — recorded, not
  // silently assumed safe.
  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "'unsafe-inline'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:'],
        objectSrc: ["'none'"],
        frameAncestors: ["'none'"],
        baseUri: ["'self'"],
      },
    },
    crossOriginEmbedderPolicy: false,
  }));
  app.use(compression());

  // CORS must be registered before the rate limiters below — otherwise a
  // 429 response from express-rate-limit never gets a CORS header, and the
  // browser reports a misleading "CORS header missing" error instead of
  // surfacing the real 429 the frontend could actually handle (retry timer,
  // "too many attempts" message).
  const corsOrigins = envConfig.security.corsOrigins;
  if (corsOrigins.length === 0 && !isDevLikeEnv()) {
    throw new Error('CORS_ORIGINS must be set to an explicit allow-list in non-development environments.');
  }
  // R8 / S-009 + F-002: log the EFFECTIVE resolved origins at boot so a
  // misconfiguration (empty list, stray wildcard, wrong interpolation) is
  // visible in the startup log instead of failing silently at runtime.
  // eslint-disable-next-line no-console
  console.log(
    `[CORS] effective origins (${corsOrigins.length}): ${corsOrigins.length > 0 ? corsOrigins.join(', ') : '(open — dev only)'}`,
  );

  app.enableCors({
    origin: corsOrigins.length > 0 ? corsOrigins : true,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS', 'PATCH'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Tenant-ID', 'X-Tenant-Slug', 'x-session-id', 'X-Request-ID'],
    exposedHeaders: ['X-Request-ID'],
  });

  // Brute-force protection: tight limit on auth endpoints, looser general
  // limit on everything else under /api. R8 / REL-001 + REL-002: ONE
  // keying strategy (rateLimitKey) — authenticated callers key on
  // user+tenant; anonymous callers on the validated client IP (known-proxy
  // XFF only, else the socket peer), so a rotated X-Forwarded-For cannot
  // mint fresh buckets. Login additionally carries a per-account throttle
  // inside AuthService.login (IP-independent).
  //
  // message is shaped as { message } — both the web and mobile login screens
  // parse errors as err.response.data.message, and express-rate-limit's
  // plain-text default body doesn't match that shape. Without this, a
  // rate-limited login looks identical to a wrong password ("Invalid
  // credentials"), which pushes a slow/retried login into exactly the kind
  // of repeated-attempt loop that trips the limiter in the first place.
  app.use(
    ['/api/auth/login', '/api/patient-portal/login'],
    rateLimit({
      windowMs: 15 * 60 * 1000,
      max: 10,
      standardHeaders: true,
      legacyHeaders: false,
      message: { message: 'Too many login attempts. Please wait a few minutes and try again.' },
      keyGenerator: (req) => rateLimitKey(req),
    }),
  );
  app.use(
    '/api',
    rateLimit({
      windowMs: 60 * 1000,
      max: 300,
      standardHeaders: true,
      legacyHeaders: false,
      message: { message: 'Too many requests. Please slow down and try again shortly.' },
      keyGenerator: (req) => rateLimitKey(req),
    }),
  );

  app.use(
    bodyParser.json({
      limit: '10mb',
      // S281: Meta's WhatsApp webhook HMAC (x-hub-signature-256) is computed
      // over the raw request bytes — verifying against a re-stringified
      // parsed body does not reliably match (key order/whitespace differ),
      // so the untouched buffer is stashed here for whatsapp-webhook.controller.ts
      // to use. Side-channel only; does not change parsing behavior for any
      // other route.
      verify: (req: Request & { rawBody?: Buffer }, _res, buf) => {
        req.rawBody = buf;
      },
    }),
  );
  app.use(bodyParser.text({ type: ['text/plain', 'application/hl7-v2'], limit: '10mb' }));
  app.use(bodyParser.urlencoded({ limit: '10mb', extended: true }));
  app.use((req: Request, res: Response, next: NextFunction) => {
    const existing = req.header('x-request-id') || req.header('X-Request-ID');
    const rid = existing && existing.length > 0 ? existing : randomUUID();
    (req as any).requestId = rid;
    res.setHeader('X-Request-ID', rid);
    next();
  });
  
  // Enable validation globally
  app.useGlobalPipes(new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  }));

  // Enable HIPAA audit logging globally for all PHI access
  // This ensures all patient data access is logged for compliance
  // Note: The interceptor will automatically detect PHI-related endpoints
  // and log access accordingly, while skipping non-PHI endpoints
  const hipaaAuditInterceptor = app.get(HipaaAuditInterceptor);
  app.useGlobalInterceptors(hipaaAuditInterceptor);

  // Enable global exception filter for detailed error logging
  app.useGlobalFilters(new AllExceptionsFilter());

  // B-012/MOAS-16: liveness/readiness must be reachable at the bare,
  // unprefixed /health path — the conventional, stable location orchestrators
  // and docker-compose healthchecks expect — not buried under /api.
  app.setGlobalPrefix('api', {
    exclude: [
      { path: 'health', method: RequestMethod.GET },
      { path: 'health/ready', method: RequestMethod.GET },
    ],
  });

      // Swagger setup
      const config = new DocumentBuilder()
        .setTitle('Umoya EHR API')
        .setDescription('Complete Electronic Health Records system with FHIR/HL7 support')
        .setVersion('1.0')
        .addBearerAuth()
        .addApiKey({ type: 'apiKey', name: 'X-Tenant-ID', in: 'header' }, 'tenant-key')
        .addTag('Appointments', 'Appointment management and scheduling')
        .addTag('Patients', 'Patient management and demographics')
        .addTag('Users', 'User management and authentication')
        .addTag('Auth', 'Authentication and authorization')
        .build();
      const document = SwaggerModule.createDocument(app, config);

      // Ensure appointments endpoints are under the "Appointments" tag instead of "default"
      if (document && document.paths) {
        Object.keys(document.paths).forEach((pathKey) => {
          const isAppointmentPath = pathKey.startsWith('/appointments') || pathKey.startsWith('/api/appointments');
          if (!isAppointmentPath) return;
          const pathItem: any = (document.paths as any)[pathKey];
          ['get', 'post', 'put', 'patch', 'delete', 'options', 'head'].forEach((method) => {
            if (pathItem && pathItem[method]) {
              const op = pathItem[method];
              if (!op.tags || (Array.isArray(op.tags) && (op.tags.length === 0 || op.tags.includes('default')))) {
                op.tags = ['Appointments'];
              }
            }
          });
        });
      }

      SwaggerModule.setup('api/docs', app, document);

  const port = process.env.PORT || 3013;
  await app.listen(port);
  
  const protocol = process.env.NODE_ENV === 'production' ? 'https' : 'http';
  const host = process.env.HOST || 'localhost';
  
  console.log(`🏥 Umoya EHR Service running on port ${port}`);
  console.log(`📚 API Documentation: ${protocol}://${host}:${port}/api/docs`);
}

bootstrap();
