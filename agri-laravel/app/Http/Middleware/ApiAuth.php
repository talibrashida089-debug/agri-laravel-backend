<?php

namespace App\Http\Middleware;

use App\Support\ApiException;
use App\Support\Sql;
use Closure;
use Illuminate\Support\Facades\Auth;

/** Requires a signed-in, active user and exposes it as $request->attributes->get('auth_user'). */
class ApiAuth
{
    public function handle($request, Closure $next)
    {
        $uid = Auth::id();
        if (!$uid) throw new ApiException(401, 'Please sign in to continue.');
        $user = Sql::one('SELECT u.id, u.name, u.email, u.contact, u.address, u.status, r.name AS role
            FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = ?', [$uid]);
        if (!$user || $user['status'] !== 'Active') {
            Auth::logout();
            $request->session()->invalidate();
            throw new ApiException(401, 'Your session has ended. Please sign in again.');
        }
        $request->attributes->set('auth_user', $user);
        return $next($request);
    }
}
