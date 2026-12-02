<?php

namespace App\Support;

class Activity
{
    public static function log($request, string $action, ?string $details = null, $userId = false): void
    {
        try {
            if ($userId === false) {
                $u = $request ? $request->attributes->get('auth_user') : null;
                $userId = $u['id'] ?? null;
            }
            Sql::run('INSERT INTO activity_logs (user_id, action, details, ip_address) VALUES (?,?,?,?)',
                [$userId, mb_substr($action, 0, 60), mb_substr((string) $details, 0, 500), $request ? mb_substr((string) $request->ip(), 0, 64) : null]);
        } catch (\Throwable $e) {
            error_log('[activity] failed to log: ' . $e->getMessage());
        }
    }
}
