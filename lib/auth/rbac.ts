/**
 * Role-Based Access Control (RBAC) Legacy Reference Module — Tugas 2 KKS (tag sec-0.2)
 *
 * CATATAN SINKRONISASI v0.3:
 * - Modul otorisasi AKTIF pada runtime Piloty Comment v0.3 (Better Auth + kepemilikan objek)
 *   berada pada `lib/otorisasi.ts` bersama Data Access Layer `lib/dal.ts`.
 * - Berkas `lib/auth/rbac.ts` ini dipertahankan secara eksplisit sebagai referensi model kebijakan
 *   historis Tugas 2 KKS (sec-0.2) agar skrip verifikasi `tests/access_and_password_tests.ts`
 *   tetap dapat direproduksi tanpa regresi.
 * - Perbedaan kebijakan antar-milestone: pada sec-0.2 (model single-channel), MODERATOR tidak
 *   mengakses `/rules` dan `/settings`; pada v0.3 (multi-user dengan `pemilikId`), MODERATOR
 *   dapat mengelola `ModerationRule` & pengaturan akun miliknya sendiri, sementara `/admin/users`
 *   dan `/api/v1/users` tetap eksklusif untuk `ADMIN`.
 */

export type UserRole = "ADMIN" | "MODERATOR" | "UNAUTHENTICATED";

export type Permission =
  | "view:public"
  | "view:dashboard"
  | "view:comments"
  | "moderate:comments"
  | "view:videos"
  | "manage:rules"
  | "manage:settings"
  | "delete:account";

export type ResourceAction = {
  resource: string;
  action: "READ" | "WRITE" | "DELETE";
};

// Explicit Role-Permission Matrix
export const ROLE_PERMISSIONS: Record<UserRole, readonly Permission[]> = {
  ADMIN: [
    "view:public",
    "view:dashboard",
    "view:comments",
    "moderate:comments",
    "view:videos",
    "manage:rules",
    "manage:settings",
    "delete:account",
  ],
  MODERATOR: [
    "view:public",
    "view:dashboard",
    "view:comments",
    "moderate:comments",
    "view:videos",
  ],
  UNAUTHENTICATED: [
    "view:public",
  ],
} as const;

export interface AccessDecision {
  allowed: boolean;
  role: UserRole;
  target: string;
  statusCode: 200 | 302 | 403;
  reason: string;
}

/**
 * Check whether a given role holds a specific permission.
 * Default is closed/deny.
 */
export function hasPermission(role: UserRole, permission: Permission): boolean {
  const permissions = ROLE_PERMISSIONS[role];
  if (!permissions) return false;
  return permissions.includes(permission);
}

/**
 * Evaluate route access based on role and path.
 * Enforces fail-closed policy.
 */
export function authorizeRoute(role: UserRole, path: string): AccessDecision {
  // Public routes
  if (path.startsWith("/auth/login") || path.startsWith("/auth/signup")) {
    return {
      allowed: true,
      role,
      target: path,
      statusCode: 200,
      reason: "Public authentication route is accessible.",
    };
  }

  // Unauthenticated users are redirected from all internal routes
  if (role === "UNAUTHENTICATED") {
    return {
      allowed: false,
      role,
      target: path,
      statusCode: 302,
      reason: "Unauthenticated access redirected to /auth/login.",
    };
  }

  // Rules management requires manage:rules (ADMIN only)
  if (path.startsWith("/rules")) {
    if (hasPermission(role, "manage:rules")) {
      return {
        allowed: true,
        role,
        target: path,
        statusCode: 200,
        reason: "Admin has full permission to manage moderation rules.",
      };
    }
    return {
      allowed: false,
      role,
      target: path,
      statusCode: 403,
      reason: "Forbidden: Moderators cannot modify moderation rules.",
    };
  }

  // Settings & Account management requires manage:settings (ADMIN only)
  if (path.startsWith("/settings")) {
    if (hasPermission(role, "manage:settings")) {
      return {
        allowed: true,
        role,
        target: path,
        statusCode: 200,
        reason: "Admin has full permission to manage account settings.",
      };
    }
    return {
      allowed: false,
      role,
      target: path,
      statusCode: 403,
      reason: "Forbidden: Moderators cannot modify account settings.",
    };
  }

  // Common authenticated routes: /, /comments, /video
  if (
    path === "/" ||
    path.startsWith("/comments") ||
    path.startsWith("/video")
  ) {
    return {
      allowed: true,
      role,
      target: path,
      statusCode: 200,
      reason: "Authenticated role permitted for operational monitoring.",
    };
  }

  // Default deny
  return {
    allowed: false,
    role,
    target: path,
    statusCode: 403,
    reason: "Default deny: Route not explicitly permitted.",
  };
}

/**
 * Evaluate sensitive Server Action execution based on role.
 */
export function authorizeAction(
  role: UserRole,
  action: "UPDATE_EMAIL" | "UPDATE_PASSWORD" | "DELETE_ACCOUNT" | "MANAGE_RULES" | "MODERATE_COMMENT",
): AccessDecision {
  switch (action) {
    case "DELETE_ACCOUNT":
      if (hasPermission(role, "delete:account")) {
        return { allowed: true, role, target: action, statusCode: 200, reason: "Account deletion permitted for ADMIN." };
      }
      return { allowed: false, role, target: action, statusCode: 403, reason: "Forbidden: Only ADMIN can delete accounts." };

    case "UPDATE_EMAIL":
    case "UPDATE_PASSWORD":
      if (hasPermission(role, "manage:settings")) {
        return { allowed: true, role, target: action, statusCode: 200, reason: "Settings update permitted for ADMIN." };
      }
      return { allowed: false, role, target: action, statusCode: 403, reason: "Forbidden: Only ADMIN can update account credentials." };

    case "MANAGE_RULES":
      if (hasPermission(role, "manage:rules")) {
        return { allowed: true, role, target: action, statusCode: 200, reason: "Rules modification permitted for ADMIN." };
      }
      return { allowed: false, role, target: action, statusCode: 403, reason: "Forbidden: Only ADMIN can modify rules." };

    case "MODERATE_COMMENT":
      if (hasPermission(role, "moderate:comments")) {
        return { allowed: true, role, target: action, statusCode: 200, reason: "Comment moderation permitted for ADMIN and MODERATOR." };
      }
      return { allowed: false, role, target: action, statusCode: 403, reason: "Forbidden: Action requires comment moderation role." };

    default:
      return { allowed: false, role, target: action, statusCode: 403, reason: "Default deny: Unrecognized action." };
  }
}
