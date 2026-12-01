import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import { describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { HealthController } from '../src/health/health.controller.js';

describe('HealthController', () => {
  it('reports ok', async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    expect(mod.get(HealthController).check()).toMatchObject({ status: 'ok', service: 'kfe-api' });
  });
});
