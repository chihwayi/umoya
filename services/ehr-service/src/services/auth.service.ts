import { Injectable, UnauthorizedException, ForbiddenException, BadRequestException, ServiceUnavailableException, Optional } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { DataSource } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { authenticator } from 'otplib';
import { randomUUID } from 'crypto';
import { User } from '../entities/user.entity';
import { LoginDto } from '../dto/auth.dto';
import { LoginThrottleService } from '../security/rate-limit-key';

interface TenantSecurityPolicy {
  mfaRequired?: boolean;
  sessionTimeoutMinutes?: number;
}

@Injectable()
export class AuthService {
  constructor(
    private jwtService: JwtService,
    // R8 / REL-002: per-account throttle. @Optional + stateless fallback
    // so no configuration runs without it.
    @Optional() private readonly loginThrottle?: LoginThrottleService,
  ) {}

  private throttle(): LoginThrottleService {
    return this.loginThrottle ?? new LoginThrottleService();
  }

  /**
   * R8 / FX-021 MFA: fail closed when the tenant security policy cannot
   * be loaded. The old default (`tenantPolicy = {}`) made
   * `mfaVerified = !undefined = true` — a missing policy silently
   * skipped MFA for every user of that tenant.
   */
  private requirePolicy(tenantPolicy?: TenantSecurityPolicy): TenantSecurityPolicy {
    if (!tenantPolicy || typeof tenantPolicy.mfaRequired !== 'boolean') {
      throw new ServiceUnavailableException(
        'Tenant security policy unavailable — login denied until the policy loads',
      );
    }
    return tenantPolicy;
  }

  // passwordHash/twoFactorSecret are select:false on the User entity (they
  // must never leak into the dozens of unrelated API responses User gets
  // joined into elsewhere) — this re-selects them for the handful of auth
  // flows that genuinely need to read one.
  private userWithSecrets(tenantDb: DataSource) {
    return tenantDb
      .getRepository(User)
      .createQueryBuilder('user')
      .addSelect(['user.passwordHash', 'user.twoFactorSecret']);
  }

  async login(
    loginDto: LoginDto,
    tenantDb: DataSource,
    tenantId: string,
    ipAddress: string,
    userAgent: string,
    tenantPolicy?: TenantSecurityPolicy,
  ) {
    // R8 / REL-002: per-account throttle FIRST — independent of IP, so a
    // rotated X-Forwarded-For cannot bypass it. Locked accounts get 429.
    this.throttle().checkAllowed(tenantId, loginDto.email);
    // R8 / FX-021 MFA: a missing policy used to default mfaVerified=true
    // (fail open). Deny the login until the policy loads.
    const policy = this.requirePolicy(tenantPolicy);
    const userRepository = tenantDb.getRepository(User);

    const user = await this.userWithSecrets(tenantDb)
      .where('user.email = :email', { email: loginDto.email })
      .getOne();

    if (!user) {
      this.throttle().recordFailure(tenantId, loginDto.email);
      throw new UnauthorizedException('Invalid credentials');
    }

    if (!user.isActive) {
      this.throttle().recordFailure(tenantId, loginDto.email);
      throw new ForbiddenException('Account is not active');
    }

    // Check password
    const isPasswordValid = await bcrypt.compare(loginDto.password, user.passwordHash);

    if (!isPasswordValid) {
      this.throttle().recordFailure(tenantId, loginDto.email);
      throw new UnauthorizedException('Invalid credentials');
    }

    this.throttle().recordSuccess(tenantId, loginDto.email);

    // If 2FA enabled, return temp token for TOTP step
    if (user.twoFactorEnabled) {
      const tempToken = this.jwtService.sign(
        { sub: user.id, _2fa: true, tenantId },
        { expiresIn: '5m' },
      );
      return {
        requiresTwoFactor: true,
        tempToken,
        message: 'Enter your authenticator code',
      };
    }

    // Update last login
    user.lastLogin = new Date();
    await userRepository.save(user);

    // Check if password change is required
    if (user.mustChangePassword) {
      return {
        token: this.jwtService.sign(
          { sub: user.id, email: user.email, role: user.role, tenantId, temporary: true, mfaVerified: !policy.mfaRequired },
          { expiresIn: '15m' }
        ),
        mustChangePassword: true,
        user: {
          id: user.id,
          email: user.email,
          firstName: user.firstName,
          lastName: user.lastName,
          role: user.role
        },
        message: 'Password change required'
      };
    }

    const mfaVerified = !policy.mfaRequired;
    const token = await this.issueStaffJwt(user, tenantDb, tenantId, mfaVerified, policy, ipAddress, userAgent);

    return {
      token,
      mfaRequired: Boolean(policy.mfaRequired),
      mfaVerified,
      mfaSetupRequired: Boolean(policy.mfaRequired && !user.twoFactorEnabled),
      sessionTimeoutMinutes: Number(policy.sessionTimeoutMinutes || 60),
      mustChangePassword: false,
      user: {
        id: user.id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        role: user.role,
        specialization: user.specialization,
        mustChangePassword: user.mustChangePassword
      }
    };
  }

  async changePassword(userId: string, oldPassword: string, newPassword: string, tenantDb: DataSource, currentJti?: string) {
    const userRepository = tenantDb.getRepository(User);

    const user = await this.userWithSecrets(tenantDb).where('user.id = :id', { id: userId }).getOne();
    if (!user) {
      throw new UnauthorizedException('User not found');
    }

    // Verify old password
    const isOldPasswordValid = await bcrypt.compare(oldPassword, user.passwordHash);
    if (!isOldPasswordValid) {
      throw new UnauthorizedException('Current password is incorrect');
    }

    // Hash new password with same salt rounds as tenant service
    const hashedPassword = await bcrypt.hash(newPassword, 10);

    // Update user
    user.passwordHash = hashedPassword;
    user.mustChangePassword = false;
    user.passwordChangedAt = new Date();

    await userRepository.save(user);

    // A password change is exactly the moment a compromised account's
    // other sessions need to be cut off — admin-initiated reset already did
    // this; self-service change previously didn't, leaving a stolen token
    // valid for the rest of its lifetime even after the owner "secured"
    // their account.
    await this.revokeOtherSessionsForUser(userId, currentJti, tenantDb, 'password_changed');
  }

  async forcePasswordChange(userId: string, newPassword: string, tenantDb: DataSource, currentJti?: string) {
    const userRepository = tenantDb.getRepository(User);

    const user = await userRepository.findOne({ where: { id: userId } });
    if (!user) {
      throw new UnauthorizedException('User not found');
    }

    // Hash new password with same salt rounds as tenant service
    const hashedPassword = await bcrypt.hash(newPassword, 10);

    // Update user
    user.passwordHash = hashedPassword;
    user.mustChangePassword = false;
    user.passwordChangedAt = new Date();

    await userRepository.save(user);

    await this.revokeOtherSessionsForUser(userId, currentJti, tenantDb, 'password_changed');
  }

  async validateUser(payload: any): Promise<any> {
    return {
      id: payload.sub,
      userId: payload.sub,
      email: payload.email,
      role: payload.role,
      firstName: payload.firstName,
      lastName: payload.lastName,
      mfaVerified: payload.mfaVerified === true,
      mfaRequired: payload.mfaRequired === true,
      jti: payload.jti,
    };
  }

  // Internal-use only — never return this result directly from a controller,
  // it carries passwordHash/twoFactorSecret for the auth flows that need them.
  async findUserById(userId: string, tenantDb: DataSource): Promise<User | null> {
    return this.userWithSecrets(tenantDb).where('user.id = :id', { id: userId }).getOne();
  }

  async setup2FA(userId: string, tenantDb: DataSource): Promise<{ secret: string; otpauthUrl: string }> {
    const userRepository = tenantDb.getRepository(User);
    const user = await userRepository.findOne({ where: { id: userId } });
    if (!user) throw new UnauthorizedException('User not found');
    const secret = authenticator.generateSecret();
    user.twoFactorSecret = secret;
    user.twoFactorEnabled = false;
    await userRepository.save(user);
    const otpauthUrl = authenticator.keyuri(user.email, 'Umoya', secret);
    return { secret, otpauthUrl };
  }

  async verify2FA(userId: string, token: string, tenantDb: DataSource): Promise<void> {
    const userRepository = tenantDb.getRepository(User);
    const user = await this.userWithSecrets(tenantDb).where('user.id = :id', { id: userId }).getOne();
    if (!user || !user.twoFactorSecret) throw new BadRequestException('2FA not set up');
    const valid = authenticator.verify({ token, secret: user.twoFactorSecret });
    if (!valid) throw new UnauthorizedException('Invalid authenticator code');
    user.twoFactorEnabled = true;
    await userRepository.save(user);
  }

  async verifyMfaLogin(userId: string, code: string, tenantDb: DataSource): Promise<void> {
    const user = await this.findUserById(userId, tenantDb);
    if (!user?.twoFactorSecret) throw new BadRequestException('2FA not set up');
    const valid = authenticator.verify({ token: code, secret: user.twoFactorSecret });
    if (!valid) throw new UnauthorizedException('Invalid authenticator code');
  }

  async markSessionMfaVerified(tenantDb: DataSource, jti?: string): Promise<void> {
    if (!jti) return;
    try {
      await tenantDb.query(
        `UPDATE active_staff_sessions SET mfa_verified = true, last_activity = NOW() WHERE jwt_jti = $1`,
        [jti],
      );
    } catch {
      // Session registry may not be backfilled yet; do not fail MFA on that basis.
    }
  }

  async disable2FA(userId: string, token: string, tenantDb: DataSource): Promise<void> {
    const userRepository = tenantDb.getRepository(User);
    const user = await this.userWithSecrets(tenantDb).where('user.id = :id', { id: userId }).getOne();
    if (!user || !user.twoFactorSecret) throw new BadRequestException('2FA not enabled');
    const valid = authenticator.verify({ token, secret: user.twoFactorSecret });
    if (!valid) throw new UnauthorizedException('Invalid authenticator code');
    user.twoFactorSecret = null;
    user.twoFactorEnabled = false;
    await userRepository.save(user);
  }

  async complete2FALogin(
    tempToken: string,
    code: string,
    tenantDb: DataSource,
    tenantId: string,
    tenantPolicy: TenantSecurityPolicy = {},
  ) {
    let payload: any;
    try {
      payload = this.jwtService.verify(tempToken);
    } catch {
      throw new UnauthorizedException('Session expired. Please log in again.');
    }
    if (!payload._2fa || !payload.sub) throw new UnauthorizedException('Invalid token');
    const userRepository = tenantDb.getRepository(User);
    const user = await this.userWithSecrets(tenantDb).where('user.id = :id', { id: payload.sub }).getOne();
    if (!user || !user.twoFactorEnabled || !user.twoFactorSecret) throw new UnauthorizedException('2FA not enabled');
    const valid = authenticator.verify({ token: code, secret: user.twoFactorSecret });
    if (!valid) throw new UnauthorizedException('Invalid authenticator code');
    user.lastLogin = new Date();
    await userRepository.save(user);
    const token = await this.issueStaffJwt(user, tenantDb, tenantId, true, tenantPolicy);
    return {
      token,
      mfaRequired: Boolean(tenantPolicy.mfaRequired),
      mfaVerified: true,
      sessionTimeoutMinutes: Number(tenantPolicy.sessionTimeoutMinutes || 60),
      mustChangePassword: false,
      user: {
        id: user.id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        role: user.role,
        specialization: user.specialization,
        mustChangePassword: user.mustChangePassword,
      },
    };
  }

  async reissueMfaVerifiedToken(
    userId: string,
    tenantDb: DataSource,
    tenantId: string,
    tenantPolicy: TenantSecurityPolicy,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<string> {
    const user = await this.findUserById(userId, tenantDb);
    if (!user) throw new UnauthorizedException('User not found');
    return this.issueStaffJwt(user, tenantDb, tenantId, true, tenantPolicy, ipAddress, userAgent);
  }

  async listActiveSessions(userId: string, tenantDb: DataSource): Promise<any[]> {
    return tenantDb.query(
      `
        SELECT
          id,
          jwt_jti,
          ip_address,
          user_agent,
          mfa_verified,
          created_at,
          last_activity,
          expires_at,
          revoked,
          revoked_at,
          revoked_reason
        FROM active_staff_sessions
        WHERE user_id = $1
        ORDER BY created_at DESC
        LIMIT 50
      `,
      [userId],
    );
  }

  async revokeSession(userId: string, jti: string, tenantDb: DataSource, reason = 'user_revoked'): Promise<void> {
    await tenantDb.query(
      `
        UPDATE active_staff_sessions
        SET revoked = true,
            revoked_at = NOW(),
            revoked_reason = $3
        WHERE user_id = $1
          AND jwt_jti = $2
      `,
      [userId, jti, reason],
    );
  }

  // JWTs are stateless — deactivating a user only flips a DB flag that
  // nothing re-checks per-request. Without this, a terminated/compromised
  // staff account's existing token keeps working until it naturally
  // expires. Called from UsersService.deactivateUser().
  async revokeAllSessionsForUser(userId: string, tenantDb: DataSource, reason = 'account_deactivated'): Promise<void> {
    await tenantDb.query(
      `
        UPDATE active_staff_sessions
        SET revoked = true,
            revoked_at = NOW(),
            revoked_reason = $2
        WHERE user_id = $1
          AND revoked = false
      `,
      [userId, reason],
    );
  }

  // Same rationale as revokeAllSessionsForUser, but for self-service password
  // changes: keep the session the user is actively changing their password
  // from alive (so they aren't immediately logged out of their own request),
  // while killing every other session — the whole point of changing a
  // password after a suspected compromise is to cut off access elsewhere.
  async revokeOtherSessionsForUser(
    userId: string,
    currentJti: string | undefined,
    tenantDb: DataSource,
    reason = 'password_changed',
  ): Promise<void> {
    if (currentJti) {
      await tenantDb.query(
        `
          UPDATE active_staff_sessions
          SET revoked = true,
              revoked_at = NOW(),
              revoked_reason = $3
          WHERE user_id = $1
            AND jwt_jti != $2
            AND revoked = false
        `,
        [userId, currentJti, reason],
      );
    } else {
      await this.revokeAllSessionsForUser(userId, tenantDb, reason);
    }
  }

  private async issueStaffJwt(
    user: User,
    tenantDb: DataSource,
    tenantId: string,
    mfaVerified: boolean,
    tenantPolicy: TenantSecurityPolicy = {},
    ipAddress?: string,
    userAgent?: string,
  ): Promise<string> {
    const jti = randomUUID();
    const sessionTimeoutMinutes = Number(tenantPolicy.sessionTimeoutMinutes || 60);
    const payload = {
      sub: user.id,
      email: user.email,
      role: user.role,
      tenantId,
      firstName: user.firstName,
      lastName: user.lastName,
      mfaVerified,
      mfaRequired: Boolean(tenantPolicy.mfaRequired),
      sessionTimeoutMinutes,
      jti,
    };

    await this.recordStaffSession(tenantDb, {
      userId: user.id,
      jti,
      ipAddress,
      userAgent,
      mfaVerified,
      sessionTimeoutMinutes,
    });

    return this.jwtService.sign(payload, { expiresIn: `${sessionTimeoutMinutes}m` });
  }

  private async recordStaffSession(
    tenantDb: DataSource,
    session: {
      userId: string;
      jti: string;
      ipAddress?: string;
      userAgent?: string;
      mfaVerified: boolean;
      sessionTimeoutMinutes: number;
    },
  ): Promise<void> {
    try {
      await tenantDb.query(
        `
          INSERT INTO active_staff_sessions (
            user_id,
            jwt_jti,
            ip_address,
            user_agent,
            mfa_verified,
            expires_at
          )
          VALUES ($1, $2, $3, $4, $5, NOW() + ($6::TEXT || ' minutes')::INTERVAL)
          ON CONFLICT (jwt_jti) DO NOTHING
        `,
        [
          session.userId,
          session.jti,
          session.ipAddress || null,
          session.userAgent || null,
          session.mfaVerified,
          session.sessionTimeoutMinutes,
        ],
      );
    } catch {
      // Tenant schema repair may not have run yet; authentication should remain available.
    }
  }
}
