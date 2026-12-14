import { Injectable, Logger, Optional, Inject } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { AdherenceEngineService } from './adherence-engine.service';
import { TenantService } from './tenant.service';
import { NightlyJobWatchdogService } from './job-heartbeat.service';

@Injectable()
export class CronAdherenceService {
  private readonly logger = new Logger(CronAdherenceService.name);

  constructor(
    private readonly adherence: AdherenceEngineService,
    @Optional() @Inject(TenantService) private readonly tenantService: TenantService,
    @Optional() @Inject(NightlyJobWatchdogService) private readonly watchdogSvc?: NightlyJobWatchdogService,
  ) {}

  private watchdog(): NightlyJobWatchdogService {
    return this.watchdogSvc ?? new NightlyJobWatchdogService();
  }

  @Cron('0 8 * * *')
  async runDailySweep(): Promise<void> {
    if (!this.tenantService) {
      this.logger.warn('TenantService not injected — skipping daily adherence sweep');
      return;
    }
    this.logger.log('Starting daily adherence sweep');
    const tenants = await this.tenantService.getAllActiveTenants();
    for (const tenant of tenants) {
      try {
        const db = await this.tenantService.getTenantDatabase(tenant.subdomain);
        if (!db) continue;
        // R9 / REL-004: dead-man self-check + success heartbeat.
        await this.watchdog().checkOverdue(db, [{ name: 'adherence-nudge', intervalHours: 26 }]);
        const { scored, nudgesSent } = await this.adherence.runDailySweep(db, tenant.subdomain);
        this.logger.log(`${tenant.subdomain}: ${scored} scored, ${nudgesSent} nudges sent`);
        await this.watchdog().recordHeartbeat(db, 'adherence-nudge');
      } catch (err: any) {
        this.logger.error(`Adherence sweep failed for ${tenant.subdomain}: ${err.message}`);
      }
    }
  }
}
