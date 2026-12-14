import { Injectable, Logger, Optional, Inject } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { MortalityRiskService } from './mortality-risk.service';
import { TenantService } from './tenant.service';
import { NightlyJobWatchdogService } from './job-heartbeat.service';

@Injectable()
export class CronMortalityService {
  private readonly logger = new Logger(CronMortalityService.name);

  constructor(
    private readonly mortality: MortalityRiskService,
    @Optional() @Inject(TenantService) private readonly tenantService: TenantService,
    @Optional() @Inject(NightlyJobWatchdogService) private readonly watchdogSvc?: NightlyJobWatchdogService,
  ) {}

  private watchdog(): NightlyJobWatchdogService {
    return this.watchdogSvc ?? new NightlyJobWatchdogService();
  }

  @Cron('0 3 * * *')
  async runDailySweep(): Promise<void> {
    if (!this.tenantService) {
      this.logger.warn('TenantService not injected — skipping mortality sweep');
      return;
    }
    const tenants = await this.tenantService.getAllActiveTenants();
    for (const tenant of tenants) {
      try {
        const db = await this.tenantService.getTenantDatabase(tenant.subdomain);
        if (!db) continue;
        // R9 / REL-004: dead-man self-check + success heartbeat.
        await this.watchdog().checkOverdue(db, [{ name: 'mortality-sweep', intervalHours: 26 }]);
        // R5 / FX-017: sweep persists complete composites only; insufficient
        // patients are skipped, never stored as "low".
        const { scored, skipped } = await this.mortality.runDailySweep(db);
        this.logger.log(`${tenant.subdomain}: ${scored} mortality scores computed, ${skipped} skipped (insufficient data)`);
        await this.watchdog().recordHeartbeat(db, 'mortality-sweep');
      } catch (err: any) {
        this.logger.error(`Mortality sweep failed for ${tenant.subdomain}: ${err.message}`);
      }
    }
  }
}
