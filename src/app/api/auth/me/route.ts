import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import prisma from '@/lib/prisma';
import { readCloudSetting, SETTING_KEYS } from '@/lib/cloud-meta';
import { resolveEffectivePermissions } from '@/lib/permissions';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const session = await getCurrentUser(request);

    if (!session) {
      return NextResponse.json(
        { success: false, error: 'Not authenticated' },
        { status: 401 }
      );
    }

    let dbUser: any = null;
    try {
      dbUser = await prisma.user.findUnique({
        where: { id: session.userId },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          avatar: true,
          phone: true,
          status: true,
        },
      });
    } catch {
      // Graceful fallback to session data
    }

    let resolvedRole = dbUser?.role || session.role;
    let resolvedStatus = dbUser?.status || 'ACTIVE';
    let customPerms = Array.isArray(session.permissions) ? session.permissions : undefined;

    try {
      const usersMeta = await readCloudSetting<Record<string, any>>(SETTING_KEYS.USERS_METADATA, {});
      const meta = usersMeta[session.userId] || usersMeta[String(session.email || '').toLowerCase()];
      if (meta) {
        if (meta.role) resolvedRole = meta.role;
        if (meta.status) resolvedStatus = meta.status;
        if (Array.isArray(meta.permissions)) customPerms = meta.permissions;
      }
    } catch {}

    if (String(resolvedStatus).toUpperCase() === 'INACTIVE' || String(resolvedStatus).toUpperCase() === 'SUSPENDED') {
      return NextResponse.json(
        { success: false, error: 'Account deactivated' },
        { status: 401 }
      );
    }

    const effectivePerms = Array.from(resolveEffectivePermissions(resolvedRole, customPerms));

    return NextResponse.json({
      success: true,
      data: {
        ...(dbUser || {}),
        id: dbUser?.id || session.userId,
        name: dbUser?.name || session.name,
        email: dbUser?.email || session.email,
        role: resolvedRole,
        status: resolvedStatus,
        permissions: effectivePerms,
      },
    });
  } catch {
    return NextResponse.json(
      { success: false, error: 'Not authenticated' },
      { status: 401 }
    );
  }
}
