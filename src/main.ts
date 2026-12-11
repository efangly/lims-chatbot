import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  // `whitelist` strips unknown body fields, `transform` runs
  // class-transformer so `ChatRequestDto` instances (not plain objects)
  // reach controllers -- needed for `class-validator` decorators like
  // `@MaxCodePoints` to run against the right prototype.
  // Same-origin behind the ingress in production; set CORS_ORIGIN only for
  // local frontends (e.g. `*` or http://localhost:5173).
  if (process.env.CORS_ORIGIN) {
    app.enableCors({ origin: process.env.CORS_ORIGIN });
  }
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  await app.listen(process.env.PORT ?? 3000);
}

void bootstrap();
