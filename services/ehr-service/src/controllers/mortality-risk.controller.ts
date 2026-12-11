import { Controller, Get, Post, Param, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../guards/jwt-auth.guard';
import { MortalityRiskService } from '../services/mortality-risk.service';

@UseGuards(JwtAuthGuard)
@Controller('patients')
export class MortalityRiskController {
  constructor(private readonly mortality: MortalityRiskService) {}

  // R5 / FX-017: the old 'mortality-risk/critical' triage-list endpoint is
  // WITHDRAWN with the unvalidated mortality claim — a list of "critical"
  // patients from an uncalibrated composite is exactly the false claim the
  // remediation retires. High-band patients remain visible inside the
  // per-patient score (labelled unvalidated, not for triage).

  @Get(':patientId/mortality-risk')
  async getScore(
    @Param('patientId') patientId: string,
    @Req() req: any,
  ): Promise<unknown> {
    return this.mortality.scorePatient(req.tenantDb, patientId);
  }

  @Post(':patientId/mortality-risk/rescore')
  async rescore(
    @Param('patientId') patientId: string,
    @Req() req: any,
  ): Promise<unknown> {
    return this.mortality.scorePatient(req.tenantDb, patientId);
  }
}
