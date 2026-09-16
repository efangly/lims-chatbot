import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  // `whitelist` strips unknown body fields, `transform` runs
  // class-transformer so `ChatRequestDto` instances (not plain objects)
  // reach controllers -- needed for `class-validator` decorators like
  // `@MaxCodePoints` to run against the right prototype.
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  await app.listen(process.env.PORT ?? 3000);
}

void bootstrap();
