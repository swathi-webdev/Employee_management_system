import { env } from '../../config/env.js';
import { AppError } from '../../utils/appError.js';
import {
  encryptCredentialSecret,
  generateSecureToken,
  generateTemporaryPassword,
  hashPassword,
  hashToken,
  timingSafeCompare,
  verifyPassword
} from '../../utils/crypto.js';
import { signAccessToken } from '../../utils/jwt.js';
import { authRepository } from './auth.repository.js';
import {
  AdminResetPasswordResult,
  CreateAdminUserResult,
  LoginResult,
  SafeUserDTO
} from './auth.types.js';
import {
  ActivateAccountInput,
  AdminResetPasswordInput,
  ChangePasswordInput,
  CreateAdminUserInput,
  LoginInput,
  RegisterAdminInput
} from './auth.validation.js';

type UserRecord = NonNullable<Awaited<ReturnType<typeof authRepository.findById>>>;

function toSafeUserDTO(user: UserRecord): SafeUserDTO {
  return {
    id: user.id,
    email: user.email,
    role: user.role,
    isActive: user.isActive,
    mustChangePassword: user.mustChangePassword,
    lastLoginAt: user.lastLoginAt,
    employee: user.employee
      ? {
          id: user.employee.id,
          employeeCode: user.employee.employeeCode,
          firstName: user.employee.firstName,
          lastName: user.employee.lastName,
          designation: user.employee.designation,
          status: user.employee.status,
          department: user.employee.department
        }
      : null
  };
}

export const authService = {
  async login(
    input: LoginInput,
    meta: { ipAddress?: string; userAgent?: string }
  ): Promise<LoginResult> {
    const user = await authRepository.findByEmail(input.email);
    if (!user) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
    }

    if (!user.isActive) {
      throw new AppError(403, 'ACCOUNT_INACTIVE', 'Your account has been deactivated');
    }

    if (user.employee && (user.employee.deletedAt || user.employee.status !== 'ACTIVE')) {
      throw new AppError(403, 'EMPLOYEE_INACTIVE', 'Your employee profile is inactive');
    }

    const isMatch = await verifyPassword(input.password, user.passwordHash);
    if (!isMatch) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
    }

    const updated = await authRepository.updateLastLogin(user.id);
    await authRepository.createAuditLog({
      actorUserId: user.id,
      action: 'AUTH_LOGIN',
      entityType: 'USER',
      entityId: user.id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent
    });

    const accessToken = signAccessToken({
      sub: updated.id,
      role: updated.role,
      employeeId: updated.employee?.id
    });
    const csrfToken = generateSecureToken(24);

    return {
      user: toSafeUserDTO(updated),
      accessToken,
      csrfToken
    };
  },

  async registerAdmin(
    input: RegisterAdminInput,
    meta: { ipAddress?: string; userAgent?: string }
  ): Promise<LoginResult> {
    if (env.NODE_ENV === 'production') {
      const adminCount = await authRepository.countAdmins();
      const hasValidSetupKey =
        Boolean(env.ADMIN_SETUP_KEY) &&
        Boolean(input.setupKey) &&
        timingSafeCompare(input.setupKey!, env.ADMIN_SETUP_KEY!);

      if (adminCount > 0 && !hasValidSetupKey) {
        throw new AppError(
          403,
          'ADMIN_REGISTRATION_DISABLED',
          'Public admin registration is disabled in production; ask an existing admin to create your account'
        );
      }
    }

    const existing = await authRepository.findByEmail(input.email);
    if (existing) {
      throw new AppError(409, 'EMAIL_EXISTS', 'An account with this email already exists');
    }

    const passwordHash = await hashPassword(input.password);
    const created = await authRepository.createAdminUser({
      email: input.email,
      passwordHash,
      mustChangePassword: false
    });
    const updated = await authRepository.updateLastLogin(created.id);

    await authRepository.createAuditLog({
      actorUserId: updated.id,
      action: 'ADMIN_ACCOUNT_REGISTERED',
      entityType: 'USER',
      entityId: updated.id,
      afterState: { email: updated.email, role: updated.role },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent
    });

    const accessToken = signAccessToken({
      sub: updated.id,
      role: updated.role
    });
    const csrfToken = generateSecureToken(24);

    return {
      user: toSafeUserDTO(updated),
      accessToken,
      csrfToken
    };
  },

  async listAdminUsers(): Promise<SafeUserDTO[]> {
    const admins = await authRepository.listAdmins();
    return admins.map(toSafeUserDTO);
  },

  async createAdminUser(
    actorUserId: string,
    input: CreateAdminUserInput,
    meta: { ipAddress?: string; userAgent?: string }
  ): Promise<CreateAdminUserResult> {
    const existing = await authRepository.findByEmail(input.email);
    if (existing) {
      throw new AppError(409, 'EMAIL_EXISTS', 'An account with this email already exists');
    }

    const temporaryPassword = input.password ? undefined : generateTemporaryPassword(12);
    const plainPassword = input.password ?? temporaryPassword!;
    const mustChangePassword = input.mustChangePassword ?? !input.password;
    const passwordHash = await hashPassword(plainPassword);

    const created = await authRepository.createAdminUser({
      email: input.email,
      passwordHash,
      mustChangePassword
    });

    await authRepository.createAuditLog({
      actorUserId,
      action: 'ADMIN_USER_CREATED',
      entityType: 'USER',
      entityId: created.id,
      afterState: { email: created.email, role: created.role },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent
    });

    return {
      user: toSafeUserDTO(created),
      ...(temporaryPassword ? { temporaryPassword } : {})
    };
  },

  async getMe(userId: string): Promise<SafeUserDTO> {
    const user = await authRepository.findById(userId);
    if (!user || !user.isActive) {
      throw new AppError(401, 'UNAUTHORIZED', 'User not found or inactive');
    }
    return toSafeUserDTO(user);
  },

  async changePassword(
    userId: string,
    input: ChangePasswordInput,
    meta: { ipAddress?: string; userAgent?: string }
  ): Promise<SafeUserDTO> {
    const user = await authRepository.findById(userId);
    if (!user) {
      throw new AppError(404, 'USER_NOT_FOUND', 'User not found');
    }

    const validCurrent = await verifyPassword(input.currentPassword, user.passwordHash);
    if (!validCurrent) {
      throw new AppError(400, 'INVALID_CURRENT_PASSWORD', 'Current password is incorrect');
    }

    if (input.currentPassword === input.newPassword) {
      throw new AppError(
        400,
        'PASSWORD_REUSE',
        'New password must be different from current password'
      );
    }

    const newHash = await hashPassword(input.newPassword);
    const updated = await authRepository.updatePassword(
      user.id,
      newHash,
      false,
      encryptCredentialSecret(input.newPassword)
    );

    await authRepository.createAuditLog({
      actorUserId: user.id,
      action: 'AUTH_PASSWORD_CHANGED',
      entityType: 'USER',
      entityId: user.id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent
    });

    return toSafeUserDTO(updated);
  },

  async activateAccount(
    input: ActivateAccountInput,
    meta: { ipAddress?: string; userAgent?: string }
  ): Promise<LoginResult> {
    const tokenHash = hashToken(input.token);
    const user = await authRepository.findByActivationTokenHash(tokenHash);
    if (!user) {
      throw new AppError(400, 'INVALID_ACTIVATION_TOKEN', 'Activation link is invalid or expired');
    }

    if (!user.isActive) {
      throw new AppError(403, 'ACCOUNT_INACTIVE', 'Account is deactivated');
    }

    const newHash = await hashPassword(input.newPassword);
    const updated = await authRepository.updatePassword(
      user.id,
      newHash,
      false,
      encryptCredentialSecret(input.newPassword)
    );

    await authRepository.createAuditLog({
      actorUserId: user.id,
      action: 'AUTH_ACCOUNT_ACTIVATED',
      entityType: 'USER',
      entityId: user.id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent
    });

    const accessToken = signAccessToken({
      sub: updated.id,
      role: updated.role,
      employeeId: updated.employee?.id
    });
    const csrfToken = generateSecureToken(24);

    return {
      user: toSafeUserDTO(updated),
      accessToken,
      csrfToken
    };
  },

  async adminResetPassword(
    actorUserId: string,
    input: AdminResetPasswordInput,
    meta: { ipAddress?: string; userAgent?: string }
  ): Promise<AdminResetPasswordResult> {
    const target = await authRepository.findById(input.userId);
    if (!target) {
      throw new AppError(404, 'USER_NOT_FOUND', 'Target user not found');
    }

    if (input.mode === 'ACTIVATION_LINK') {
      const rawToken = generateSecureToken(32);
      const tokenHash = hashToken(rawToken);
      const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
      await authRepository.setActivationToken(target.id, tokenHash, expiresAt);

      await authRepository.createAuditLog({
        actorUserId,
        action: 'ADMIN_ISSUED_ACTIVATION_LINK',
        entityType: 'USER',
        entityId: target.id,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      });

      return {
        userId: target.id,
        email: target.email,
        activationToken: rawToken,
        activationExpiresAt: expiresAt
      };
    }

    if (input.mode === 'CUSTOM_PASSWORD') {
      const customPassword = input.newPassword!;
      const passwordHash = await hashPassword(customPassword);
      const mustChange = input.mustChangePassword ?? false;
      await authRepository.updatePassword(
        target.id,
        passwordHash,
        mustChange,
        encryptCredentialSecret(customPassword)
      );

      await authRepository.createAuditLog({
        actorUserId,
        action: 'ADMIN_SET_CUSTOM_PASSWORD',
        entityType: 'USER',
        entityId: target.id,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent
      });

      return {
        userId: target.id,
        email: target.email,
        temporaryPassword: customPassword
      };
    }

    const temporaryPassword = generateTemporaryPassword(12);
    const passwordHash = await hashPassword(temporaryPassword);
    await authRepository.updatePassword(
      target.id,
      passwordHash,
      input.mustChangePassword ?? false,
      encryptCredentialSecret(temporaryPassword)
    );

    await authRepository.createAuditLog({
      actorUserId,
      action: 'ADMIN_RESET_TEMP_PASSWORD',
      entityType: 'USER',
      entityId: target.id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent
    });

    return {
      userId: target.id,
      email: target.email,
      temporaryPassword
    };
  }
};
