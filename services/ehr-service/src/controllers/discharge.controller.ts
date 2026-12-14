import { Body, Controller, Post, Get, Param, Req, UseGuards } from '@nestjs/common';
import { DischargeDocumentService } from '../services/discharge-document.service';
import { JwtAuthGuard } from '../guards/jwt-auth.guard';
import { PatientJwtAuthGuard } from '../guards/patient-jwt-auth.guard';
import { RolesGuard } from '../guards/roles.guard';
import { Roles } from '../decorators/roles.decorator';

@Controller('encounters/:encounterId/discharge')
@UseGuards(JwtAuthGuard, RolesGuard)
export class DischargeController {
  constructor(private readonly discharge: DischargeDocumentService) {}

  @Post('finalise')
  @Roles('doctor', 'nurse')
  async finalise(@Req() req: any, @Param('encounterId') encounterId: string) {
    return this.discharge.finaliseAndSend(
      req.tenantDb,
      encounterId,
      req.user.id,
      req.tenantSubdomain ?? 'app',
    );
  }

  @Post('countersign')
  @Roles('doctor')
  async countersign(
    @Req() req: any,
    @Param('encounterId') encounterId: string,
    @Body() body: { reason: string },
  ) {
    // R9 / B-016+F-003: explicit second-clinician step. The countersigner
    // acts under their own identity — this is what unlocks a self-signed
    // finalise, and self-countersigning is refused in the service.
    return this.discharge.countersign(
      req.tenantDb,
      encounterId,
      req.user.id,
      body?.reason,
    );
  }
}

@Controller('patient/discharge-documents')
@UseGuards(PatientJwtAuthGuard)
export class PatientDischargeController {
  constructor(private readonly discharge: DischargeDocumentService) {}

  @Get()
  async list(@Req() req: any) {
    return this.discharge.listForPatient(req.tenantDb, req.patientId);
  }

  @Get(':documentId/url')
  async getUrl(@Req() req: any, @Param('documentId') documentId: string) {
    return { url: await this.discharge.getDownloadUrl(req.tenantDb, documentId, req.patientId) };
  }
}
