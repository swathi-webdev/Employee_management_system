import { Role } from '@prisma/client';

export interface AuthContextUser {
  id: string;
  email: string;
  role: Role;
  isActive: boolean;
  mustChangePassword: boolean;
  employeeId: string | null;
}

declare global {
  namespace Express {
    interface Request {
      authUser?: AuthContextUser;
    }
  }
}
